package com.littleenglishquest;

import static org.springframework.http.HttpStatus.BAD_REQUEST;
import static org.springframework.http.HttpStatus.PAYLOAD_TOO_LARGE;

import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.geom.Point2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.IdentityHashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.TreeSet;
import java.util.stream.IntStream;
import java.util.concurrent.TimeUnit;
import java.util.function.BiConsumer;
import javax.imageio.ImageIO;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.contentstream.PDFGraphicsStreamEngine;
import org.apache.pdfbox.contentstream.operator.Operator;
import org.apache.pdfbox.cos.COSBase;
import org.apache.pdfbox.cos.COSName;
import org.apache.pdfbox.io.IOUtils;
import org.apache.pdfbox.io.RandomAccessReadBuffer;
import org.apache.pdfbox.rendering.PDFRenderer;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.graphics.image.PDImage;
import org.apache.pdfbox.pdmodel.encryption.InvalidPasswordException;
import org.apache.pdfbox.text.PDFTextStripper;
import org.apache.pdfbox.text.TextPosition;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

final class CurriculumPdf {
    private static final Logger LOG = LoggerFactory.getLogger(CurriculumPdf.class);
    static final int MAX_UPLOAD = 100 * 1024 * 1024;
    static final int MAX_PAGES = 300;
    static final int MAX_RANGE = 100;
    static final int MAX_CANDIDATES = 240;
    private static final long MAX_IMAGE_PIXELS = 4_000_000;
    private static final long MAX_DECODE_PIXELS = 30_000_000;
    private static final int MAX_ENCODED = 24 * 1024 * 1024;
    // A small server crops slowly. What does not fit in this time waits for the next pass instead of timing out.
    private static final long CROP_SECONDS = 60;

    enum Status {
        HIGH_CONFIDENCE, NEEDS_REVIEW, NOT_FOUND, ALREADY_HAS_IMAGE
    }

    record Unit(String code, String number, String title) {
    }

    record Hints(String page, String group, String order, String label, String fingerprint, List<String> coordinates) {
        Hints(String page, String group, String order, String label, String fingerprint) {
            this(page, group, order, label, fingerprint, List.of());
        }

        boolean hasCoordinates() {
            return coordinates.stream().anyMatch(value -> !value.isEmpty());
        }

        Crop crop() {
            return Crop.from(page, coordinates);
        }

        boolean present() {
            return !page.isEmpty() || !group.isEmpty() || !order.isEmpty() || !label.isEmpty();
        }

        boolean valid() {
            return number(page) >= 0 && number(group) >= 0 && number(order) >= 0;
        }

        private static int number(String text) {
            if (text.isEmpty())
                return 0;
            if (!text.matches("[0-9]{1,6}"))
                return -1;
            int value = Integer.parseInt(text);
            return value > 0 ? value : -1;
        }
    }

    record Term(String code, String word, String meaning, String imageKey, List<Unit> units, Hints hints) {
    }

    enum Source {
        AUTO, EXCEL, EXCEL_CONFLICT, COORDINATE
    }

    /** PAGE_MATCH: the file is not identified in Excel, but the word is printed on the page Excel names. */
    enum CropStatus {
        NONE, VERIFIED, PAGE_MATCH, UNVERIFIED, SOURCE_MISMATCH, INVALID, UNAVAILABLE
    }

    record Candidate(UUID id, int page, Crop region) {
        Candidate(UUID id, int page) {
            this(id, page, null);
        }
    }

    record Crop(int page, double x, double y, double width, double height) {
        private static final double EPSILON = 0.000001;

        static Crop from(Map<String, String> row) {
            return from(row.getOrDefault("pdf_page", ""), Curriculum.CROP_FIELDS.stream()
                    .map(field -> row.getOrDefault(field, "")).toList());
        }

        static Crop from(String page, List<String> coordinates) {
            int number = Hints.number(page);
            if (number < 1 || number > MAX_PAGES || coordinates.size() != 4)
                return null;
            try {
                var crop = new Crop(number, number(coordinates.get(0)), number(coordinates.get(1)),
                        number(coordinates.get(2)), number(coordinates.get(3)));
                return crop.valid() ? crop : null;
            } catch (NumberFormatException invalid) {
                return null;
            }
        }

        private static double number(String text) {
            return new java.math.BigDecimal(text).doubleValue();
        }

        boolean valid() {
            return Double.isFinite(x) && Double.isFinite(y) && Double.isFinite(width) && Double.isFinite(height) &&
                    x >= 0 && y >= 0 && width > 0 && height > 0 && x < 1 && y < 1 &&
                    x + width <= 1 + EPSILON && y + height <= 1 + EPSILON;
        }
    }

    record Match(Term term, Status status, List<Candidate> candidates, Source source, CropStatus cropStatus) {
    }

    private record CropTarget(String term, Crop region) {
    }

    record Analysis(int pages, List<Integer> analyzedPages, int readableTextPages, int skippedPages,
            List<Match> matches,
            Map<UUID, byte[]> images, byte[] cover, boolean limited) {
    }

