package com.littleenglishquest;

import static org.springframework.http.HttpStatus.CONFLICT;

import java.io.IOException;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import tools.jackson.databind.json.JsonMapper;

/** Prices in the child's space. kid-prices.json is written from the browser's catalog, and a frontend test keeps both equal. */
record KidPrices(Map<String, Integer> items, Map<String, Integer> rooms, Map<String, String> places) {
    static final KidPrices ALL = load();

    private static KidPrices load() {
        try (var source = KidPrices.class.getResourceAsStream("/kid-prices.json")) {
            return JsonMapper.builder().build().readValue(source.readAllBytes(), KidPrices.class);
        } catch (IOException failure) { throw new IllegalStateException("Cannot read kid-prices.json", failure); }
    }

    /** Stars paid must match what the child gained, and undoing gives back exactly the price. Nothing appears or vanishes for free. */
    static void requireFair(Pupil.State before, Pupil.State after) {
        // An item may have moved to another space; its owner may walk in without paying.
        var open = new HashSet<>(before.rooms());
        before.owned().forEach(item -> { if (ALL.places.containsKey(item)) open.add(ALL.places.get(item)); });
        int due = cost(ALL.items, after.owned(), before.owned()) + cost(ALL.rooms, after.rooms(), open)
            - cost(ALL.items, before.owned(), after.owned()) - cost(ALL.rooms, before.rooms(), after.rooms());
        if (after.spent() - before.spent() != due) throw new RoomError(CONFLICT, "PUPIL_PRICE");
    }

    private static int cost(Map<String, Integer> prices, List<String> has, java.util.Collection<String> had) {
        var known = Set.copyOf(had);
        int sum = 0;
        for (String id : has) if (!known.contains(id)) {
            Integer price = prices.get(id);
            if (price == null) throw new RoomError(CONFLICT, "PUPIL_PRICE");
            sum += price;
        }
        return sum;
    }
}
