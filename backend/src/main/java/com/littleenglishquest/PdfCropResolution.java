package com.littleenglishquest;

/** Pure geometry and resource policy for a normalized crop on a rotated PDF page. */
final class PdfCropResolution {
    static final int TARGET_SIDE = 900;
    static final float MAX_SCALE = 8f; // 576 DPI
    private static final double MAX_EQUIVALENT_PAGE_SIDE = 8000;

    record Plan(double x, double y, double width, double height, float scale) {}

    private PdfCropResolution() {}

    static Plan plan(float pageWidth, float pageHeight, int rotation,
            double x, double y, double width, double height) {
        if (!(pageWidth > 0 && pageHeight > 0) || !Float.isFinite(pageWidth) || !Float.isFinite(pageHeight)
                || Math.max(pageWidth, pageHeight) > 3000 || !Double.isFinite(x + y + width + height)
                || x < 0 || y < 0 || x >= 1 || y >= 1 || width <= 0 || height <= 0
                || x + width > 1.000001 || y + height > 1.000001)
            return null;
        int angle = Math.floorMod(rotation, 360);
        if (angle % 90 != 0) return null;
        double right = Math.min(1, x + width), bottom = Math.min(1, y + height);
        width = right - x;
        height = bottom - y;
        boolean swapped = angle == 90 || angle == 270;
        // Keep the previous minimum selectable size, measured on the old preview.
        // Otherwise a tiny invalid crop could become valid merely by rendering at high DPI.
        float previewScale = Math.min(1.8f, 1850f / Math.max(pageWidth, pageHeight));
        int previewWidth = Math.max(1, (int) Math.floor((swapped ? pageHeight : pageWidth) * previewScale));
        int previewHeight = Math.max(1, (int) Math.floor((swapped ? pageWidth : pageHeight) * previewScale));
        if (Math.ceil(right * previewWidth) - Math.floor(x * previewWidth) < 16 ||
                Math.ceil(bottom * previewHeight) - Math.floor(y * previewHeight) < 16)
            return null;

        // Display coordinates are top-left normalized after rotation. PDF crop boxes use
        // bottom-left, unrotated page coordinates, relative here to the original crop box.
        double rx, ry, rw, rh;
        switch (angle) {
            case 90 -> { rx = y; ry = x; rw = height; rh = width; }
            case 180 -> { rx = 1 - right; ry = y; rw = width; rh = height; }
            case 270 -> { rx = 1 - bottom; ry = 1 - right; rw = height; rh = width; }
            default -> { rx = x; ry = 1 - bottom; rw = width; rh = height; }
        }
        rw *= pageWidth;
        rh *= pageHeight;
        float scale = (float) Math.min(MAX_SCALE, Math.min(
                TARGET_SIDE / Math.max(rw, rh), MAX_EQUIVALENT_PAGE_SIDE / Math.max(pageWidth, pageHeight)));
        return new Plan(rx * pageWidth, ry * pageHeight, rw, rh, scale);
    }
}
