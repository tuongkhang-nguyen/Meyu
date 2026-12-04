package com.littleenglishquest;

import java.util.List;
import java.util.Set;

record SceneTemplate(String id, int version, String name, Status status, double aspectRatio, Renderer renderer,
                     String backgroundRef, Set<String> decoratedWords, Set<VocabularyClassification.Topic> compatibleTopics,
                     Set<VocabularyClassification.Category> compatibleCategories, List<Zone> zones,
                     List<Layer> layers, Capacity capacity, String fallbackId, String nameVi, String thumbnailRef) {
    enum Status { AVAILABLE, DEVELOPMENT }
    enum Renderer { MAGIC_PLAYGROUND, CLASSROOM, INDOOR }
    enum LayerRole { BACKGROUND, ENVIRONMENT, SURFACES, VOCABULARY_OBJECTS, FOREGROUND, INTERACTION_EFFECTS }
    enum Alignment { CENTER, BOTTOM_CENTER }

    SceneTemplate {
        decoratedWords = copy(decoratedWords);
        compatibleTopics = copy(compatibleTopics);
        compatibleCategories = copy(compatibleCategories);
        zones = zones == null ? List.of() : List.copyOf(zones);
        layers = layers == null ? List.of() : List.copyOf(layers);
    }

    SceneTemplate(String id, int version, String name, Status status, double aspectRatio, Renderer renderer,
                  String backgroundRef, Set<String> decoratedWords, Set<VocabularyClassification.Topic> compatibleTopics,
                  Set<VocabularyClassification.Category> compatibleCategories, List<Zone> zones,
                  List<Layer> layers, Capacity capacity, String fallbackId) {
        this(id, version, name, status, aspectRatio, renderer, backgroundRef, decoratedWords, compatibleTopics,
            compatibleCategories, zones, layers, capacity, fallbackId, null, null);
    }

    @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
    record Display(String id, int version, Renderer renderer, String backgroundRef, Double aspectRatio, String name) {}
    @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
    record Choice(String id, int version, Renderer renderer, String backgroundRef, Double aspectRatio,
                  FindObjects.Environment value, String name, String label, String thumbnail) {}
    record Layer(String id, int order, LayerRole role, Boolean interactive) {
        Layer { interactive = Boolean.TRUE.equals(interactive); }
    }
    record Capacity(int min, int max) {}

    // Top-left origin. x/y describe the top-left corner, and width/height are fractions of the scene.
    record Bounds(double x, double y, double width, double height) {
        boolean valid() {
            return Double.isFinite(x) && Double.isFinite(y) && Double.isFinite(width) && Double.isFinite(height)
                && x >= 0 && y >= 0 && width > 0 && height > 0 && x + width <= 1 && y + height <= 1;
        }

        boolean contains(Bounds inner) {
            double epsilon = 1e-9;
            return inner.x >= x - epsilon && inner.y >= y - epsilon
                && inner.x + inner.width <= x + width + epsilon && inner.y + inner.height <= y + height + epsilon;
        }

        boolean overlaps(Bounds other) {
            double epsilon = 1e-9;
            return x < other.x + other.width - epsilon && other.x < x + width - epsilon
                && y < other.y + other.height - epsilon && other.y < y + height - epsilon;
        }
    }

    record Zone(String id, VocabularyClassification.Zone semanticType, Bounds bounds,
                Set<VocabularyClassification.Category> compatibleCategories, int capacity, List<Slot> slots, String layerId,
                Double surfaceY) {
        Zone {
            compatibleCategories = copy(compatibleCategories);
            slots = slots == null ? List.of() : List.copyOf(slots);
        }
        Zone(String id, VocabularyClassification.Zone semanticType, Bounds bounds,
             Set<VocabularyClassification.Category> compatibleCategories, int capacity, List<Slot> slots, String layerId) {
            this(id, semanticType, bounds, compatibleCategories, capacity, slots, layerId, null);
        }
    }

    record Slot(String id, String zoneId, Bounds bounds, double maxWidth, double maxHeight, Alignment alignment,
                Set<VocabularyClassification.Size> sizes, Set<VocabularyClassification.Category> categories,
                Set<String> canonicalWords, String layerId, Integer priority, Bounds interactionEnvelope) {
        Slot {
            sizes = copy(sizes);
            categories = copy(categories);
            canonicalWords = copy(canonicalWords);
            priority = priority == null ? 0 : priority;
        }
    }

    boolean available() { return status == Status.AVAILABLE; }
    Display display() {
        return new Display(id, version, renderer, backgroundRef, renderer == Renderer.MAGIC_PLAYGROUND ? null : aspectRatio,
            renderer == Renderer.INDOOR ? name : null);
    }
    Choice choice() {
        return new Choice(id, version, renderer, backgroundRef, display().aspectRatio(),
            FindObjects.Environment.forTemplate(id), name, nameVi == null ? name : nameVi, thumbnailRef);
    }

    private static <T> Set<T> copy(Set<T> values) {
        return values == null ? Set.of() : Set.copyOf(values);
    }
}