    private record Rect(double x, double y, double w, double h) {
        double right() {
            return x + w;
        }

        double bottom() {
            return y + h;
        }

        double cx() {
            return x + w / 2;
        }

        double cy() {
            return y + h / 2;
        }

        Rect union(Rect b) {
            double left = Math.min(x, b.x), top = Math.min(y, b.y);
            return new Rect(left, top, Math.max(right(), b.right()) - left, Math.max(bottom(), b.bottom()) - top);
        }

        Rect intersection(Rect b) {
            double left = Math.max(x, b.x), top = Math.max(y, b.y);
            return new Rect(left, top, Math.max(0, Math.min(right(), b.right()) - left),
                    Math.max(0, Math.min(bottom(), b.bottom()) - top));
        }
    }

    private record Token(String text, Rect area) {
    }

    private record Occurrence(int page, Rect area, PDImage image) {
    }

    private record Scored(Occurrence occurrence, double score, boolean scoped) {
    }

    static List<String> words(String text) {
        var value = java.text.Normalizer.normalize(text, java.text.Normalizer.Form.NFKC).toLowerCase(Locale.ROOT);
        return Arrays.stream(value.split("[^\\p{L}\\p{N}]+")).filter(token -> !token.isEmpty()).toList();
    }

    static Analysis analyze(byte[] bytes, Integer from, Integer to, List<Term> terms, List<Unit> units,
            boolean replace) {
        if (bytes.length > MAX_UPLOAD)
            throw new RoomError(PAYLOAD_TOO_LARGE, "PDF_SIZE");
        if (bytes.length < 8 || !new String(bytes, 0, 5, java.nio.charset.StandardCharsets.US_ASCII).equals("%PDF-"))
            throw bad("PDF_FORMAT");
        return analyze(() -> Loader.loadPDF(new RandomAccessReadBuffer(bytes), IOUtils.createTempFileOnlyStreamCache()),
                fingerprint(bytes), from, to, terms, units, replace, (processed, total) -> {
                }, false);
    }

    static Analysis analyze(Path file, String fingerprint, Integer from, Integer to, List<Term> terms, List<Unit> units,
            boolean replace) {
        return analyze(file, fingerprint, from, to, terms, units, replace, (processed, total) -> {
        });
    }

    static Analysis analyze(Path file, String fingerprint, Integer from, Integer to, List<Term> terms, List<Unit> units,
            boolean replace, BiConsumer<Integer, Integer> progress) {
        return analyze(file, fingerprint, from, to, terms, units, replace, progress, false);
    }

    static Analysis analyze(Path file, String fingerprint, Integer from, Integer to, List<Term> terms, List<Unit> units,
            boolean replace, BiConsumer<Integer, Integer> progress, boolean renderCover) {
        return analyze(() -> Loader.loadPDF(file.toFile(), IOUtils.createTempFileOnlyStreamCache()),
                fingerprint, from, to, terms, units, replace, progress, renderCover);
    }

    @FunctionalInterface
    private interface OpenPdf {
        PDDocument open() throws IOException;
    }

