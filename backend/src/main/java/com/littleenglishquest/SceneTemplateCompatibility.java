package com.littleenglishquest;

import java.util.Comparator;
import java.util.Set;

final class SceneTemplateCompatibility {
    enum Match { PREFERRED, COMPATIBLE, FALLBACK, INCOMPATIBLE }

    private SceneTemplateCompatibility() {}

    static Match template(SceneTemplate template, VocabularyClassification.Topic topic, VocabularyClassification.Entry word) {
        if (!template.available() || conflictsWithDecoration(template, word)
            || !allows(template.compatibleCategories(), word.category())) return Match.INCOMPATIBLE;
        var best = template.zones().stream().map(zone -> zone.slots().isEmpty() ? zone(zone, word)
            : zone.slots().stream().map(slot -> slot(zone, slot, word)).min(Comparator.naturalOrder()).orElse(Match.INCOMPATIBLE))
            .min(Comparator.naturalOrder()).orElse(Match.INCOMPATIBLE);
        if (best == Match.COMPATIBLE && topic != null && template.compatibleTopics().contains(topic))
            return Match.PREFERRED;
        return best;
    }

    static boolean conflictsWithDecoration(SceneTemplate template, VocabularyClassification.Entry word) {
        return template.decoratedWords().contains(word.normalizedWord());
    }

    static Match zone(SceneTemplate.Zone zone, VocabularyClassification.Entry word) {
        if (zone.capacity() == 0 || !allows(zone.compatibleCategories(), word.category())) return Match.INCOMPATIBLE;
        if (zone.semanticType() == VocabularyClassification.Zone.GENERAL_DISPLAY) return Match.FALLBACK;
        if (word.category() == VocabularyClassification.Category.GENERAL) return Match.INCOMPATIBLE;
        int preference = word.preferredZones().indexOf(zone.semanticType());
        if (preference == 0) return Match.PREFERRED;
        return preference > 0 || !zone.compatibleCategories().isEmpty() ? Match.COMPATIBLE : Match.INCOMPATIBLE;
    }

    static Match slot(SceneTemplate.Zone zone, SceneTemplate.Slot slot, VocabularyClassification.Entry word) {
        if (!zone.id().equals(slot.zoneId()) || !allows(slot.categories(), word.category()) || !allows(slot.sizes(), word.sizeHint())
            || !allows(slot.canonicalWords(), word.normalizedWord())) return Match.INCOMPATIBLE;
        var match = zone(zone, word);
        if (match == Match.INCOMPATIBLE || match == Match.FALLBACK || slot.canonicalWords().isEmpty()) return match;
        return Match.PREFERRED;
    }

    private static <T> boolean allows(Set<T> options, T value) {
        return options.isEmpty() || value != null && options.contains(value);
    }
}
