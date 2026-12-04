package com.littleenglishquest;

import java.awt.geom.AffineTransform;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;

final class ImageOrientation {
    private ImageOrientation() {}

    static int read(byte[] data) {
        var bytes = ByteBuffer.wrap(data);
        if (data.length < 12) return 1;
        if (bytes.getShort(0) == (short) 0xffd8) {
            for (int pos = 2; pos + 4 <= data.length;) {
                if (data[pos++] != (byte) 0xff) break;
                while (pos < data.length && data[pos] == (byte) 0xff) pos++;
                if (pos + 3 > data.length) break;
                int marker = Byte.toUnsignedInt(data[pos++]);
                if (marker == 0xda || marker == 0xd9) break;
                int length = Short.toUnsignedInt(bytes.getShort(pos));
                if (length < 2 || length > data.length - pos) break;
                if (marker == 0xe1 && length >= 8 && bytes.getInt(pos + 2) == 0x45786966
                    && bytes.getShort(pos + 6) == 0) return tiff(data, pos + 8, length - 8);
                pos += length;
            }
        } else if (bytes.getLong(0) == 0x89504e470d0a1a0aL) {
            for (int pos = 8; pos + 12 <= data.length;) {
                int length = bytes.getInt(pos);
                if (length < 0 || length > data.length - pos - 12) break;
                if (bytes.getInt(pos + 4) == 0x65584966) return tiff(data, pos + 8, length);
                pos += 12 + length;
            }
        } else if (bytes.getInt(0) == 0x52494646 && bytes.getInt(8) == 0x57454250) {
            var little = bytes.duplicate().order(ByteOrder.LITTLE_ENDIAN);
            for (int pos = 12; pos + 8 <= data.length;) {
                int length = little.getInt(pos + 4);
                if (length < 0 || length > data.length - pos - 8) break;
                if (bytes.getInt(pos) == 0x45584946) {
                    int header = length >= 6 && bytes.getInt(pos + 8) == 0x45786966 && bytes.getShort(pos + 12) == 0 ? 6 : 0;
                    return tiff(data, pos + 8 + header, length - header);
                }
                pos += 8 + length + (length & 1);
            }
        }
        return 1;
    }

    private static int tiff(byte[] data, int start, int length) {
        if (length < 8) return 1;
        var tiff = ByteBuffer.wrap(data, start, length).slice();
        short order = tiff.getShort(0);
        if (order == 0x4949) tiff.order(ByteOrder.LITTLE_ENDIAN);
        else if (order != 0x4d4d) return 1;
        if (tiff.getShort(2) != 42) return 1;
        int directory = tiff.getInt(4);
        if (directory < 8 || directory > length - 2) return 1;
        int entries = Short.toUnsignedInt(tiff.getShort(directory));
        for (int i = 0, pos = directory + 2; i < entries && pos <= length - 12; i++, pos += 12) {
            if (tiff.getShort(pos) == 0x0112 && tiff.getShort(pos + 2) == 3 && tiff.getInt(pos + 4) == 1) {
                int orientation = tiff.getShort(pos + 8);
                return orientation >= 1 && orientation <= 8 ? orientation : 1;
            }
        }
        return 1;
    }

    static AffineTransform transform(int orientation, int width, int height) {
        return switch (orientation) {
            case 2 -> new AffineTransform(-1, 0, 0, 1, width, 0);
            case 3 -> new AffineTransform(-1, 0, 0, -1, width, height);
            case 4 -> new AffineTransform(1, 0, 0, -1, 0, height);
            case 5 -> new AffineTransform(0, 1, 1, 0, 0, 0);
            case 6 -> new AffineTransform(0, 1, -1, 0, height, 0);
            case 7 -> new AffineTransform(0, -1, -1, 0, height, width);
            case 8 -> new AffineTransform(0, -1, 1, 0, 0, width);
            default -> new AffineTransform();
        };
    }
}