    private static Analysis analyze(OpenPdf pdf, String fingerprint, Integer from, Integer to, List<Term> terms,
            List<Unit> units, boolean replace, BiConsumer<Integer, Integer> progress, boolean renderCover) {
        try (PDDocument document = pdf.open()) {
            if (document.isEncrypted())
                throw bad("PDF_PASSWORD");
            int count = document.getNumberOfPages();
            if (count < 1 || count > MAX_PAGES)
                throw bad("PDF_PAGES");
            var pages = pagesToAnalyze(count, from, to, terms, replace, fingerprint);
            var images = new LinkedHashMap<UUID, byte[]>();
            var plannedCrops = new HashMap<Integer, List<CropTarget>>();
            var cropped = new HashMap<String, Candidate>();
            var cropStatuses = new HashMap<String, CropStatus>();
            // Words left for the next pass because this one already holds as many pictures as it may.
            var postponed = new HashSet<String>();
            for (Term term : terms) {
                Hints hint = term.hints();
                if (!hint.hasCoordinates() || !replace && !term.imageKey().isEmpty())
                    continue;
                var region = hint.crop();
                if (!hint.fingerprint().isEmpty() && !hint.fingerprint().equals(fingerprint)) {
                    cropStatuses.put(term.code(), CropStatus.SOURCE_MISMATCH);
                } else if (region == null || region.page() > count) {
                    cropStatuses.put(term.code(), CropStatus.INVALID);
                } else if (pages.contains(region.page())) {
                    plannedCrops.computeIfAbsent(region.page(), unused -> new ArrayList<>())
                            .add(new CropTarget(term.code(), region));
                    cropStatuses.put(term.code(),
                            hint.fingerprint().isEmpty() ? CropStatus.UNVERIFIED : CropStatus.VERIFIED);
                } else {
                    cropStatuses.put(term.code(), CropStatus.UNAVAILABLE);
                }
            }
            int encoded = 0;
            long cropNanos = TimeUnit.SECONDS.toNanos(CROP_SECONDS);
            var assisted = new HashMap<String, List<Scored>>();
            var matches = new LinkedHashMap<String, List<Scored>>();
            var decoded = new IdentityHashMap<COSBase, byte[]>();
            var occurrenceIds = new IdentityHashMap<Occurrence, UUID>();
            var termWords = new HashMap<String, List<String>>();
            var rankedByWord = new HashMap<String, List<Term>>();
            for (Term term : terms) {
                var tokens = words(term.word());
                termWords.put(term.code(), tokens);
                if (!tokens.isEmpty() && (replace || term.imageKey().isEmpty())) {
                    rankedByWord.computeIfAbsent(tokens.getFirst(), ignored -> new ArrayList<>()).add(term);
                }
            }
            rankedByWord.values().forEach(values -> values.sort(Comparator.comparingInt(
                    (Term term) -> termWords.get(term.code()).size()).reversed()));
            int skipped = 0, textPages = 0;
            Unit currentUnit = null;
            int previousPage = 0, processed = 0;
            progress.accept(0, pages.size());
            for (int batch = 0; batch < pages.size(); batch += MAX_RANGE) {
                long deadline = deadlineAfter(300);
                for (int page : pages.subList(batch, Math.min(batch + MAX_RANGE, pages.size()))) {
                    checkTime(deadline);
                    if (page != previousPage + 1)
                        currentUnit = null;
                    previousPage = page;
                    PDPage source = document.getPage(page - 1);
                    var crop = source.getCropBox();
                    if (crop.getWidth() <= 0 || crop.getHeight() <= 0 ||
                            crop.getWidth() > 3000 || crop.getHeight() > 3000 ||
                            !Float.isFinite(crop.getWidth()) || !Float.isFinite(crop.getHeight())) {
                        skipped++;
                        progress.accept(++processed, pages.size());
                        continue;
                    }
                    try {
                        var graphics = new PageImages(source, page, deadline);
                        graphics.processPage(source);
                        var targets = plannedCrops.get(page);
                        if (targets != null && !graphics.largeRaster) {
                            long started = System.nanoTime();
                            encoded = cropPage(document, page, targets, deadline, started + cropNanos, encoded, images, cropped, postponed);
                            cropNanos -= System.nanoTime() - started;
                        }
                        var text = new PageText(deadline);
                        text.setStartPage(page);
                        text.setEndPage(page);
                        text.getText(document);
                        if (!text.lines.isEmpty())
                            textPages++;
                        if (targets != null) {
                            for (var target : targets) {
                                if (cropStatuses.get(target.term()) == CropStatus.UNVERIFIED
                                        && printed(termWords.get(target.term()), text.lines))
                                    cropStatuses.put(target.term(), CropStatus.PAGE_MATCH);
                            }
                        }
                        var heading = headingUnit(text.lines, units, crop.getHeight());
                        if (heading != null)
                            currentUnit = heading;
                        if (!graphics.images.isEmpty() && terms.stream().anyMatch(term -> term.hints().present())) {
                            var groups = visualGroups(graphics.images);
                            for (Term term : terms) {
                                checkTime(deadline);
                                Hints hints = term.hints();
                                if (cropped.containsKey(term.code()) || !hints.present() || !hints.valid()
                                        || !replace && !term.imageKey().isEmpty() ||
                                        !hints.fingerprint().isEmpty() && !hints.fingerprint().equals(fingerprint) ||
                                        Hints.number(hints.page()) > 0 && Hints.number(hints.page()) != page ||
                                        currentUnit != null && !term.units().isEmpty()
                                                && !term.units().contains(currentUnit))
                                    continue;
                                var suggestion = metadataCandidate(term, groups, text.lines);
                                if (suggestion != null) {
                                    var list = assisted.computeIfAbsent(term.code(), unused -> new ArrayList<>());
                                    list.add(suggestion);
                                    list.sort(Comparator.comparingDouble(Scored::score).reversed());
                                    if (list.size() > 3)
                                        list.removeLast();
                                }
                            }
                        }
                        for (var line : text.lines) {
                            checkTime(deadline);
                            for (int offset = 0; offset < line.size(); offset++) {
                                var possible = rankedByWord.get(line.get(offset).text());
                                if (possible == null)
                                    continue;
                                int longest = 0;
                                for (Term term : possible) {
                                    if (cropped.containsKey(term.code()))
                                        continue;
                                    var tokens = termWords.get(term.code());
                                    if (tokens.size() < longest || offset + tokens.size() > line.size())
                                        continue;
                                    Rect area = line.get(offset).area();
                                    boolean found = true;
                                    for (int n = 0; n < tokens.size(); n++) {
                                        Token token = line.get(offset + n);
                                        if (!token.text().equals(tokens.get(n))) {
                                            found = false;
                                            break;
                                        }
                                        area = area.union(token.area());
                                    }
                                    if (!found)
                                        continue;
                                    boolean scoped = currentUnit != null && term.units().contains(currentUnit);
                                    if (currentUnit != null && !scoped && !term.units().isEmpty())
                                        continue;
                                    longest = tokens.size();
                                    for (Occurrence image : graphics.images) {
                                        double score = score(area, image.area(), scoped);
                                        if (score <= 0)
                                            continue;
                                        var best = matches.computeIfAbsent(term.code(), ignored -> new ArrayList<>());
                                        best.removeIf(item -> item.occurrence() == image && item.score() < score);
                                        if (best.stream().anyMatch(item -> item.occurrence() == image))
                                            continue;
                                        best.add(new Scored(image, score, scoped));
                                        best.sort(Comparator.comparingDouble(Scored::score).reversed());
                                        if (best.size() > 4)
                                            best.removeLast();
                                    }
                                }
                                offset += Math.max(0, longest - 1);
                            }
                        }
                    } catch (IOException | IllegalArgumentException failure) {
                        LOG.debug("Skipping PDF page {}", page, failure);
                        skipped++;
                    }
                    progress.accept(++processed, pages.size());
                }
            }
            long deadline = deadlineAfter(300);
            long pixels = 0;
            var results = new ArrayList<Match>();
            var wordCounts = new HashMap<List<String>, Integer>();
            terms.forEach(term -> wordCounts.merge(words(term.word()), 1, Integer::sum));
            for (Term term : terms) {
                checkTime(deadline);
                if (!replace && !term.imageKey().isEmpty()) {
                    results.add(new Match(term, Status.ALREADY_HAS_IMAGE, List.of(), Source.AUTO, CropStatus.NONE));
                    continue;
                }
                var cropStatus = cropStatuses.getOrDefault(term.code(), CropStatus.NONE);
                var coordinate = cropped.get(term.code());
                if (coordinate != null) {
                    results.add(
                            new Match(term, Status.NEEDS_REVIEW, List.of(coordinate), Source.COORDINATE, cropStatus));
                    continue;
                }
                if (postponed.contains(term.code())) {
                    results.add(new Match(term, Status.NOT_FOUND, List.of(), Source.COORDINATE, cropStatus));
                    continue;
                }
                if (cropStatus == CropStatus.VERIFIED || cropStatus == CropStatus.PAGE_MATCH
                        || cropStatus == CropStatus.UNVERIFIED)
                    cropStatus = CropStatus.UNAVAILABLE;
                var suggestions = assisted.getOrDefault(term.code(), List.of());
                var fallback = matches.getOrDefault(term.code(), List.of());
                var ranked = new ArrayList<>(suggestions);
                fallback.stream()
                        .filter(item -> suggestions.stream().noneMatch(hint -> hint.occurrence() == item.occurrence()))
                        .forEach(ranked::add);
                Source origin = !suggestions.isEmpty() ? Source.EXCEL
                        : term.hints().present() ? Source.EXCEL_CONFLICT : Source.AUTO;
                var candidates = new ArrayList<Candidate>();
                boolean full = false;
                for (Scored item : ranked) {
                    if (origin == Source.EXCEL && !suggestions.contains(item)) {
                        if (!candidates.isEmpty())
                            break;
                        origin = Source.EXCEL_CONFLICT;
                    }
                    Occurrence occurrence = item.occurrence();
                    PDImage image = occurrence.image();
                    byte[] stored = decoded.get(image.getCOSObject());
                    if (stored == null) {
                        if (decoded.containsKey(image.getCOSObject()))
                            continue;
                        long size = (long) image.getWidth() * image.getHeight();
                        if (images.size() >= MAX_CANDIDATES || pixels + size > MAX_DECODE_PIXELS
                                || encoded >= MAX_ENCODED) {
                            full |= size <= MAX_IMAGE_PIXELS;
                            continue;
                        }
                        pixels += size;
                        try {
                            byte[] png = encode(image.getImage());
                            if (png != null && encoded + png.length <= MAX_ENCODED) {
                                stored = png;
                                encoded += png.length;
                            } else if (png != null) {
                                full = true;
                                continue;
                            }
                        } catch (IOException | RuntimeException failure) {
                            LOG.debug("Skipping an unreadable image on PDF page {}", occurrence.page(), failure);
                        }
                        decoded.put(image.getCOSObject(), stored);
                    }
                    if (stored != null) {
                        // References are stable per occurrence, even when the source bytes are shared.
                        UUID id = occurrenceIds.get(occurrence);
                        if (id == null) {
                            if (images.size() >= MAX_CANDIDATES) {
                                full = true;
                                continue;
                            }
                            id = UUID.randomUUID();
                            occurrenceIds.put(occurrence, id);
                            images.put(id, stored);
                        }
                        candidates.add(new Candidate(id, occurrence.page()));
                    }
                    if (candidates.size() == 3)
                        break;
                }
                if (candidates.isEmpty() && full)
                    postponed.add(term.code());
                var best = ranked.isEmpty() ? null : ranked.getFirst();
                boolean strong = best != null && best.score() >= 75 &&
                        (ranked.size() == 1 || best.score() - ranked.get(1).score() >= 17) &&
                        (best.scoped() || wordCounts.getOrDefault(words(term.word()), 0) <= 1);
                if (candidates.isEmpty() && origin == Source.EXCEL)
                    origin = Source.EXCEL_CONFLICT;
                var status = candidates.isEmpty() ? Status.NOT_FOUND
                        : origin == Source.AUTO && cropStatus == CropStatus.NONE && strong && candidates.size() == 1
                                ? Status.HIGH_CONFIDENCE
                                : Status.NEEDS_REVIEW;
                results.add(new Match(term, status, List.copyOf(candidates), origin, cropStatus));
            }
            return new Analysis(count, pages, textPages, skipped, List.copyOf(results), Map.copyOf(images),
                    renderCover ? renderCover(document) : null, !postponed.isEmpty());
        } catch (InvalidPasswordException failure) {
            throw bad("PDF_PASSWORD");
        } catch (RoomError failure) {
            throw failure;
        } catch (IOException failure) {
            LOG.warn("Could not read curriculum PDF", failure);
            throw bad("PDF_FORMAT");
        } catch (RuntimeException failure) {
            LOG.error("Curriculum PDF processing failed", failure);
            throw new RoomError(org.springframework.http.HttpStatus.INTERNAL_SERVER_ERROR, "PDF_RESOURCE");
        }
    }

