package com.littleenglishquest;

import static com.littleenglishquest.ObjectImage.*;

import java.awt.image.BufferedImage;

final class IllustrationBackground {
    static Result protect(BufferedImage image, boolean marginsOnly) {
        int width = image.getWidth(), height = image.getHeight();
        int[] pixels = image.getRGB(0, 0, width, height, null, 0, width);
        int clear = 0; boolean translucent = false;
        for (int pixel : pixels) {
            if ((pixel >>> 24) != 255) translucent = true;
            if ((pixel >>> 24) == 0) clear++;
        }
        if (translucent) return clear == pixels.length ? fallback(Reason.EMPTY_TRIM) : new Result(Status.ORIGINAL_TRANSPARENT, null, null);

        int[] columns = new int[width], rows = new int[height];
        for (int y = 0; y < height; y++) {
            for (int x = 0; x < width; x++) {
                if (neutralWhite(pixels[y * width + x], true)) continue;
                columns[x]++;
                rows[y]++;
            }
        }
        int left = boundary(columns, 1), right = boundary(columns, -1);
        int top = boundary(rows, 1), bottom = boundary(rows, -1);
        if (right - left < 7 || bottom - top < 7) return marginsOnly ? fallback(Reason.FOREGROUND_AREA) : null;
        boolean scene = looksLikePanel(pixels, width, height, left, top, right, bottom);
        if (!marginsOnly && !scene) return null;

        // Require paper on every side before removing margins. An isolated white band can be part of a scene.
        var original = fallback(scene ? Reason.ILLUSTRATION : Reason.BORDER_COVERAGE);
        if (left < 2 || top < 2 || width - 1 - right < 2 || height - 1 - bottom < 2) return original;
        int paper = medianColor(pixels, border(width, height));
        if (!neutralWhite(paper, true)) return original;
        left--; top--; right++; bottom++;
        for (int y = 0; y < height; y++) {
            for (int x = 0; x < width; x++) {
                if (x >= left && x <= right && y >= top && y <= bottom) continue;
                int index = y * width + x;
                if (distance(pixels[index], paper) > 16) return original;
                pixels[index] &= 0x00ffffff;
            }
        }
        var result = new BufferedImage(width, height, BufferedImage.TYPE_INT_ARGB);
        result.setRGB(0, 0, width, height, pixels, 0, width);
        return new Result(Status.PROCESSED, result, null, false, true);
    }

    private static int boundary(int[] counts, int direction) {
        int i = direction > 0 ? 0 : counts.length - 1;
        while (i >= 0 && i < counts.length && counts[i] == 0) i += direction;
        return i;
    }

    private static boolean looksLikePanel(int[] pixels, int width, int height, int left, int top, int right, int bottom) {
        int w = right - left + 1, h = bottom - top + 1;
        long area = (long) w * h;
        if (area * 2 < (long) width * height) return false;
        int bandX = Math.max(2, w / 8), bandY = Math.max(2, h / 8);
        int ink = 0, leftInk = 0, topInk = 0, rightInk = 0, bottomInk = 0;
        int reference = pixels[(top + h / 2) * width + left + w / 2];
        int variedInk = 0;
        boolean innerWhite = false;
        for (int y = top; y <= bottom; y++) {
            for (int x = left; x <= right; x++) {
                int pixel = pixels[y * width + x];
                if (neutralWhite(pixel, true)) {
                    if (x - left >= 2 && right - x >= 2 && y - top >= 2 && bottom - y >= 2) innerWhite = true;
                    continue;
                }
                if (distance(pixel, reference) > 18) variedInk++;
                ink++;
                if (x - left < bandX) leftInk++;
                if (right - x < bandX) rightInk++;
                if (y - top < bandY) topInk++;
                if (bottom - y < bandY) bottomInk++;
            }
        }
        // A dense frame has color running near its perimeter. Rounded objects on paper usually have sparse bands.
        if (ink * 100L < area * 72 || (!innerWhite && variedInk * 100L <= ink)) return false;
        int supportedSides = 0;
        if (leftInk * 5 >= bandX * h * 3) supportedSides++;
        if (rightInk * 5 >= bandX * h * 3) supportedSides++;
        if (topInk * 5 >= bandY * w * 3) supportedSides++;
        if (bottomInk * 5 >= bandY * w * 3) supportedSides++;
        return supportedSides >= 3;
    }
}
