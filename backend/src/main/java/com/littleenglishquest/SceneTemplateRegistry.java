package com.littleenglishquest;

import java.io.IOException;
import java.io.InputStream;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.json.JsonMapper;

final class SceneTemplateRegistry {
    private static final Pattern ID = Pattern.compile("[a-z][a-z0-9-]{0,63}");
    private static final System.Logger LOG = System.getLogger(SceneTemplateRegistry.class.getName());
    private final SceneTemplate defaultTemplate;
    private final Map<String, SceneTemplate> templates;
    private final Map<String, String> rejected;

    private static final class BuiltIn {
        static final SceneTemplateRegistry REGISTRY = loadBuiltIn();
    }

    static SceneTemplateRegistry builtIn() {
        if (BuiltIn.REGISTRY == null) throw new RoomError(HttpStatus.INTERNAL_SERVER_ERROR, "SCENE_TEMPLATE_UNAVAILABLE");
        return BuiltIn.REGISTRY;
    }

    private static SceneTemplateRegistry loadBuiltIn() {
        try (var resource = SceneTemplateRegistry.class.getResourceAsStream("/scene-templates.json")) {
            if (resource == null) throw new IllegalArgumentException("Missing scene template resource");
            var registry = read(resource);
            registry.rejected().forEach((id, reason) -> LOG.log(System.Logger.Level.WARNING, "Scene template {0}: {1}", id, reason));
            return registry;
        } catch (IOException | RuntimeException failure) {
            LOG.log(System.Logger.Level.ERROR, "Scene templates could not be loaded: " + failure.getMessage());
            return null;
        }
    }

    static SceneTemplateRegistry read(InputStream stream) {
        var json = JsonMapper.builder().disable(DeserializationFeature.ACCEPT_FLOAT_AS_INT).build();
        var root = json.readTree(stream);
        var candidates = new LinkedHashMap<String, SceneTemplate>();
        var errors = new LinkedHashMap<String, String>();
        var seen = new HashSet<String>();
        var definitions = root.path("templates");
        if (!definitions.isArray()) throw new IllegalArgumentException("Expected a scene template list");
        for (int index = 0; index < definitions.size(); index++) {
            var node = definitions.get(index);
            String id = node.path("id").asString("");
            if (!validId(id)) {
                errors.put("#" + (index + 1), "Invalid template ID");
            } else if (!seen.add(id)) {
                errors.put(id, "Duplicate template ID");
            } else {
                try {
                    var template = json.treeToValue(node, SceneTemplate.class);
                    validate(template);
                    candidates.put(id, template);
                } catch (IllegalArgumentException failure) {
                    errors.put(id, failure.getMessage());
                } catch (RuntimeException failure) {
                    errors.put(id, "Invalid template fields: " + failure.getMessage());
                }
            }
        }
        validateFallbacks(candidates, errors);
        errors.keySet().forEach(candidates::remove);
        String defaultId = root.path("defaultId").asString("");
        var defaultTemplate = candidates.get(defaultId);
        if (defaultTemplate == null || !defaultTemplate.available()) {
            throw new IllegalArgumentException("Invalid default scene template " + defaultId + ": "
                + errors.getOrDefault(defaultId, "missing or unavailable"));
        }
        return new SceneTemplateRegistry(defaultTemplate, candidates, errors);
    }

    private SceneTemplateRegistry(SceneTemplate defaultTemplate, Map<String, SceneTemplate> templates, Map<String, String> rejected) {
        this.defaultTemplate = defaultTemplate;
        this.templates = Map.copyOf(templates);
        this.rejected = Map.copyOf(rejected);
    }

    SceneTemplate defaultTemplate() { return defaultTemplate; }
    Optional<SceneTemplate> find(String id) { return id == null ? Optional.empty() : Optional.ofNullable(templates.get(id)); }
    Optional<SceneTemplate> find(String id, int version) { return find(id).filter(template -> template.version() == version); }
    boolean contains(String id) { return find(id).isPresent(); }
    Map<String, String> rejected() { return rejected; }

    List<SceneTemplate> available() {
        return templates.values().stream().filter(SceneTemplate::available)
            .sorted(java.util.Comparator.comparing(SceneTemplate::id)).toList();
    }

    SceneTemplate resolve(String id, Integer version) {
        var template = find(id).orElse(null);
        while (template != null) {
            if (template.available() && (version == null || template.version() == version)) return template;
            template = find(template.fallbackId()).orElse(null);
            version = null;
        }
        return defaultTemplate;
    }

    private static void validateFallbacks(Map<String, SceneTemplate> candidates, Map<String, String> errors) {
        // Walk only the original structural results, so diagnostics are independent of file order.
        var invalid = new HashSet<>(errors.keySet());
        for (var template : candidates.values()) {
            if (invalid.contains(template.id())) continue;
            var chain = new HashSet<String>();
            String id = template.id();
            while (id != null) {
                var current = candidates.get(id);
                if (current == null || invalid.contains(id)) {
                    errors.put(template.id(), "Missing or invalid fallback " + id);
                    break;
                }
                if (!chain.add(id)) {
                    errors.put(template.id(), "Fallback cycle");
                    break;
                }
                id = current.fallbackId();
            }
        }
    }