    private static List<Integer> pagesToAnalyze(int count, Integer from, Integer to, List<Term> terms,
            boolean replace, String fingerprint) {
        if (from != null || to != null) {
            int first = from == null ? 1 : from;
            int last = to == null ? count : to;
            if (first < 1 || last < first || last > count || last - first + 1 > MAX_RANGE)
                throw bad("PDF_RANGE");
            return IntStream.rangeClosed(first, last).boxed().toList();
        }
        var pages = new TreeSet<Integer>();
        for (var term : terms) {
            if (!replace && !term.imageKey().isEmpty())
                continue;
            var hint = term.hints();
            int page = Hints.number(hint.page());
            // An old page number is unreliable on a different edition. Search by text and
            // position instead.
            if (!hint.fingerprint().isEmpty() && !hint.fingerprint().equals(fingerprint))
                return IntStream.rangeClosed(1, count).boxed().toList();
            // One word without a usable page is enough to look through the whole file.
            if (page < 1 || page > count)
                return IntStream.rangeClosed(1, count).boxed().toList();
            pages.add(page);
        }
        return List.copyOf(pages);
    }

    private static int cropPage(PDDocument document, int page, List<CropTarget> targets, long deadline, long cropUntil, int encoded,
            Map<UUID, byte[]> images, Map<String, Candidate> cropped, Set<String> postponed) {
        for (var target : targets) {
            checkTime(deadline);
            if (images.size() >= MAX_CANDIDATES || encoded >= MAX_ENCODED
                    || System.nanoTime() - cropUntil > 0 && !images.isEmpty()) {
                postponed.add(target.term());
                continue;
            }
            byte[] png;
            try {
                png = renderCrop(document, page, target.region(), deadline);
            } catch (RoomError invalid) {
                if (!"PDF_CROP".equals(invalid.code))
                    throw invalid;
                continue;
            } catch (IOException | IllegalArgumentException failure) {
                LOG.debug("Could not render a crop on curriculum PDF page {}", page, failure);
                continue;
            }
            if (png == null)
                continue;
            if (encoded + png.length > MAX_ENCODED) {
                postponed.add(target.term());
                continue;
            }
            UUID id = UUID.randomUUID();
            images.put(id, png);
            cropped.put(target.term(), new Candidate(id, page, target.region()));
            encoded += png.length;
        }
        return encoded;
    }

