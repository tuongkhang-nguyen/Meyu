package com.littleenglishquest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import tools.jackson.databind.json.JsonMapper;

class WebsiteSettingsStoreTest {
    @TempDir Path storage;

    @Test
    void replacesTheLegacyIdentityButKeepsItsThemeAndWelcome() throws Exception {
        Files.writeString(storage.resolve("website-settings.json"), """
            {"branding":{"name":"Little English Quest","welcome":"Chào bé","logoId":"ab7a1de7-62ac-42ea-ab4f-58440fe821e4","palette":"MINT"},
             "theme":"DEFAULT","reduceMotion":true}
            """);
        var store = new WebsiteSettingsStore(storage.toString(), JsonMapper.builder().build());
        assertThat(store.get().identity()).isEqualTo(new WebsiteSettings.Identity("Meyu", "Chào bé", null));
        assertThat(store.get().look()).isEqualTo(new WebsiteSettings.Look(WebsiteSettings.Theme.DEFAULT, WebsiteSettings.Palette.MINT, true));
        assertThat(store.get().appearance().logoUrl()).isNull();
    }

    @Test
    void readsLegacySettingsAndPreservesTheOtherGroupWhenSaving() throws Exception {
        Files.writeString(storage.resolve("website-settings.json"), """
            {"branding":{"name":"English with Mai","welcome":"Hello","palette":"BLOSSOM"},
             "theme":"MID_AUTUMN","roomDefaults":{"mode":"LISTEN_PICTURE","autoReview":true},
             "visibleGames":["LISTEN_PICTURE"],"prefer3d":false,"gamesVersion":1}
            """);
        var mapper = JsonMapper.builder().build();
        var store = new WebsiteSettingsStore(storage.toString(), mapper);
        var legacy = store.get();
        assertThat(legacy.branding().name()).isEqualTo("English with Mai");
        assertThat(legacy.look()).isEqualTo(new WebsiteSettings.Look(
            WebsiteSettings.Theme.MID_AUTUMN, WebsiteSettings.Palette.BLOSSOM, false));
        assertThat(legacy.sound()).isEqualTo(WebsiteSettings.Sound.defaults());
        var next = new WebsiteSettings.Look(WebsiteSettings.Theme.TET, WebsiteSettings.Palette.TET, true);
        assertThat(store.saveLook(next).identity()).isEqualTo(legacy.identity());
        assertThat(store.saveIdentity(WebsiteSettings.defaults().identity()).look()).isEqualTo(next);
        var reopened = new WebsiteSettingsStore(storage.toString(), mapper).get();
        assertThat(reopened.look()).isEqualTo(next);
        assertThat(reopened.identity()).isEqualTo(WebsiteSettings.defaults().identity());
    }

    @Test
    void keepsSoundWhenOtherGroupsChangeAndRejectsAPartialSoundGroup() {
        var mapper = JsonMapper.builder().build();
        var store = new WebsiteSettingsStore(storage.toString(), mapper);
        var quiet = new WebsiteSettings.Sound(false, false, WebsiteSettings.RewardMotion.LIGHT);
        store.saveSound(quiet);
        store.saveLook(WebsiteSettings.Look.defaults());
        store.saveIdentity(WebsiteSettings.defaults().identity());
        assertThat(new WebsiteSettingsStore(storage.toString(), mapper).get().sound()).isEqualTo(quiet);
        assertThat(store.get().appearance().sound()).isEqualTo(quiet);
        assertThatThrownBy(() -> store.saveSound(new WebsiteSettings.Sound(true, null, WebsiteSettings.RewardMotion.FULL)))
            .isInstanceOf(RoomError.class);
        assertThat(store.get().sound()).isEqualTo(quiet);
    }
}
