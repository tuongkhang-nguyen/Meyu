package com.littleenglishquest;

import java.awt.image.BufferedImage;
import java.util.Arrays;
import java.util.BitSet;

final class ObjectImage {
    enum Status { ORIGINAL_TRANSPARENT, PROCESSED, FALLBACK, FAILED }
    enum Reason { DIMENSIONS, MIXED_ALPHA, BORDER_COLOR, BORDER_COVERAGE, FOREGROUND_AREA, BORDER_CONTACT, WEAK_CONTOUR, EMPTY_TRIM, ILLUSTRATION }
    record Result(Status status, BufferedImage image, Reason reason, boolean partial, boolean borderOnly) {
        Result(Status status, BufferedImage image, Reason reason) { this(status, image, reason, false); }
        Result(Status status, BufferedImage image, Reason reason, boolean partial) { this(status, image, reason, partial, false); }
    }
    enum PaperStrength {
        AUTO(12, 23), GENTLE(9, 16), STANDARD(12, 23), STRONG(15, 26), CHARACTER(10, 20), BORDER_ONLY(12, 23);

        final int similar;
        final int neutral;
        PaperStrength(int similar, int neutral) { this.similar = similar; this.neutral = neutral; }
    }
    private static final int SIMILAR = 12;
    private static final int DISTINCT = 32;
    private static final int MAX_PIXELS = 1280 * 1280;

    static Result prepare(BufferedImage source) { return prepare(source, null); }

    static Result removePaper(BufferedImage source, PaperStrength strength) {
        int width = source.getWidth(), height = source.getHeight();
        if (width < 8 || height < 8 || (long) width * height > MAX_PIXELS) return fallback(Reason.DIMENSIONS);
        var protectedContent = IllustrationBackground.protect(source, strength == PaperStrength.BORDER_ONLY);
        if (protectedContent != null) return protectedContent;
        var standard = prepare(source, strength);
        if (standard.status() == Status.ORIGINAL_TRANSPARENT || standard.reason() == Reason.DIMENSIONS ||
            standard.reason() == Reason.EMPTY_TRIM || (standard.status() == Status.PROCESSED && strength != PaperStrength.CHARACTER)) return standard;
        var protectedResult = PaperForeground.remove(source, strength, standard.reason());
        if (standard.image() != null) standard.image().flush();
        return protectedResult;
    }