    static byte[] render(Path file, int page, Crop crop) {
        long deadline = deadlineAfter(120);
        try (PDDocument document = Loader.loadPDF(file.toFile(), IOUtils.createTempFileOnlyStreamCache())) {
            var source = document.getPage(page - 1);
            var preflight = new PageImages(source, page, deadline);
            preflight.processPage(source);
            if (preflight.largeRaster)
                throw bad("PDF_PAGE_RENDER");
            if (crop != null)
                return renderCrop(document, page, crop, deadline);
            var image = renderPage(document, page);
            try {
                checkTime(deadline);
                try (var out = new ByteArrayOutputStream()) {
                    if (!ImageIO.write(image, "PNG", out))
                        throw bad("PDF_PAGE_RENDER");
                    return out.toByteArray();
                }
            } finally {
                image.flush();
            }
        } catch (RoomError failure) {
            throw failure;
        } catch (IOException | RuntimeException failure) {
            LOG.warn("Could not render curriculum PDF page {}", page, failure);
            throw bad("PDF_PAGE_RENDER");
        }
    }

    private static byte[] renderCover(PDDocument document) {
        long deadline = deadlineAfter(120);
        try {
            var page = document.getPage(0);
            var preflight = new PageImages(page, 1, deadline);
            preflight.processPage(page);
            if (preflight.largeRaster)
                return null;
            var image = renderPage(document, 1, 1000);
            try {
                checkTime(deadline);
                try (var out = new ByteArrayOutputStream()) {
                    return ImageIO.write(image, "PNG", out) ? out.toByteArray() : null;
                }
            } finally {
                image.flush();
            }
        } catch (IOException | RuntimeException failure) {
            LOG.warn("Could not render curriculum PDF cover", failure);
            return null;
        }
    }

