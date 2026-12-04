package com.littleenglishquest;

import static com.littleenglishquest.ObjectImage.*;

import java.awt.image.BufferedImage;
import java.util.Arrays;
import java.util.BitSet;
import java.util.HashMap;

final class PaperForeground {
    private record Paper(int color, int tolerance) {
        boolean matches(int pixel) {
            int delta = distance(pixel, color);
            return delta <= tolerance || (delta <= tolerance + 7 && neutralWhite(pixel, true));
        }
    }

    static Result remove(BufferedImage source, PaperStrength strength, Reason prior) {
        int width = source.getWidth(), height = source.getHeight();
        int[] pixels = source.getRGB(0, 0, width, height, null, 0, width);
        int[] border = border(width, height);
        var paper = estimatePaper(pixels, border, strength);
        if (paper == null) return fallback(Reason.BORDER_COLOR);

        var contour = new BitSet(pixels.length);
        int contrast = 0;
        for (int i = 0; i < pixels.length; i++) {
            if (!paper.matches(pixels[i])) contour.set(i);
            if (distance(pixels[i], paper.color()) >= 43) contrast++;
        }
        if (contrast < Math.max(20, pixels.length / 500)) return fallback(Reason.WEAK_CONTOUR);
        var barrier = closeSmallGaps(contour, width, height);
        var queue = new int[pixels.length];
        var components = label(barrier, width, height, queue);
        var clipped = new BitSet(pixels.length);
        sealClippedContours(clipped, components, width, Math.min(2, height - 1) * width, 1, -width);
        sealClippedContours(clipped, components, width, (height - 3) * width, 1, width);
        sealClippedContours(clipped, components, height, 2, width, -1);
        sealClippedContours(clipped, components, height, width - 3, width, 1);
        barrier.or(clipped);

        var exterior = floodOutside(barrier, border, width, height, queue);
        if (exterior.cardinality() < Math.max(40, pixels.length / 12)) return fallback(Reason.FOREGROUND_AREA);
        int left = width, top = height, right = -1, bottom = -1;
        for (int i = exterior.nextClearBit(0); i < pixels.length; i = exterior.nextClearBit(i + 1)) {
            left = Math.min(left, i % width);
            top = Math.min(top, i / width);
            right = Math.max(right, i % width);
            bottom = Math.max(bottom, i / width);
        }
        if (right - left < 5 || bottom - top < 5) return fallback(Reason.FOREGROUND_AREA);

        int support = 0, paperLeft = 0;
        for (int i : border) {
            if (exterior.get(i)) support++;
            else if (!clipped.get(i) && neutralWhite(pixels[i], true)) paperLeft++;
        }
        if (support * 5 < border.length * 2) return fallback(prior == null ? Reason.BORDER_COVERAGE : prior);
        if (support * 20 < border.length * 11 && (
            longContact(contour, 2 * width, 1, width) || longContact(contour, (height - 3) * width, 1, width) ||
            longContact(contour, 2, width, height) || longContact(contour, width - 3, width, height)))
            return fallback(Reason.BORDER_CONTACT);

        if (strength != PaperStrength.CHARACTER) softenPaperEdge(pixels, exterior, width, height, paper.color());
        for (int i = exterior.nextSetBit(0); i >= 0; i = exterior.nextSetBit(i + 1)) pixels[i] &= 0x00ffffff;
        var image = new BufferedImage(width, height, BufferedImage.TYPE_INT_ARGB);
        image.setRGB(0, 0, width, height, pixels, 0, width);
        return new Result(Status.PROCESSED, image, null, paperLeft * 12 > border.length);
    }

    // A nearly solid band across one side with little white support often belongs to scenery.
    private static boolean longContact(BitSet contour, int start, int step, int length) {
        int run = 0;
        for (int i = 0; i < length; i++) {
            run = contour.get(start + i * step) ? run + 1 : 0;
            if (run * 5 >= length * 4) return true;
        }
        return false;
    }

