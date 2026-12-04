package com.littleenglishquest;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import java.util.UUID;

@JsonIgnoreProperties({"roomDefaults", "visibleGames", "prefer3d", "gamesVersion"})
record WebsiteSettings(Branding branding, Theme theme, Boolean reduceMotion) {
    static final String BRAND_NAME = "Meyu";
    static final String LEGACY_BRAND_NAME = "Little English Quest";

    WebsiteSettings {
        if (theme == null) theme = Theme.DEFAULT;
        if (reduceMotion == null) reduceMotion = false;
    }
    enum Palette { GARDEN, SKY, BLOSSOM, MINT, HONEY, TET, MOON, PUMPKIN, CHRISTMAS }
    enum Theme { DEFAULT, TET, MID_AUTUMN, HALLOWEEN, CHRISTMAS }

    record Look(Theme theme, Palette palette, Boolean reduceMotion) {
        Look {
            if (reduceMotion == null) reduceMotion = false;
        }

        static Look defaults() { return new Look(Theme.DEFAULT, Palette.GARDEN, false); }
    }
    record Branding(String name, String welcome, UUID logoId, Palette palette) {}
    record Identity(String name, String welcome, UUID logoId) {}
    record Appearance(String name, String welcome, String logoUrl, Palette palette, Theme theme, boolean reduceMotion) {}

    static WebsiteSettings defaults() {
        return new WebsiteSettings(new Branding(BRAND_NAME, "Cô dạy sáng tạo, bé học say mê", null, Palette.GARDEN),
            Theme.DEFAULT, false);
    }

    Look look() { return new Look(theme, branding.palette(), reduceMotion); }
    Identity identity() { return new Identity(branding.name(), branding.welcome(), branding.logoId()); }

    WebsiteSettings withLook(Look look) {
        return new WebsiteSettings(new Branding(branding.name(), branding.welcome(), branding.logoId(), look.palette()),
            look.theme(), look.reduceMotion());
    }

    WebsiteSettings withIdentity(Identity identity) {
        return new WebsiteSettings(new Branding(identity.name(), identity.welcome(), identity.logoId(), branding.palette()),
            theme, reduceMotion);
    }

    Appearance appearance() {
        String logoUrl = branding.logoId() == null ? null : "/api/website-settings/logo?v=" + branding.logoId();
        return new Appearance(branding.name(), branding.welcome(), logoUrl, branding.palette(), theme, reduceMotion);
    }
}