    private static Result prepare(BufferedImage source, PaperStrength strength) {
        int width = source.getWidth(), height = source.getHeight();
        if (width < 8 || height < 8 || (long) width * height > MAX_PIXELS) return fallback(Reason.DIMENSIONS);
        int[] pixels = source.getRGB(0, 0, width, height, null, 0, width);
        int[] border = border(width, height);
        int clear = 0, opaque = 0;
        for (int pixel : pixels) {
            if ((pixel >>> 24) == 0) clear++;
            if ((pixel >>> 24) == 255) opaque++;
        }
        if (strength != null && opaque < pixels.length) {
            return clear == pixels.length ? fallback(Reason.EMPTY_TRIM) : new Result(Status.ORIGINAL_TRANSPARENT, null, null);
        }
        if (clear > 0) {
            int clearBorder = 0;
            for (int index : border) if ((pixels[index] >>> 24) <= 8) clearBorder++;
            return clear >= pixels.length / 20 && clearBorder * 10 >= border.length * 9
                ? trim(pixels, width, height, Status.ORIGINAL_TRANSPARENT) : fallback(Reason.MIXED_ALPHA);
        }
        for (int pixel : pixels) if ((pixel >>> 24) != 255) return fallback(Reason.MIXED_ALPHA);

        int background = medianColor(pixels, border);
        boolean nearWhite = neutralWhite(background, strength != null);
        if (strength != null && !nearWhite) return fallback(Reason.BORDER_COLOR);
        for (int corner : new int[] {0, width - 1, pixels.length - width, pixels.length - 1}) {
            if (!matches(pixels[corner], background, nearWhite, strength)) return fallback(Reason.BORDER_COLOR);
        }
        var removed = connectedBackground(pixels, width, height, background, nearWhite, strength);
        int exterior = 0;
        for (int index : border) if (removed.get(index)) exterior++;
        int count = removed.cardinality();
        if (exterior * 100 < border.length * 98) return fallback(Reason.BORDER_COVERAGE);
        if (count * 5 < pixels.length || pixels.length - count < (nearWhite ? 12 : Math.max(12, pixels.length / 500))) {
            return fallback(Reason.FOREGROUND_AREA);
        }

        int edge = 0, weak = 0, contacts = 0;
        int left = width, right = -1, top = height, bottom = -1;
        for (int y = 0; y < height; y++) {
            for (int x = 0; x < width; x++) {
                int index = y * width + x;
                if (removed.get(index)) continue;
                left = Math.min(left, x);
                right = Math.max(right, x);
                top = Math.min(top, y);
                bottom = Math.max(bottom, y);
                // Permit a few pixels of a printed outline at the edge on otherwise white backgrounds.
                boolean touches = x == 0 || x == width - 1 || y == 0 || y == height - 1;
                if (touches && (!nearWhite || ++contacts > Math.max(3, Math.min(width, height) / 75))) {
                    return fallback(Reason.BORDER_CONTACT);
                }
                if (!nearWhite && (x < 2 || x >= width - 2 || y < 2 || y >= height - 2)) {
                    return fallback(Reason.BORDER_CONTACT);
                }
                if (touches || removed.get(index - 1) || removed.get(index + 1)
                    || removed.get(index - width) || removed.get(index + width)) {
                    edge++;
                    if (distance(pixels[index], background) < DISTINCT &&
                        (!nearWhite || !hasOutline(pixels, removed, width, height, x, y, background))) weak++;
                }
            }
        }
        if (edge == 0 || weak * 5 > edge) return fallback(Reason.WEAK_CONTOUR);
        if (strength != null) {
            int remaining = pixels.length - count;
            if (remaining < Math.max(30, pixels.length / 300) || right - left < 5 || bottom - top < 5)
                return fallback(Reason.FOREGROUND_AREA);
            softenPaperEdge(pixels, removed, width, height, background);
        }
        for (int index = removed.nextSetBit(0); index >= 0; index = removed.nextSetBit(index + 1)) {
            pixels[index] &= 0x00ffffff;
        }
        if (strength == null) return trim(pixels, width, height, Status.PROCESSED);
        var result = new BufferedImage(width, height, BufferedImage.TYPE_INT_ARGB);
        result.setRGB(0, 0, width, height, pixels, 0, width);
        return new Result(Status.PROCESSED, result, null);
    }

    static int[] border(int width, int height) {
        int[] indexes = new int[2 * (width + height) - 4];
        int next = 0;
        for (int x = 0; x < width; x++) {
            indexes[next++] = x;
            indexes[next++] = (height - 1) * width + x;
        }
        for (int y = 1; y < height - 1; y++) {
            indexes[next++] = y * width;
            indexes[next++] = y * width + width - 1;
        }
        return indexes;
    }

    static int medianColor(int[] pixels, int[] border) {
        int color = 0;
        int[] channel = new int[border.length];
        for (int shift = 0; shift <= 16; shift += 8) {
            for (int i = 0; i < border.length; i++) channel[i] = (pixels[border[i]] >>> shift) & 255;
            Arrays.sort(channel);
            color |= channel[channel.length / 2] << shift;
        }
        return color;
    }

    static int distance(int a, int b) {
        return Math.max(Math.abs((a & 255) - (b & 255)), Math.max(
            Math.abs(((a >>> 8) & 255) - ((b >>> 8) & 255)),
            Math.abs(((a >>> 16) & 255) - ((b >>> 16) & 255))));
    }

    static boolean neutralWhite(int color, boolean paper) {
        int r = (color >>> 16) & 255, g = (color >>> 8) & 255, b = color & 255;
        int min = Math.min(r, Math.min(g, b));
        return min >= (paper ? 222 : 229) && Math.max(r, Math.max(g, b)) - min <= (paper ? 23 : 14);
    }

