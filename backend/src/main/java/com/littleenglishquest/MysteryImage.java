package com.littleenglishquest;

import java.awt.image.BufferedImage;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.IntStream;

final class MysteryImage {
    private static final int SAMPLE = 96;

    record Region(int sourceWidth, int sourceHeight, int x, int y, int width, int height) {
        double ratio() { return (double) width / height; }
    }

    record Quality(boolean lowResolution, boolean whitespace) {}

    static final class Analysis {
        final Region region;
        final Quality quality;
        private final int[] integral;
        private final ConcurrentHashMap<Integer, List<Integer>> clueTiles = new ConcurrentHashMap<>();

        Analysis(Region region, Quality quality, int[] integral) {
            this.region = region;
            this.quality = quality;
            this.integral = integral;
        }

        List<Integer> revealOrder(int rows, int columns) {
            var clue = new ArrayList<>(clueTiles.computeIfAbsent(rows * 100 + columns, ignored -> findClues(rows, columns)));
            var rest = new ArrayList<>(IntStream.range(0, rows * columns).boxed().toList());
            rest.removeAll(clue);
            Collections.shuffle(clue);
            Collections.shuffle(rest);
            if (clue.isEmpty()) return List.copyOf(rest);
            var ordered = new ArrayList<Integer>();
            int c = 0;
            int r = 0;
            int total = rows * columns;
            for (int i = 0; i < total; i++) {
                boolean useClue = c < clue.size() && (i == (2 * c + 1) * total / (2 * clue.size()) || r == rest.size());
                ordered.add(useClue ? clue.get(c++) : rest.get(r++));
            }
            return List.copyOf(ordered);
        }

        private List<Integer> findClues(int rows, int columns) {
            if (integral == null) return List.of();
            var clues = new ArrayList<Integer>();
            for (int row = 0; row < rows; row++) {
                int top = row * SAMPLE / rows;
                int bottom = (row + 1) * SAMPLE / rows;
                for (int col = 0; col < columns; col++) {
                    int left = col * SAMPLE / columns;
                    int right = (col + 1) * SAMPLE / columns;
                    int count = at(right, bottom) - at(right, top) - at(left, bottom) + at(left, top);
                    if (count >= Math.max(1, (bottom - top) * (right - left) / 12)) clues.add(row * columns + col);
                }
            }
            return List.copyOf(clues);
        }

        private int at(int x, int y) { return integral[y * (SAMPLE + 1) + x]; }
    }

    private enum Background {
        TRANSPARENT {
            @Override boolean matches(int pixel) { return (pixel >>> 24) == 0; }
        },
        WHITE {
            @Override boolean matches(int pixel) {
                return (pixel >>> 24) == 255 && (pixel >>> 16 & 255) >= 248
                    && (pixel >>> 8 & 255) >= 248 && (pixel & 255) >= 248;
            }
        };
        abstract boolean matches(int pixel);
    }

    static Analysis inspect(BufferedImage image) {
        int width = image.getWidth();
        int height = image.getHeight();
        Region full = new Region(width, height, 0, 0, width, height);
        int[] pixels = image.getRGB(0, 0, width, height, null, 0, width);
        Background background = border(pixels, width, height);
        if (background == null) return new Analysis(full, quality(full, false), null);

        int left = width;
        int right = -1;
        int top = height;
        int bottom = -1;
        for (int y = 0; y < height; y++) {
            for (int x = 0; x < width; x++) {
                if (background.matches(pixels[y * width + x])) continue;
                left = Math.min(left, x);
                right = Math.max(right, x);
                top = Math.min(top, y);
                bottom = Math.max(bottom, y);
            }
        }
        if (right < 0) return new Analysis(full, quality(full, true), null);
        int padX = Math.max(2, (int) Math.ceil((right - left + 1) * .065));
        int padY = Math.max(2, (int) Math.ceil((bottom - top + 1) * .065));
        left = Math.max(0, left - padX);
        right = Math.min(width - 1, right + padX);
        top = Math.max(0, top - padY);
        bottom = Math.min(height - 1, bottom + padY);
        Region crop = new Region(width, height, left, top, right - left + 1, bottom - top + 1);
        boolean whitespace = crop.width * (long) crop.height < width * (long) height * .72;
        int[] integral = new int[(SAMPLE + 1) * (SAMPLE + 1)];
        for (int y = 1; y <= SAMPLE; y++) {
            int py = top + (2 * y - 1) * crop.height / (2 * SAMPLE);
            int current = y * (SAMPLE + 1);
            for (int x = 1; x <= SAMPLE; x++) {
                int px = left + (2 * x - 1) * crop.width / (2 * SAMPLE);
                int above = current - SAMPLE - 1;
                int filled = background.matches(pixels[py * width + px]) ? 0 : 1;
                integral[current + x] = filled + integral[current + x - 1] + integral[above + x] - integral[above + x - 1];
            }
        }
        return new Analysis(crop, quality(crop, whitespace), integral);
    }

    private static Quality quality(Region region, boolean whitespace) {
        return new Quality(Math.max(region.width, region.height) < 320, whitespace);
    }

    private static Background border(int[] pixels, int width, int height) {
        if (width < 4 || height < 4) return null;
        for (Background background : Background.values()) {
            if (!background.matches(pixels[0]) || !background.matches(pixels[width - 1])
                    || !background.matches(pixels[pixels.length - width]) || !background.matches(pixels[pixels.length - 1])) continue;
            int different = 0;
            for (int x = 0; x < width; x++) {
                if (!background.matches(pixels[x])) different++;
                if (!background.matches(pixels[(height - 1) * width + x])) different++;
            }
            for (int y = 1; y < height - 1; y++) {
                if (!background.matches(pixels[y * width])) different++;
                if (!background.matches(pixels[y * width + width - 1])) different++;
            }
            if (different <= (width + height - 2) * .04) return background;
        }
        return null;
    }

    private MysteryImage() {}
}