    private static Paper estimatePaper(int[] pixels, int[] border, PaperStrength strength) {
        var samples = Arrays.stream(border).filter(index -> neutralWhite(pixels[index], true)).toArray();
        if (samples.length * 5 < border.length * 2) return null;
        int color = medianColor(pixels, samples);
        int[] differences = Arrays.stream(samples).map(index -> distance(pixels[index], color))
            .filter(delta -> delta <= strength.neutral + 5).sorted().toArray();
        if (differences.length * 5 < border.length * 2) return null;
        int variation = differences[(differences.length - 1) * 9 / 10];
        return new Paper(color, Math.clamp(variation + 6, strength.similar, strength.neutral));
    }

    private static BitSet closeSmallGaps(BitSet contour, int width, int height) {
        var closed = (BitSet) contour.clone();
        for (int y = 1; y < height - 1; y++) {
            for (int x = 1; x < width - 1; x++) {
                int i = y * width + x;
                if (contour.get(i)) continue;
                if (contour.get(i - 1) && contour.get(i + 1) ||
                    contour.get(i - width) && contour.get(i + width) ||
                    contour.get(i - width - 1) && contour.get(i + width + 1) ||
                    contour.get(i - width + 1) && contour.get(i + width - 1)) closed.set(i);
            }
        }
        return closed;
    }

    private static int[] label(BitSet barrier, int width, int height, int[] queue) {
        var labels = new int[queue.length];
        int component = 0;
        for (int start = barrier.nextSetBit(0); start >= 0; start = barrier.nextSetBit(start + 1)) {
            if (labels[start] != 0) continue;
            labels[start] = ++component;
            queue[0] = start;
            int tail = 1;
            for (int head = 0; head < tail; head++) {
                int current = queue[head], x = current % width, y = current / width;
                for (int row = Math.max(0, y - 1); row <= Math.min(height - 1, y + 1); row++) {
                    for (int col = Math.max(0, x - 1); col <= Math.min(width - 1, x + 1); col++) {
                        int next = row * width + col;
                        if (!barrier.get(next) || labels[next] != 0) continue;
                        labels[next] = component;
                        queue[tail++] = next;
                    }
                }
            }
        }
        return labels;
    }

    private static void sealClippedContours(BitSet clipped, int[] labels, int length, int start, int step, int outward) {
        var lastContact = new HashMap<Integer, Integer>();
        // Connect two ends of the same contour across the crop edge. The adjacent margin is still floodable.
        for (int pos = 1; pos < length - 1; pos++) {
            int index = start + pos * step;
            int component = labels[index];
            if (component == 0 || (labels[index + outward] == 0 && labels[index + 2 * outward] == 0)) continue;
            Integer previous = lastContact.put(component, pos);
            if (previous == null || pos - previous > length * 4 / 5) continue;
            for (int between = previous; between <= pos; between++) {
                int edge = start + between * step + outward;
                if (labels[edge] == 0) clipped.set(edge);
                if (labels[edge + outward] == 0) clipped.set(edge + outward);
            }
        }
    }

    private static BitSet floodOutside(BitSet barrier, int[] border, int width, int height, int[] queue) {
        var seen = new BitSet(queue.length);
        int tail = 0;
        for (int index : border) tail = enqueue(index, barrier, seen, queue, tail);
        for (int head = 0; head < tail; head++) {
            int i = queue[head], x = i % width, y = i / width;
            if (x > 0) tail = enqueue(i - 1, barrier, seen, queue, tail);
            if (x + 1 < width) tail = enqueue(i + 1, barrier, seen, queue, tail);
            if (y > 0) tail = enqueue(i - width, barrier, seen, queue, tail);
            if (y + 1 < height) tail = enqueue(i + width, barrier, seen, queue, tail);
        }
        return seen;
    }

    private static int enqueue(int i, BitSet barrier, BitSet seen, int[] queue, int tail) {
        if (barrier.get(i) || seen.get(i)) return tail;
        seen.set(i);
        queue[tail] = i;
        return tail + 1;
    }
}
