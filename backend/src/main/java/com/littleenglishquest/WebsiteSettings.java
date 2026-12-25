package com.littleenglishquest;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import java.util.UUID;

@JsonIgnoreProperties({"roomDefaults", "visibleGames", "prefer3d", "gamesVersion"})
record WebsiteSettings(Branding branding, Theme theme, Boolean reduceMotion, Sound sound) {
    static final String BRAND_NAME = "Meyu";
    static final String LEGACY_BRAND_NAME = "Little English Quest";

    WebsiteSettings {
        if (theme == null) theme = Theme.DEFAULT;
        if (reduceMotion == null) reduceMotion = false;
        // Settings and backups written before sound moved to the server have no sound group.
        if (sound == null || !sound.complete()) sound = Sound.defaults();
    }
    enum RewardMotion { FULL, LIGHT, OFF }
    record Sound(Boolean effects, Boolean music, RewardMotion rewardMotion) {
        boolean complete() { return effects != null && music != null && rewardMotion != null; }

        static Sound defaults() { return new Sound(true, true, RewardMotion.FULL); }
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
    record Appearance(String name, String welcome, String logoUrl, Palette palette, Theme theme, boolean reduceMotion, Sound sound) {}

    static WebsiteSettings defaults() {
        return new WebsiteSettings(new Branding(BRAND_NAME, "Cô dạy sáng tạo, bé học say mê", null, Palette.GARDEN),
            Theme.DEFAULT, false, Sound.defaults());
    }

    Look look() { return new Look(theme, branding.palette(), reduceMotion); }
    Identity identity() { return new Identity(branding.name(), branding.welcome(), branding.logoId()); }

    WebsiteSettings withLook(Look look) {
        return new WebsiteSettings(new Branding(branding.name(), branding.welcome(), branding.logoId(), look.palette()),
            look.theme(), look.reduceMotion(), sound);
    }

    WebsiteSettings withIdentity(Identity identity) {
        return new WebsiteSettings(new Branding(identity.name(), identity.welcome(), identity.logoId(), branding.palette()),
            theme, reduceMotion, sound);
    }

    WebsiteSettings withSound(Sound sound) {
        return new WebsiteSettings(branding, theme, reduceMotion, sound);
    }

    Appearance appearance() {
        String logoUrl = branding.logoId() == null ? null : "/api/website-settings/logo?v=" + branding.logoId();
        return new Appearance(branding.name(), branding.welcome(), logoUrl, branding.palette(), theme, reduceMotion, sound);
    }
}
