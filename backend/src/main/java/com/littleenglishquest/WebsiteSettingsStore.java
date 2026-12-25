package com.littleenglishquest;

import static org.springframework.http.HttpStatus.BAD_REQUEST;
import static org.springframework.http.HttpStatus.NOT_FOUND;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.text.Normalizer;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import tools.jackson.databind.json.JsonMapper;

@Service
class WebsiteSettingsStore {
    private final Path root;
    private final Path settings;
    private final Path logos;
    private final JsonMapper json;
    private WebsiteSettings current;

    WebsiteSettingsStore(@Value("${quest.data-dir}") String directory, JsonMapper json) {
        root = Path.of(directory);
        settings = root.resolve("website-settings.json");
        logos = root.resolve("website-logos");
        this.json = json;
    }

    synchronized WebsiteSettings get() {
        if (current != null) return current;
        try {
            current = Files.notExists(settings) ? WebsiteSettings.defaults()
                : validate(json.readValue(Files.readAllBytes(settings), WebsiteSettings.class));
            return current;
        } catch (IOException | tools.jackson.core.JacksonException exception) {
            throw LessonStore.storageError();
        }
    }

    synchronized void invalidate() {
        current = null;
    }

    private WebsiteSettings save(WebsiteSettings draft) {
        WebsiteSettings next = validate(draft);
        try {
            Files.createDirectories(root);
            Path temporary = Files.createTempFile(root, "website-settings-", ".tmp");
            try {
                Files.write(temporary, json.writeValueAsBytes(next));
                Files.move(temporary, settings, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
            } finally {
                Files.deleteIfExists(temporary);
            }
        } catch (IOException | tools.jackson.core.JacksonException exception) {
            throw LessonStore.storageError();
        }
        current = next;
        return current;
    }

    UUID uploadLogo(MultipartFile file) {
        return LessonImages.storeImage(file, logos);
    }

    synchronized WebsiteSettings saveLook(WebsiteSettings.Look look) {
        if (look == null || look.theme() == null || look.palette() == null) throw invalid("WEBSITE_SETTINGS_INVALID");
        return save(get().withLook(look));
    }

    synchronized WebsiteSettings saveIdentity(WebsiteSettings.Identity identity) {
        if (identity == null) throw invalid("WEBSITE_SETTINGS_INVALID");
        return save(get().withIdentity(identity));
    }

    synchronized WebsiteSettings saveSound(WebsiteSettings.Sound sound) {
        if (sound == null || !sound.complete()) throw invalid("WEBSITE_SETTINGS_INVALID");
        return save(get().withSound(sound));
    }

    /** Fills in the groups a restored backup never recorded, so an older ZIP does not reset them to the defaults. */
    synchronized WebsiteSettings keepMissing(WebsiteSettings previous, Path previousLogos, Recorded recorded) throws IOException {
        var next = get();
        if (!recorded.identity()) {
            UUID logo = previous.branding().logoId();
            if (logo != null && !LessonImages.exists(logos, logo) && LessonImages.exists(previousLogos, logo)) {
                Files.createDirectories(logos);
                Files.copy(LessonImages.imagePath(previousLogos, logo), LessonImages.imagePath(logos, logo));
            }
            next = next.withIdentity(new WebsiteSettings.Identity(previous.branding().name(), previous.branding().welcome(),
                logo != null && LessonImages.exists(logos, logo) ? logo : null));
        }
        if (!recorded.look()) next = next.withLook(previous.look());
        if (!recorded.sound()) next = next.withSound(previous.sound());
        return save(next);
    }

    /** Which settings groups a backup contains. */
    record Recorded(boolean identity, boolean look, boolean sound) {
        static final Recorded NONE = new Recorded(false, false, false);
        boolean complete() { return identity && look && sound; }
    }

    Path privateLogo(UUID id) {
        return LessonImages.requireImage(logos, id);
    }

    Path publicLogo() {
        UUID id = get().branding().logoId();
        if (id == null) throw new RoomError(NOT_FOUND, "IMAGE_NOT_FOUND");
        return privateLogo(id);
    }

    private WebsiteSettings validate(WebsiteSettings draft) {
        return validate(draft, logos);
    }

    static WebsiteSettings validate(WebsiteSettings draft, Path logos) {
        if (draft == null || draft.branding() == null) {
            throw invalid("WEBSITE_SETTINGS_INVALID");
        }
        var brand = draft.branding();
        if (brand.palette() == null) throw invalid("WEBSITE_SETTINGS_INVALID");
        String name = text(brand.name(), 64);
        boolean legacy = WebsiteSettings.LEGACY_BRAND_NAME.equalsIgnoreCase(name);
        UUID logoId = legacy ? null : brand.logoId();
        if (logoId != null && !Files.isRegularFile(LessonImages.imagePath(logos, logoId))) {
            throw invalid("WEBSITE_LOGO_INVALID");
        }
        String welcome = text(brand.welcome(), 110);
        return new WebsiteSettings(new WebsiteSettings.Branding(legacy ? WebsiteSettings.BRAND_NAME : name, welcome, logoId, brand.palette()),
            draft.theme(), draft.reduceMotion(), draft.sound());
    }

    private static String text(String source, int max) {
        if (source == null) throw invalid("WEBSITE_SETTINGS_INVALID");
        String value = Normalizer.normalize(source.strip(), Normalizer.Form.NFC);
        if (value.isEmpty() || value.length() > max || value.codePoints().anyMatch(cp -> Character.isISOControl(cp)
            || cp == 0x2028 || cp == 0x2029)) throw invalid("WEBSITE_SETTINGS_INVALID");
        return value;
    }

    private static RoomError invalid(String code) {
        return new RoomError(BAD_REQUEST, code);
    }
}