    private static boolean matches(int pixel, int background, boolean nearWhite, PaperStrength strength) {
        int difference = distance(pixel, background);
        if (strength == null) return difference <= SIMILAR || nearWhite && difference <= 23 && neutralWhite(pixel, false);
        return difference <= strength.similar || difference <= strength.neutral && neutralWhite(pixel, true);
    }

    static void softenPaperEdge(int[] pixels, BitSet removed, int width, int height, int background) {
        for (int y = 1; y < height - 1; y++) {
            for (int x = 1; x < width - 1; x++) {
                int index = y * width + x;
                int delta = distance(pixels[index], background);
                if (removed.get(index) || delta >= DISTINCT ||
                    !(removed.get(index - 1) || removed.get(index + 1) || removed.get(index - width) || removed.get(index + width))) continue;
                int alpha = Math.max(150, 255 * delta / DISTINCT);
                int color = 0;
                for (int shift = 0; shift <= 16; shift += 8) {
                    int paper = background >>> shift & 255;
                    int observed = pixels[index] >>> shift & 255;
                    int subject = paper + (observed - paper) * 255 / alpha;
                    color |= Math.clamp(subject, 0, 255) << shift;
                }
                pixels[index] = alpha << 24 | color;
            }
        }
    }

    private static boolean hasOutline(int[] pixels, BitSet removed, int width, int height, int x, int y, int background) {
        for (int row = Math.max(0, y - 2); row <= Math.min(height - 1, y + 2); row++) {
            for (int column = Math.max(0, x - 2); column <= Math.min(width - 1, x + 2); column++) {
                int index = row * width + column;
                if (!removed.get(index) && distance(pixels[index], background) >= DISTINCT) return true;
            }
        }
        return false;
    }

    private static BitSet connectedBackground(int[] pixels, int width, int height, int background, boolean nearWhite, PaperStrength strength) {
        var seen = new BitSet(pixels.length);
        int[] queue = new int[pixels.length];
        int end = 1;
        seen.set(0);
        if (strength != null) {
            for (int index : border(width, height))
                end = enqueue(index, pixels, background, nearWhite, strength, seen, queue, end);
        }
        for (int head = 0; head < end; head++) {
            int i = queue[head];
            int x = i % width, y = i / width;
            if (x > 0) end = enqueue(i - 1, pixels, background, nearWhite, strength, seen, queue, end);
            if (x + 1 < width) end = enqueue(i + 1, pixels, background, nearWhite, strength, seen, queue, end);
            if (y > 0) end = enqueue(i - width, pixels, background, nearWhite, strength, seen, queue, end);
            if (y + 1 < height) end = enqueue(i + width, pixels, background, nearWhite, strength, seen, queue, end);
        }
        return seen;
    }

    private static int enqueue(int i, int[] pixels, int background, boolean nearWhite, PaperStrength strength, BitSet seen, int[] queue, int end) {
        if (seen.get(i) || !matches(pixels[i], background, nearWhite, strength)) return end;
        seen.set(i);
        queue[end] = i;
        return end + 1;
    }

    private static Result trim(int[] pixels, int width, int height, Status status) {
        int left = width, top = height, right = -1, bottom = -1;
        for (int y = 0; y < height; y++) {
            for (int x = 0; x < width; x++) {
                if ((pixels[y * width + x] >>> 24) == 0) continue;
                left = Math.min(left, x);
                right = Math.max(right, x);
                top = Math.min(top, y);
                bottom = Math.max(bottom, y);
            }
        }
        int w = right - left + 1, h = bottom - top + 1;
        if (w < 2 || h < 2 || w * h < 12) return fallback(Reason.EMPTY_TRIM);
        int padX = Math.max(1, Math.round(w * .06f)), padY = Math.max(1, Math.round(h * .06f));
        var trimmed = new BufferedImage(w + 2 * padX, h + 2 * padY, BufferedImage.TYPE_INT_ARGB);
        trimmed.setRGB(padX, padY, w, h, pixels, top * width + left, width);
        return new Result(status, trimmed, null);
    }

    static Result fallback(Reason reason) { return new Result(Status.FALLBACK, null, reason); }
}