    private static void validate(SceneTemplate template) {
        require(template.version() > 0 && template.name() != null && !template.name().isBlank() && template.status() != null,
            "Invalid version, name or status");
        require(Double.isFinite(template.aspectRatio()) && template.aspectRatio() > 0, "Invalid aspect ratio");
        require(!template.available() || template.renderer() != null,
            "Available template needs a gameplay renderer");
        if (template.renderer() == SceneTemplate.Renderer.CLASSROOM || template.renderer() == SceneTemplate.Renderer.INDOOR) {
            require(template.backgroundRef() != null && template.backgroundRef().matches("/art/[a-z0-9/-]+\\.svg"),
                "Classroom needs a local background resource");
        }
        if (template.renderer() == SceneTemplate.Renderer.INDOOR) {
            require(template.nameVi() != null && !template.nameVi().isBlank() && template.thumbnailRef() != null,
                "Indoor scene needs a localized name and thumbnail");
        }
        require(template.thumbnailRef() == null || template.thumbnailRef().matches("/art/[a-z0-9/-]+\\.svg"),
            "Thumbnail needs a local resource");
        require(canonical(template.decoratedWords()), "Decoration words must use canonical form");
        var capacity = template.capacity();
        require(capacity != null && capacity.min() >= 0 && capacity.max() >= capacity.min(), "Invalid template capacity");
        require(!template.available() || capacity.max() > 0, "Available template needs object capacity");
        var layers = new HashSet<String>();
        var orders = new HashSet<Integer>();
        for (var layer : template.layers()) {
            require(validId(layer.id()) && layers.add(layer.id()), "Invalid or duplicate layer ID");
            require(layer.role() != null && orders.add(layer.order()), "Invalid layer role or duplicate order");
            require(!layer.interactive() || layer.role() == SceneTemplate.LayerRole.VOCABULARY_OBJECTS, "Only vocabulary layers may be interactive");
        }
        require(!template.available() || template.layers().stream().anyMatch(SceneTemplate.Layer::interactive), "Missing vocabulary layer");
        var zones = new HashSet<String>();
        var slots = new HashSet<String>();
        long zoneCapacity = 0;
        for (var zone : template.zones()) {
            require(validId(zone.id()) && zones.add(zone.id()), "Invalid or duplicate zone ID");
            require(zone.semanticType() != null && zone.bounds() != null && zone.bounds().valid(), "Invalid zone bounds or semantic type");
            require(zone.layerId() != null && layers.contains(zone.layerId()), "Unknown zone layer");
            require(zone.capacity() >= 0 && (zone.slots().isEmpty() || zone.capacity() <= zone.slots().size()), "Invalid zone capacity");
            require(zone.surfaceY() == null || Double.isFinite(zone.surfaceY()) && zone.surfaceY() > zone.bounds().y()
                && zone.surfaceY() <= zone.bounds().y() + zone.bounds().height() + 1e-9, "Invalid surface baseline");
            zoneCapacity += zone.capacity();
            for (var slot : zone.slots()) {
                require(validId(slot.id()) && slots.add(slot.id()), "Invalid or duplicate slot ID");
                require(zone.id().equals(slot.zoneId()), "Slot must reference its containing zone");
                require(slot.bounds() != null && slot.bounds().valid() && zone.bounds().contains(slot.bounds()), "Slot bounds must fit its zone");
                require(slot.maxWidth() > 0 && slot.maxWidth() <= slot.bounds().width()
                    && slot.maxHeight() > 0 && slot.maxHeight() <= slot.bounds().height(), "Invalid slot size limit");
                require(slot.interactionEnvelope() == null || slot.interactionEnvelope().valid()
                    && slot.interactionEnvelope().contains(slot.bounds()), "Invalid slot interaction envelope");
                require(slot.layerId() != null && layers.contains(slot.layerId()), "Unknown slot layer");
                require(slot.alignment() != null && slot.priority() >= 0, "Invalid slot alignment or priority");
                require(canonical(slot.canonicalWords()), "Slot words must use canonical form");
            }
        }
        require(capacity.max() <= zoneCapacity, "Template capacity exceeds zone capacity");
    }

    private static boolean validId(String id) { return id != null && ID.matcher(id).matches(); }

    private static boolean canonical(java.util.Set<String> words) {
        return words.stream().allMatch(word -> !word.isBlank() && word.equals(VocabularyClassification.normalize(word)));
    }

    private static void require(boolean valid, String message) {
        if (!valid) throw new IllegalArgumentException(message);
    }
}