    private static BufferedImage renderPage(PDDocument document, int page) throws IOException {
        return renderPage(document, page, 1850);
    }

    private static BufferedImage renderPage(PDDocument document, int page, float maxSide) throws IOException {
        var box = document.getPage(page - 1).getCropBox();
        float side = Math.max(box.getWidth(), box.getHeight());
        if (box.getWidth() <= 0 || box.getHeight() <= 0 || !Float.isFinite(side) || side > 3000)
            throw bad("PDF_PAGE_RENDER");
        var renderer = new PDFRenderer(document);
        renderer.setAnnotationsFilter(annotation -> false);
        renderer.setSubsamplingAllowed(true);
        return renderer.renderImage(page - 1, Math.min(1.8f, maxSide / side));
    }

    // Render the selected region from the PDF itself, not from its low-resolution preview.
    // A temporary crop box preserves page content (including vector art, clipping and overlays),
    // while PDFRenderer allocates only the region-sized output image. The document is private
    // to this analysis/render call; restore the exact original dictionary entry even on failure.
    private static byte[] renderCrop(PDDocument document, int page, Crop crop, long deadline) throws IOException {
        if (!crop.valid() || crop.page() != page)
            throw bad("PDF_CROP");
        var source = document.getPage(page - 1);
        var box = source.getCropBox();
        float width = box.getWidth(), height = box.getHeight();
        if (!Float.isFinite(width) || !Float.isFinite(height) || width <= 0 || height <= 0 ||
                Math.max(width, height) > 3000)
            throw bad("PDF_PAGE_RENDER");
        var plan = PdfCropResolution.plan(width, height, source.getRotation(), crop.x(), crop.y(),
                crop.width(), crop.height());
        if (plan == null)
            throw bad("PDF_CROP");
        var region = new PDRectangle((float) (box.getLowerLeftX() + plan.x()),
                (float) (box.getLowerLeftY() + plan.y()), (float) plan.width(), (float) plan.height());
        var dictionary = source.getCOSObject();
        var original = dictionary.getItem(COSName.CROP_BOX);
        checkTime(deadline);
        try {
            source.setCropBox(region);
            var renderer = new PDFRenderer(document);
            renderer.setAnnotationsFilter(annotation -> false);
            // Keep embedded raster detail at the selected render resolution.
            renderer.setSubsamplingAllowed(false);
            var image = renderer.renderImage(page - 1, plan.scale());
            try {
                checkTime(deadline);
                byte[] png = encode(image);
                checkTime(deadline);
                return png;
            } finally {
                image.flush();
            }
        } finally {
            if (original == null)
                dictionary.removeItem(COSName.CROP_BOX);
            else
                dictionary.setItem(COSName.CROP_BOX, original);
        }
    }

    static byte[] cropImage(BufferedImage image, Crop crop) throws IOException {
        if (!crop.valid())
            throw bad("PDF_CROP");
        int left = (int) Math.floor(crop.x() * image.getWidth());
        int top = (int) Math.floor(crop.y() * image.getHeight());
        int right = Math.min(image.getWidth(), (int) Math.ceil((crop.x() + crop.width()) * image.getWidth()));
        int bottom = Math.min(image.getHeight(), (int) Math.ceil((crop.y() + crop.height()) * image.getHeight()));
        if (right - left < 16 || bottom - top < 16)
            throw bad("PDF_CROP");
        return encode(image.getSubimage(left, top, right - left, bottom - top));
    }

    private static String fingerprint(byte[] bytes) {
        try {
            return java.util.HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (java.security.NoSuchAlgorithmException failure) {
            throw new IllegalStateException(failure);
        }
    }

    private static boolean printed(List<String> word, List<List<Token>> lines) {
        return !word.isEmpty() && lines.stream().anyMatch(line ->
                java.util.Collections.indexOfSubList(line.stream().map(Token::text).toList(), word) >= 0);
    }

    private static List<List<Occurrence>> visualGroups(List<Occurrence> images) {
        var groups = new ArrayList<List<Occurrence>>();
        var ordered = images.stream().filter(image -> image.area().w() >= 18 && image.area().h() >= 18)
                .sorted(Comparator.comparingDouble(image -> image.area().cy())).toList();
        for (Occurrence image : ordered) {
            if (groups.isEmpty() || !sameRow(groups.getLast().getFirst().area(), image.area())) {
                groups.add(new ArrayList<>());
            }
            groups.getLast().add(image);
        }
        groups.forEach(group -> group.sort(Comparator.comparingDouble(image -> image.area().x())));
        return groups;
    }

    private static boolean sameRow(Rect first, Rect second) {
        return Math.abs(first.cy() - second.cy()) <= Math.min(first.h(), second.h()) * .45;
    }

    private static Scored metadataCandidate(Term term, List<List<Occurrence>> groups, List<List<Token>> lines) {
        Hints hints = term.hints();
        int group = Hints.number(hints.group()), order = Hints.number(hints.order());
        if (group > groups.size())
            return null;
        var all = groups.stream().flatMap(List::stream).toList();
        var pool = group > 0 ? groups.get(group - 1) : all;
        if (order > pool.size())
            return null;
        List<String> keyword = words(hints.label().isEmpty() ? term.word() : hints.label());
        var labels = new ArrayList<Rect>();
        if (!keyword.isEmpty()) {
            for (var line : lines)
                for (int offset = 0; offset + keyword.size() <= line.size(); offset++) {
                    Rect box = line.get(offset).area();
                    boolean match = true;
                    for (int i = 0; i < keyword.size(); i++) {
                        var token = line.get(offset + i);
                        if (!token.text().equals(keyword.get(i))) {
                            match = false;
                            break;
                        }
                        box = box.union(token.area());
                    }
                    if (match)
                        labels.add(box);
                }
        }
        if (labels.isEmpty() && (!hints.label().isEmpty() || order == 0))
            return null;
        if (order > 0) {
            var chosen = pool.get(order - 1);
            double score = proximity(chosen, labels);
            double best = all.stream().mapToDouble(image -> proximity(image, labels)).max().orElse(0);
            if ((!labels.isEmpty() && score <= 0) || best - score > 17)
                return null;
            return new Scored(chosen, score + 10, group > 0);
        }
        var ranked = pool.stream().map(image -> new Scored(image, proximity(image, labels), group > 0))
                .filter(candidate -> candidate.score() > 0).sorted(Comparator.comparingDouble(Scored::score).reversed())
                .toList();
        if (ranked.isEmpty() || ranked.size() > 1 && ranked.getFirst().score() - ranked.get(1).score() < 12)
            return null;
        return ranked.getFirst();
    }

    private static double proximity(Occurrence image, List<Rect> labels) {
        return labels.stream().mapToDouble(label -> score(label, image.area(), false)).max().orElse(0);
    }

    private static Unit headingUnit(List<List<Token>> lines, List<Unit> units, double height) {
        for (var line : lines) {
            if (line.isEmpty() || line.getFirst().area().y() > Math.min(150, height * .30))
                continue;
            var tokens = line.stream().map(Token::text).toList();
            if (tokens.size() < 2 || !tokens.getFirst().equals("unit"))
                continue;
            String number = tokens.get(1);
            var matching = units.stream().filter(unit -> unit.number().equals(number)).toList();
            if (matching.size() == 1)
                return matching.getFirst();
            if (tokens.size() > 2) {
                var title = tokens.subList(2, tokens.size());
                var withTitle = units.stream().filter(unit -> words(unit.title()).equals(title)).toList();
                if (withTitle.size() == 1)
                    return withTitle.getFirst();
            }
        }
        return null;
    }

    private static double score(Rect text, Rect image, boolean scoped) {
        double dx = Math.max(0, Math.max(image.x - text.right(), text.x - image.right()));
        double dy = Math.max(0, Math.max(image.y - text.bottom(), text.y - image.bottom()));
        double alignX = Math.abs(image.cx() - text.cx()) / Math.max(24, Math.max(image.w, text.w));
        double alignY = Math.abs(image.cy() - text.cy()) / Math.max(18, image.h);
        if (dx > 60 || dy > 58 || (alignX > .55 && alignY > .47))
            return 0;
        if (image.intersection(text).w() * image.intersection(text).h() > text.w * text.h * .45)
            return 0;
        return 100 - 1.25 * (dx + dy) - 20 * Math.min(alignX, alignY)
                + (scoped ? 14 : 0) - (image.w < 20 || image.h < 20 ? 35 : 0);
    }

    private static byte[] encode(BufferedImage source) throws IOException {
        if (source == null)
            return null;
        double scale = Math.min(1, 900d / Math.max(source.getWidth(), source.getHeight()));
        var image = new BufferedImage(Math.max(1, (int) Math.round(source.getWidth() * scale)),
                Math.max(1, (int) Math.round(source.getHeight() * scale)), BufferedImage.TYPE_INT_ARGB);
        Graphics2D graphics = image.createGraphics();
        try {
            graphics.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
            graphics.drawImage(source, 0, 0, image.getWidth(), image.getHeight(), null);
        } finally {
            graphics.dispose();
        }
        try (var output = new ByteArrayOutputStream()) {
            return ImageIO.write(image, "PNG", output) ? output.toByteArray() : null;
        } finally {
            image.flush();
        }
    }

    private static long deadlineAfter(int seconds) {
        return System.nanoTime() + TimeUnit.SECONDS.toNanos(seconds);
    }

    private static void checkTime(long deadline) {
        if (System.nanoTime() - deadline > 0)
            throw new RoomError(org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE, "PDF_TIMEOUT");
    }

    private static RoomError bad(String code) {
        return new RoomError(BAD_REQUEST, code);
    }

    private static final class PageLimit extends IOException {
    }

    private static final class PageText extends PDFTextStripper {
        private final List<List<Token>> lines = new ArrayList<>();
        private final List<Token> line = new ArrayList<>();
        private final long deadline;
        private int operators, characters;

        PageText(long deadline) {
            this.deadline = deadline;
            setSortByPosition(true);
        }

        @Override
        protected void processOperator(Operator operator, List<COSBase> operands) throws IOException {
            if (++operators > 40_000)
                throw new PageLimit();
            if (operators % 128 == 0)
                checkTime(deadline);
            super.processOperator(operator, operands);
        }

        @Override
        protected void processTextPosition(TextPosition text) {
            if (++characters <= 12_000)
                super.processTextPosition(text);
        }

        @Override
        protected void writeString(String text, List<TextPosition> positions) {
            if (positions.isEmpty() || positions.getFirst().getDir() != 0)
                return;
            Rect area = null;
            for (var position : positions) {
                var next = new Rect(position.getXDirAdj(), position.getYDirAdj() - position.getHeightDir(),
                        Math.max(1, position.getWidthDirAdj()), Math.max(1, position.getHeightDir()));
                area = area == null ? next : area.union(next);
            }
            for (String token : words(text))
                line.add(new Token(token, area));
        }

        @Override
        protected void writeLineSeparator() {
            flushLine();
        }

        @Override
        protected void endPage(PDPage page) throws IOException {
            flushLine();
            super.endPage(page);
        }

        private void flushLine() {
            if (!line.isEmpty()) {
                lines.add(List.copyOf(line));
                line.clear();
            }
        }
    }

    private static final class PageImages extends PDFGraphicsStreamEngine {
        private final List<Occurrence> images = new ArrayList<>();
        private final int page;
        private final long deadline;
        private Point2D current = new Point2D.Float();
        private int operators;
        private boolean largeRaster;
        private long rasterPixels;

        PageImages(PDPage source, int page, long deadline) {
            super(source);
            this.page = page;
            this.deadline = deadline;
        }

        @Override
        protected void processOperator(Operator operator, List<COSBase> operands) throws IOException {
            if (++operators > 40_000)
                throw new PageLimit();
            if (operators % 128 == 0)
                checkTime(deadline);
            super.processOperator(operator, operands);
        }

        @Override
        public void drawImage(PDImage image) {
            long pixels = (long) image.getWidth() * image.getHeight();
            rasterPixels = Math.min(32_000_001, rasterPixels + Math.min(32_000_001, Math.max(0, pixels)));
            if (pixels > 16_000_000 || rasterPixels > 32_000_000)
                largeRaster = true;
            if (images.size() >= 120 || image.isStencil() || image.getWidth() < 10 || image.getHeight() < 10 ||
                    (long) image.getWidth() * image.getHeight() > MAX_IMAGE_PIXELS)
                return;
            var crop = getPage().getCropBox();
            var matrix = getGraphicsState().getCurrentTransformationMatrix();
            Rect box = null;
            for (int x = 0; x <= 1; x++)
                for (int y = 0; y <= 1; y++) {
                    var point = matrix.transformPoint(x, y);
                    var corner = new Rect(point.x - crop.getLowerLeftX(), crop.getUpperRightY() - point.y, 0, 0);
                    box = box == null ? corner : box.union(corner);
                }
            if (box == null || !Double.isFinite(box.x + box.y + box.w + box.h) || box.w < 9 || box.h < 9 ||
                    box.w > crop.getWidth() * .86 || box.h > crop.getHeight() * .86 ||
                    box.w * box.h > crop.getWidth() * crop.getHeight() * .46)
                return;
            Rect visible = box.intersection(new Rect(0, 0, crop.getWidth(), crop.getHeight()));
            if (visible.w * visible.h < box.w * box.h * .90)
                return;
            images.add(new Occurrence(page, visible, image));
        }

        @Override
        public void appendRectangle(Point2D a, Point2D b, Point2D c, Point2D d) {
            current = a;
        }

        @Override
        public void moveTo(float x, float y) {
            current = new Point2D.Float(x, y);
        }

        @Override
        public void lineTo(float x, float y) {
            moveTo(x, y);
        }

        @Override
        public void curveTo(float a, float b, float c, float d, float x, float y) {
            moveTo(x, y);
        }

        @Override
        public Point2D getCurrentPoint() {
            return current;
        }

        @Override
        public void closePath() {
        }

        @Override
        public void clip(int rule) {
        }

        @Override
        public void endPath() {
        }

        @Override
        public void strokePath() {
        }

        @Override
        public void fillPath(int rule) {
        }

        @Override
        public void fillAndStrokePath(int rule) {
        }

        @Override
        public void shadingFill(org.apache.pdfbox.cos.COSName name) {
        }
    }
}
