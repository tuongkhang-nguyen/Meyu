package com.littleenglishquest;

import static org.springframework.http.HttpStatus.*;

import jakarta.annotation.PreDestroy;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HexFormat;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Semaphore;
import java.util.concurrent.atomic.AtomicReference;
import javax.imageio.ImageIO;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

@Service
class CurriculumPdfImports implements AutoCloseable {
    private static final Logger LOG = LoggerFactory.getLogger(CurriculumPdfImports.class);
    private static final Duration LIFETIME = Duration.ofMinutes(30);
    // A reviewed import can retain about 70 MB of pictures, so few stay open. Saved imports keep just the cover.
    private static final int MAX_REVIEWS = 2;
    private static final int MAX_SESSIONS = 4;
    private static final int MAX_TERMS = 800;
    private static final long MAX_SESSION_IMAGE_BYTES = 32L * 1024 * 1024;
    private static final long MAX_BACKGROUND_PIXELS = 32_000_000;
    private static final long MAX_BACKGROUND_BYTES = 12 * 1024 * 1024;
    private static final long BACKGROUND_SECONDS = 25;
    static final int MAX_ENHANCED_IMAGE = 4 * 1024 * 1024;
    private static final long MAX_ENHANCED_BYTES = 16 * 1024 * 1024;
    private static final int MAX_ENHANCED_SIDE = 1000;
    private final CurriculumStore curricula;
    private final Clock clock;
    private final Semaphore analyzer = new Semaphore(1);
    private final Map<UUID, Session> sessions = new ConcurrentHashMap<>();
    private volatile AnalysisJob activeJob;

    record Preview(UUID id, long revision, int pages, int first, int last, int textPages, int skippedPages,
                   Instant expiresAt, List<Integer> analyzedPages, List<CurriculumPdf.Match> matches, List<Background> backgrounds,
                   boolean coverAvailable, boolean hasCover, boolean limited) {
        Preview withBackgrounds(List<Background> current) {
            return new Preview(id, revision, pages, first, last, textPages, skippedPages, expiresAt, analyzedPages, matches, current, coverAvailable, hasCover, limited);
        }
    }
    record Scope(String unit, Integer first, Integer last, boolean replace, Boolean removeBackground,
                 List<String> vocabulary, Long recoveryRevision) {
        Scope(String unit, Integer first, Integer last, boolean replace, Boolean removeBackground) {
            this(unit, first, last, replace, removeBackground, null, null);
        }
        boolean recovery() { return vocabulary != null || recoveryRevision != null; }
        Scope(String unit, Integer first, Integer last, boolean replace) { this(unit, first, last, replace, true); }
        boolean autoRemove() { return !Boolean.FALSE.equals(removeBackground); }
    }
    record Progress(int pagesRead, int totalPages) {}
    private record AnalysisJob(String owner, String code, UUID id, AtomicReference<Progress> progress) {}
    record Pick(String vocabulary, UUID candidate, UUID version, Boolean enhanced) {
        Pick(String vocabulary, UUID candidate, UUID version) { this(vocabulary, candidate, version, null); }
        Pick(String vocabulary, UUID candidate) { this(vocabulary, candidate, null); }
        boolean useEnhanced() { return Boolean.TRUE.equals(enhanced); }
        Pick source() { return new Pick(vocabulary, candidate, version); }
    }
    /** {@code more} keeps the review open so a long book can be saved in several short requests. */
    record Confirm(long revision, boolean replace, List<Pick> picks, boolean useCover, Boolean more) {
        Confirm(long revision, boolean replace, List<Pick> picks, boolean useCover) { this(revision, replace, picks, useCover, null); }
        Confirm(long revision, boolean replace, List<Pick> picks) { this(revision, replace, picks, false); }
    }
    record ReviewCheck(long revision, boolean includeUnverified, List<Pick> picks) {}
    record CropPick(String vocabulary, CurriculumPdf.Crop region) {}
    record CandidateRef(String vocabulary, UUID candidate) {}
    // PENDING pictures did not fit this pass and are prepared once earlier ones have been saved.
    enum BackgroundStatus { PROCESSED, BORDER_REMOVED, ILLUSTRATION, PARTIAL, TRANSPARENT, REVIEW, PENDING }
    record Background(CandidateRef ref, BackgroundStatus status, UUID version, ObjectImage.PaperStrength strength) {}
    record BackgroundRequest(List<CandidateRef> candidates, ObjectImage.PaperStrength strength) {}
    record Cropped(UUID id, int page, CurriculumPdf.Crop region, Background background) {}
    private record Prepared(Background view, byte[] bytes) {
        int size() { return bytes == null ? 0 : bytes.length; }
    }
    private record Manual(String vocabulary, byte[] bytes, CurriculumPdf.Crop region) {}
    private record Upload(Path file, String fingerprint, String generation) {}
    private record Terms(List<CurriculumPdf.Term> vocabulary, List<CurriculumPdf.Unit> units, boolean partial) {}
    private record Session(String owner, String code, Upload pdf, Instant expiresAt, Scope scope,
                           Preview preview, Map<UUID, byte[]> images, Map<UUID, Manual> manual, Map<CandidateRef, Prepared> backgrounds, byte[] cover, Map<Pick, byte[]> enhanced) {
        Session(String owner, String code, Upload pdf, Instant expiresAt, Scope scope, Preview preview, Map<UUID, byte[]> images,
                Map<UUID, Manual> manual, Map<CandidateRef, Prepared> backgrounds, byte[] cover) {
            this(owner, code, pdf, expiresAt, scope, preview, images, manual, backgrounds, cover, new ConcurrentHashMap<>());
        }
    }

    private final DataMaintenance maintenance;

    CurriculumPdfImports(CurriculumStore curricula, Clock clock, DataMaintenance maintenance) {
        this.curricula = curricula;
        this.clock = clock;
        this.maintenance = maintenance;
    }

    Preview analyze(String owner, String code, String unit, Integer first, Integer last, boolean replace, InputStream input) {
        return analyze(owner, code, new Scope(unit, first, last, replace), input, null);
    }

    Preview analyze(String owner, String code, Scope scope, InputStream input, UUID request) {
        acquireAnalyzer();
        track(owner, code, request);
        Path temporary = null;
        try {
            expireSessions(clock.instant());
            requireRoom(owner);
            var book = curricula.get(code);
            var terms = terms(book, scope);
            temporary = Files.createTempFile("quest-curriculum-", ".pdf");
            var pdf = new Upload(temporary, copyPdf(input, temporary), maintenance.generation());
            UUID id = UUID.randomUUID();
            // Starting over replaces the review this teacher left open, once the new file has arrived.
            sessions.forEach((old, review) -> {
                if (review.owner().equals(owner) && review.preview() != null) {
                    synchronized (review.pdf()) { remove(old, review); }
                }
            });
            requireRoom(owner);
            var session = HeavyWork.run("PDF_BUSY", () -> inspect(owner, code, id, pdf, scope, book, terms, null));
            sessions.put(id, session);
            temporary = null;
            return session.preview();
        } catch (IOException | NoSuchAlgorithmException failure) {
            LOG.error("Could not receive curriculum PDF", failure);
            throw new RoomError(INTERNAL_SERVER_ERROR, "PDF_RESOURCE");
        } finally {
            if (temporary != null) deletePdf(temporary);
            activeJob = null;
            analyzer.release();
        }
    }

    Preview reanalyze(String owner, String code, UUID id, Scope scope) {
        return reanalyze(owner, code, id, scope, null);
    }

    Preview reanalyze(String owner, String code, UUID id, Scope scope, UUID request) {
        acquireAnalyzer();
        track(owner, code, request);
        try {
            var upload = require(owner, code, id).pdf();
            synchronized (upload) {
                var session = require(owner, code, id);
                var book = curricula.get(code);
                boolean currentRevision = session.preview() != null && book.revision() == session.preview().revision();
                if (currentRevision && scope.equals(session.scope())) {
                    return session.preview().withBackgrounds(session.backgrounds().values().stream().map(Prepared::view).toList());
                }
                var terms = terms(book, scope);
                var next = HeavyWork.run("PDF_BUSY", () -> inspect(owner, code, id, upload, scope, book, terms, session));
                if (currentRevision && !scope.recovery() && !session.scope().recovery()) next = combine(session, next);
                sessions.put(id, next);
                return next.preview();
            }
        } finally {
            activeJob = null;
            analyzer.release();
        }
    }

    private Session combine(Session previous, Session next) {
        var rows = new LinkedHashMap<String, CurriculumPdf.Match>();
        previous.preview().matches().forEach(match -> rows.put(match.term().code(), match));
        for (var match : next.preview().matches()) {
            rows.merge(match.term().code(), match, (old, latest) -> {
                if (old.candidates().isEmpty()) return latest.status() == CurriculumPdf.Status.ALREADY_HAS_IMAGE ? old : latest;
                if (old.source() != latest.source() || old.cropStatus() != latest.cropStatus()) return old;
                var alternatives = new ArrayList<>(old.candidates());
                for (var suggestion : latest.candidates()) {
                    if (alternatives.size() >= 6) break;
                    if (old.candidates().stream().noneMatch(item -> item.page() == suggestion.page() &&
                        java.util.Objects.equals(item.region(), suggestion.region()))) alternatives.add(suggestion);
                }
                return new CurriculumPdf.Match(old.term(), old.status(), List.copyOf(alternatives), old.source(), old.cropStatus());
            });
        }
        var images = new LinkedHashMap<>(previous.images());
        var backgrounds = new ConcurrentHashMap<>(previous.backgrounds());
        long variantBytes = backgrounds.values().stream().mapToLong(Prepared::size).sum();
        for (var match : rows.values()) {
            for (var candidate : match.candidates()) {
                byte[] newImage = next.images().get(candidate.id());
                if (newImage != null) images.putIfAbsent(candidate.id(), newImage);
                var ref = new CandidateRef(match.term().code(), candidate.id());
                var prepared = next.backgrounds().get(ref);
                if (prepared != null && !backgrounds.containsKey(ref) && variantBytes + prepared.size() <= MAX_BACKGROUND_BYTES) {
                    backgrounds.put(ref, prepared);
                    variantBytes += prepared.size();
                }
            }
        }
        if (rows.size() > MAX_TERMS || images.size() > CurriculumPdf.MAX_CANDIDATES ||
            images.values().stream().mapToLong(bytes -> bytes.length).sum() > MAX_SESSION_IMAGE_BYTES) throw bad("PDF_LIMIT");
        var pages = new java.util.TreeSet<>(previous.preview().analyzedPages());
        pages.addAll(next.preview().analyzedPages());
        var current = next.preview();
        var preview = new Preview(current.id(), current.revision(), current.pages(), pages.isEmpty() ? 1 : pages.getFirst(),
            pages.isEmpty() ? 1 : pages.getLast(), Math.max(previous.preview().textPages(), current.textPages()),
            Math.max(previous.preview().skippedPages(), current.skippedPages()), current.expiresAt(), List.copyOf(pages),
            List.copyOf(rows.values()), backgrounds.values().stream().map(Prepared::view).toList(),
            current.coverAvailable(), current.hasCover(), current.limited());
        return new Session(next.owner(), next.code(), next.pdf(), next.expiresAt(), next.scope(), preview, Map.copyOf(images),
            previous.manual(), backgrounds, next.cover());
    }

    private void track(String owner, String code, UUID request) {
        if (request != null) activeJob = new AnalysisJob(owner, code, request, new AtomicReference<>(new Progress(0, 0)));
    }

    Progress progress(String owner, String code, UUID request) {
        var job = activeJob;
        if (job == null || !job.id().equals(request) || !job.owner().equals(owner) || !job.code().equals(code))
            throw new RoomError(NOT_FOUND, "PDF_SESSION");
        return job.progress().get();
    }

    private Session inspect(String owner, String code, UUID id, Upload pdf, Scope scope, Curriculum.Book book, Terms terms, Session previous) {
        var job = activeJob;
        var result = CurriculumPdf.analyze(pdf.file(), pdf.fingerprint(), scope.first(), scope.last(),
            terms.vocabulary(), terms.units(), scope.replace(), (pagesRead, totalPages) -> {
                if (job != null) job.progress().set(new Progress(pagesRead, totalPages));
            }, previous == null);
        byte[] cover = previous == null ? result.cover() : previous.cover();
        var prepared = new ConcurrentHashMap<CandidateRef, Prepared>();
        List<Background> backgrounds = List.of();
        if (scope.autoRemove()) {
            var proposed = new LinkedHashMap<CandidateRef, byte[]>();
            for (var match : result.matches()) {
                if (match.candidates().isEmpty()) continue;
                var idOfImage = match.candidates().getFirst().id();
                proposed.put(new CandidateRef(match.term().code(), idOfImage), result.images().get(idOfImage));
            }
            backgrounds = prepareBackgrounds(prepared, proposed, ObjectImage.PaperStrength.AUTO);
        }
        var pages = result.analyzedPages();
        var expiresAt = clock.instant().plus(LIFETIME);
        var preview = new Preview(id, book.revision(), result.pages(), pages.isEmpty() ? 1 : pages.getFirst(),
            pages.isEmpty() ? 1 : pages.getLast(), result.readableTextPages(), result.skippedPages(),
            expiresAt, pages, result.matches(), backgrounds, cover != null, !book.info().get("image_key").isBlank(), result.limited() || terms.partial());
        return new Session(owner, code, pdf, expiresAt, scope, preview, result.images(), new ConcurrentHashMap<>(), prepared, cover);
    }

    private Terms terms(Curriculum.Book book, Scope scope) {
        String unit = scope.unit();
        var targets = scope.vocabulary();
        if (scope.recovery()) {
            if (targets == null || targets.isEmpty() || targets.size() > 20 || !scope.replace() ||
                scope.recoveryRevision() == null || targets.stream().anyMatch(value -> value == null || value.isBlank()) ||
                new java.util.HashSet<>(targets).size() != targets.size()) throw bad("PDF_SCOPE");
            if (book.revision() != scope.recoveryRevision()) throw new RoomError(CONFLICT, "CURRICULUM_CHANGED");
        }
        var targetSet = targets == null ? null : new java.util.HashSet<>(targets);
        var units = book.rows("Units").stream()
            .map(row -> new CurriculumPdf.Unit(row.get("unit_code"), row.get("unit_number"), row.get("title"))).toList();
        if (unit != null && units.stream().noneMatch(item -> item.code().equals(unit))) throw bad("PDF_SCOPE");
        var unitsByCode = new LinkedHashMap<String, CurriculumPdf.Unit>();
        units.forEach(item -> unitsByCode.put(item.code(), item));
        var lessons = new LinkedHashMap<String, CurriculumPdf.Unit>();
        for (var lesson : book.rows("Lessons")) lessons.put(lesson.get("lesson_code"), unitsByCode.get(lesson.get("unit_code")));
        var terms = book.rows("Vocabulary").stream().map(row -> new CurriculumPdf.Term(
            row.get("vocabulary_code"), row.get("word"), row.get("meaning"), row.get("image_key"),
            row.lessons().stream().map(lessons::get).filter(java.util.Objects::nonNull).distinct().toList(),
            new CurriculumPdf.Hints(row.get("pdf_page"), row.get("image_group"), row.get("image_order"),
                row.get("image_label"), row.get(Curriculum.PDF_HASH), Curriculum.CROP_FIELDS.stream().map(row::get).toList())))
            .filter(term -> unit == null || term.units().stream().anyMatch(item -> item.code().equals(unit))).toList();
        if (targetSet != null) {
            terms = terms.stream().filter(term -> targetSet.contains(term.code())).toList();
            if (terms.size() != targetSet.size()) throw bad("PDF_SCOPE");
        }
        boolean partial = false;
        if (terms.size() > MAX_TERMS && !scope.replace()) {
            var missing = terms.stream().filter(term -> term.imageKey().isEmpty()).toList();
            partial = missing.size() > MAX_TERMS;
            terms = partial ? missing.subList(0, MAX_TERMS) : missing;
        }
        if (terms.size() > MAX_TERMS) throw bad("PDF_SCOPE");
        return new Terms(terms, units, partial);
    }

    private static String copyPdf(InputStream input, Path target) throws IOException, NoSuchAlgorithmException {
        var digest = MessageDigest.getInstance("SHA-256");
        var buffer = new byte[64 * 1024];
        int total = 0;
        try (var out = Files.newOutputStream(target)) {
            int length;
            while ((length = input.readNBytes(buffer, 0, buffer.length)) > 0) {
                total += length;
                if (total > CurriculumPdf.MAX_UPLOAD) throw new RoomError(PAYLOAD_TOO_LARGE, "PDF_SIZE");
                if (total == length && (length < 8 || !new String(buffer, 0, 5, StandardCharsets.US_ASCII).equals("%PDF-")))
                    throw bad("PDF_FORMAT");
                digest.update(buffer, 0, length);
                out.write(buffer, 0, length);
            }
        }
        if (total == 0) throw bad("PDF_FORMAT");
        return HexFormat.of().formatHex(digest.digest());
    }

    byte[] image(String owner, String code, UUID id, UUID candidate) {
        var upload = requirePreview(owner, code, id).pdf();
        synchronized (upload) {
            var session = requirePreview(owner, code, id);
            var manual = session.manual().get(candidate);
            byte[] bytes = manual == null ? session.images().get(candidate) : manual.bytes();
            if (bytes == null) throw new RoomError(NOT_FOUND, "PDF_CANDIDATE");
            return bytes;
        }
    }

    byte[] backgroundImage(String owner, String code, UUID id, UUID version) {
        var upload = requirePreview(owner, code, id).pdf();
        synchronized (upload) {
            var session = requirePreview(owner, code, id);
            return session.backgrounds().values().stream().filter(item -> version.equals(item.view().version())).findFirst()
                .map(Prepared::bytes).orElseThrow(() -> new RoomError(NOT_FOUND, "PDF_CANDIDATE"));
        }
    }

    List<Background> backgrounds(String owner, String code, UUID id, BackgroundRequest request) {
        if (request.candidates() == null || request.candidates().isEmpty() || request.candidates().size() > MAX_TERMS || request.strength() == null)
            throw bad("PDF_CANDIDATE");
        acquireAnalyzer();
        try {
            var upload = require(owner, code, id).pdf();
            synchronized (upload) {
                var session = requirePreview(owner, code, id);
                var available = new LinkedHashMap<CandidateRef, byte[]>();
                for (var match : session.preview().matches()) {
                    for (var candidate : match.candidates()) {
                        available.put(new CandidateRef(match.term().code(), candidate.id()), session.images().get(candidate.id()));
                    }
                }
                session.manual().forEach((key, value) -> available.put(new CandidateRef(value.vocabulary(), key), value.bytes()));
                var requested = new LinkedHashMap<CandidateRef, byte[]>();
                for (var candidate : request.candidates()) {
                    var bytes = available.get(candidate);
                    if (bytes == null) throw bad("PDF_CANDIDATE");
                    requested.put(candidate, bytes);
                }
                return HeavyWork.run("PDF_BUSY", () -> prepareBackgrounds(session.backgrounds(), requested, request.strength()));
            }
        } finally { analyzer.release(); }
    }

    private static List<Background> prepareBackgrounds(Map<CandidateRef, Prepared> backgrounds,
                                                       Map<CandidateRef, byte[]> originals, ObjectImage.PaperStrength strength) {
        var results = new ArrayList<Background>(originals.size());
        long pixels = 0;
        long until = System.nanoTime() + java.util.concurrent.TimeUnit.SECONDS.toNanos(BACKGROUND_SECONDS);
        long retained = backgrounds.values().stream().mapToLong(Prepared::size).sum();
        for (var entry : originals.entrySet()) {
            var ref = entry.getKey();
            var prior = backgrounds.get(ref);
            long free = MAX_BACKGROUND_BYTES - retained + (prior == null ? 0 : prior.size());
            var result = new Prepared(new Background(ref, BackgroundStatus.PENDING, null, strength), null);
            if (pixels < MAX_BACKGROUND_PIXELS && free > 0 && System.nanoTime() - until < 0) {
                try (var source = new ByteArrayInputStream(entry.getValue())) {
                    var image = ImageIO.read(source);
                    if (image == null) result = unprepared(ref, strength);
                    else {
                        try {
                            pixels += (long) image.getWidth() * image.getHeight();
                            if (pixels <= MAX_BACKGROUND_PIXELS) result = prepareBackground(ref, image, strength, free, result);
                        } finally { image.flush(); }
                    }
                } catch (IOException | RuntimeException failure) {
                    result = unprepared(ref, strength);
                    LOG.debug("Could not remove PDF crop background", failure);
                }
            } else if (prior != null) result = prior;
            retained = MAX_BACKGROUND_BYTES - free + result.size();
            backgrounds.put(ref, result);
            results.add(result.view());
        }
        return List.copyOf(results);
    }

    private static Prepared unprepared(CandidateRef ref, ObjectImage.PaperStrength strength) {
        return new Prepared(new Background(ref, BackgroundStatus.REVIEW, null, strength), null);
    }

    private static Prepared prepareBackground(CandidateRef ref, java.awt.image.BufferedImage image, ObjectImage.PaperStrength strength,
                                               long free, Prepared pending) throws IOException {
        var result = ObjectImage.removePaper(image, strength);
        if (result.status() == ObjectImage.Status.ORIGINAL_TRANSPARENT)
            return new Prepared(new Background(ref, BackgroundStatus.TRANSPARENT, null, strength), null);
        if (result.reason() == ObjectImage.Reason.ILLUSTRATION)
            return new Prepared(new Background(ref, BackgroundStatus.ILLUSTRATION, null, strength), null);
        if (result.image() == null) {
            LOG.debug("PDF background kept for {} ({})", ref.vocabulary(), result.reason());
            return unprepared(ref, strength);
        }
        var status = result.borderOnly() ? BackgroundStatus.BORDER_REMOVED
            : result.partial() ? BackgroundStatus.PARTIAL : BackgroundStatus.PROCESSED;
        try (var output = new ByteArrayOutputStream()) {
            if (!ImageIO.write(result.image(), "PNG", output)) return unprepared(ref, strength);
            if (output.size() > free) return pending;
            return new Prepared(new Background(ref, status, UUID.randomUUID(), strength), output.toByteArray());
        } finally { result.image().flush(); }
    }

    byte[] page(String owner, String code, UUID id, int page) {
        acquireAnalyzer();
        try {
            var upload = require(owner, code, id).pdf();
            synchronized (upload) { return render(requirePreview(owner, code, id), page, null); }
        } finally { analyzer.release(); }
    }

    Cropped crop(String owner, String code, UUID id, CropPick pick) {
        acquireAnalyzer();
        try {
            var upload = require(owner, code, id).pdf();
            synchronized (upload) {
                var session = requirePreview(owner, code, id);
                if (pick.region() == null || session.preview().matches().stream().noneMatch(match ->
                    match.term().code().equals(pick.vocabulary()) && match.status() != CurriculumPdf.Status.ALREADY_HAS_IMAGE))
                    throw bad("PDF_CANDIDATE");
                var previous = session.manual().entrySet().stream()
                    .filter(entry -> entry.getValue().vocabulary().equals(pick.vocabulary())).findFirst().orElse(null);
                if (previous == null && session.manual().size() >= 32) throw bad("PDF_LIMIT");
                byte[] png = render(session, pick.region().page(), pick.region());
                long retained = session.manual().values().stream().mapToLong(item -> item.bytes().length).sum();
                if (previous != null) retained -= previous.getValue().bytes().length;
                if (png == null || retained + png.length > 8 * 1024 * 1024) throw bad("PDF_LIMIT");
                if (previous != null) {
                    session.manual().remove(previous.getKey());
                    session.enhanced().keySet().removeIf(item -> item.candidate().equals(previous.getKey()));
                    session.backgrounds().remove(new CandidateRef(pick.vocabulary(), previous.getKey()));
                }
                UUID candidate = UUID.randomUUID();
                session.manual().put(candidate, new Manual(pick.vocabulary(), png, pick.region()));
                Background background = null;
                if (session.scope().autoRemove()) {
                    var ref = new CandidateRef(pick.vocabulary(), candidate);
                    background = prepareBackgrounds(session.backgrounds(), Map.of(ref, png), ObjectImage.PaperStrength.AUTO).getFirst();
                }
                return new Cropped(candidate, pick.region().page(), pick.region(), background);
            }
        } finally { analyzer.release(); }
    }

    private byte[] render(Session session, int page, CurriculumPdf.Crop crop) {
        if (page < 1 || page > session.preview().pages()) throw bad("PDF_RANGE");
        return HeavyWork.run("PDF_BUSY", () -> CurriculumPdf.render(session.pdf().file(), page, crop));
    }

    byte[] cover(String owner, String code, UUID id) {
        var session = requirePreview(owner, code, id);
        if (session.cover() == null) throw new RoomError(NOT_FOUND, "PDF_PAGE_RENDER");
        return session.cover();
    }

    /** Keeps a sharper copy, made in the teacher's browser, of one candidate until the import is saved. */
    void enhance(String owner, String code, UUID id, Pick pick, byte[] png) {
        if (png.length > MAX_ENHANCED_IMAGE) throw bad("PDF_LIMIT");
        var upload = require(owner, code, id).pdf();
        synchronized (upload) {
            var session = requirePreview(owner, code, id);
            var match = session.preview().matches().stream().filter(item -> item.term().code().equals(pick.vocabulary())).findFirst().orElse(null);
            var source = pickImage(session, match, pick.source(), true);
            if (source == null) throw bad("PDF_CANDIDATE");
            byte[] stored = sameShape(source.bytes(), png);
            var previous = session.enhanced().get(pick.source());
            long retained = session.enhanced().values().stream().mapToLong(bytes -> bytes.length).sum() - (previous == null ? 0 : previous.length);
            if (retained + stored.length > MAX_ENHANCED_BYTES) throw bad("PDF_LIMIT");
            session.enhanced().put(pick.source(), stored);
        }
    }

    // Only a larger version with the same proportions may stand in for a reviewed picture.
    private static byte[] sameShape(byte[] source, byte[] enhanced) {
        int[] before = size(source), after = size(enhanced);
        if (before == null || after == null || Math.max(after[0], after[1]) > MAX_ENHANCED_SIDE || after[0] < before[0] || after[1] < before[1]
            || Math.abs((double) after[0] / before[0] - (double) after[1] / before[1]) > .05 * after[0] / before[0]) throw bad("PDF_CANDIDATE");
        try (var input = new ByteArrayInputStream(enhanced); var output = new ByteArrayOutputStream()) {
            var image = ImageIO.read(input);
            if (image == null || !ImageIO.write(image, "PNG", output)) throw bad("PDF_CANDIDATE");
            image.flush();
            return output.toByteArray();
        } catch (IOException | IllegalArgumentException failure) { throw bad("PDF_CANDIDATE"); }
    }

    private static int[] size(byte[] bytes) {
        try (var input = ImageIO.createImageInputStream(new ByteArrayInputStream(bytes))) {
            var readers = ImageIO.getImageReadersByFormatName("png");
            if (!readers.hasNext()) return null;
            var reader = readers.next();
            try {
                reader.setInput(input, true, true);
                return new int[] { reader.getWidth(0), reader.getHeight(0) };
            } finally { reader.dispose(); }
        } catch (IOException | RuntimeException failure) { return null; }
    }

    CurriculumStore.PdfSaved commit(String owner, String code, UUID id, Confirm request) {
        var upload = require(owner, code, id).pdf();
        synchronized (upload) {
            var session = requirePreview(owner, code, id);
            var preview = session.preview();
            if (request.revision() != preview.revision()) throw new RoomError(CONFLICT, "CURRICULUM_CHANGED");
            if (session.scope().recovery() && request.useCover()) throw bad("PDF_SCOPE");
            byte[] cover = request.useCover() ? session.cover() : null;
            if (request.picks() == null || request.picks().isEmpty() && cover == null ||
                request.picks().size() > preview.matches().size()) throw bad("PDF_CANDIDATE");
            var rows = new LinkedHashMap<String, CurriculumPdf.Match>();
            preview.matches().forEach(match -> rows.put(match.term().code(), match));
            var selections = new LinkedHashMap<String, CurriculumStore.PdfImage>();
            for (var pick : request.picks()) {
                var image = pickImage(session, pick == null ? null : rows.get(pick.vocabulary()), pick, request.replace());
                if (image != null && pick.useEnhanced()) {
                    byte[] enhanced = session.enhanced().get(pick.source());
                    // The reviewed picture stays in the library as the original.
                    image = enhanced == null ? null : new CurriculumStore.PdfImage(enhanced, image.region(),
                        image.original() == null ? image.bytes() : image.original());
                }
                if (image == null || selections.putIfAbsent(pick.vocabulary(), image) != null) throw bad("PDF_CANDIDATE");
            }
            var saved = curricula.savePdfImages(code, preview.revision(), selections, request.replace(), preview.matches().size(), upload.fingerprint(), cover);
            sessions.put(id, Boolean.TRUE.equals(request.more()) ? remaining(session, saved, selections.keySet())
                : new Session(owner, code, upload, clock.instant().plus(LIFETIME), null, null, Map.of(), Map.of(), Map.of(), session.cover()));
            return saved;
        }
    }

    // Saved pictures are dropped so the ones still under review have room to be prepared.
    private Session remaining(Session session, CurriculumStore.PdfSaved saved, java.util.Set<String> done) {
        var used = new java.util.HashSet<UUID>();
        var matches = session.preview().matches().stream().map(match -> {
            if (done.contains(match.term().code()))
                return new CurriculumPdf.Match(match.term(), CurriculumPdf.Status.ALREADY_HAS_IMAGE, List.of(), match.source(), match.cropStatus());
            match.candidates().forEach(candidate -> used.add(candidate.id()));
            return match;
        }).toList();
        var images = new LinkedHashMap<>(session.images());
        images.keySet().retainAll(used);
        var manual = new ConcurrentHashMap<>(session.manual());
        manual.values().removeIf(item -> done.contains(item.vocabulary()));
        var backgrounds = new ConcurrentHashMap<>(session.backgrounds());
        backgrounds.keySet().removeIf(ref -> done.contains(ref.vocabulary()));
        var enhanced = new ConcurrentHashMap<>(session.enhanced());
        enhanced.keySet().removeIf(pick -> done.contains(pick.vocabulary()));
        var old = session.preview();
        var expiresAt = clock.instant().plus(LIFETIME);
        var preview = new Preview(old.id(), saved.book().revision(), old.pages(), old.first(), old.last(), old.textPages(),
            old.skippedPages(), expiresAt, old.analyzedPages(), matches, backgrounds.values().stream().map(Prepared::view).toList(),
            old.coverAvailable(), !saved.book().info().get("image_key").isBlank(), old.limited());
        return new Session(session.owner(), session.code(), session.pdf(), expiresAt, session.scope(), preview, Map.copyOf(images),
            manual, backgrounds, session.cover(), enhanced);
    }

    List<String> checkReview(String owner, String code, UUID id, ReviewCheck request) {
        var upload = require(owner, code, id).pdf();
        synchronized (upload) {
            var session = requirePreview(owner, code, id);
            var preview = session.preview();
            if (request.revision() != preview.revision() || request.revision() != curricula.get(code).revision())
                throw new RoomError(CONFLICT, "CURRICULUM_CHANGED");
            if (request.picks() == null || request.picks().size() > preview.matches().size()) throw bad("PDF_CANDIDATE");
            var rows = new LinkedHashMap<String, CurriculumPdf.Match>();
            preview.matches().forEach(match -> rows.put(match.term().code(), match));
            var valid = new java.util.LinkedHashSet<String>();
            for (var pick : request.picks()) {
                var match = pick == null ? null : rows.get(pick.vocabulary());
                if (pickImage(session, match, pick, false) == null) continue;
                if (!session.manual().containsKey(pick.candidate()) && (match.source() == CurriculumPdf.Source.EXCEL_CONFLICT ||
                    match.cropStatus() == CurriculumPdf.CropStatus.SOURCE_MISMATCH || match.cropStatus() == CurriculumPdf.CropStatus.INVALID ||
                    match.cropStatus() == CurriculumPdf.CropStatus.UNVERIFIED && !request.includeUnverified())) continue;
                valid.add(pick.vocabulary());
            }
            return List.copyOf(valid);
        }
    }

    private static CurriculumStore.PdfImage pickImage(Session session, CurriculumPdf.Match match, Pick pick, boolean replace) {
        if (match == null || pick.candidate() == null || match.status() == CurriculumPdf.Status.ALREADY_HAS_IMAGE ||
            !replace && !match.term().imageKey().isEmpty()) return null;
        var manual = session.manual().get(pick.candidate());
        var candidate = match.candidates().stream().filter(item -> item.id().equals(pick.candidate())).findFirst().orElse(null);
        if (manual == null ? candidate == null : !manual.vocabulary().equals(pick.vocabulary())) return null;
        byte[] original = manual == null ? session.images().get(candidate.id()) : manual.bytes();
        if (original == null) return null;
        byte[] selected = original;
        if (pick.version() != null) {
            var prepared = session.backgrounds().get(new CandidateRef(pick.vocabulary(), pick.candidate()));
            if (prepared == null || !pick.version().equals(prepared.view().version())) return null;
            selected = prepared.bytes();
        }
        return new CurriculumStore.PdfImage(selected, manual == null ? candidate.region() : manual.region(),
            selected == original ? null : original);
    }

    void cancel(String owner, String code, UUID id) {
        var upload = require(owner, code, id).pdf();
        synchronized (upload) { remove(id, require(owner, code, id)); }
    }

    private Session require(String owner, String code, UUID id) {
        var session = sessions.get(id);
        if (session == null || !session.owner().equals(owner) || !session.code().equals(code) ||
            !clock.instant().isBefore(session.expiresAt())) throw new RoomError(NOT_FOUND, "PDF_SESSION");
        if (!session.pdf().generation().equals(maintenance.generation())) throw DataMaintenance.generationConflict();
        return session;
    }

    private Session requirePreview(String owner, String code, UUID id) {
        var session = require(owner, code, id);
        if (session.preview() == null) throw new RoomError(NOT_FOUND, "PDF_SESSION");
        return session;
    }

    private void requireRoom(String owner) {
        long reviews = sessions.values().stream().filter(item -> item.preview() != null && !item.owner().equals(owner)).count();
        if (reviews >= MAX_REVIEWS || sessions.size() >= MAX_SESSIONS) throw new RoomError(TOO_MANY_REQUESTS, "PDF_BUSY");
    }

    private void acquireAnalyzer() {
        if (!analyzer.tryAcquire()) throw new RoomError(TOO_MANY_REQUESTS, "PDF_BUSY");
    }

    @Scheduled(fixedDelay = 60_000)
    void expire() {
        if (!analyzer.tryAcquire()) return;
        try { expireSessions(clock.instant()); }
        finally { analyzer.release(); }
    }

    boolean hasPendingImport() {
        Instant now = clock.instant();
        return activeJob != null || sessions.values().stream().anyMatch(session -> now.isBefore(session.expiresAt()) &&
            session.pdf().generation().equals(maintenance.generation()));
    }

    private void expireSessions(Instant now) {
        sessions.forEach((id, session) -> {
            if (!now.isBefore(session.expiresAt())) {
                synchronized (session.pdf()) { remove(id, session); }
            }
        });
    }

    @PreDestroy
    @Override public void close() { sessions.forEach(this::remove); }

    private void remove(UUID id, Session session) {
        if (sessions.remove(id, session)) deletePdf(session.pdf().file());
    }

    private static void deletePdf(Path file) {
        try { Files.deleteIfExists(file); }
        catch (IOException failure) { LOG.warn("Could not remove temporary curriculum PDF", failure); }
    }

    private static RoomError bad(String code) { return new RoomError(BAD_REQUEST, code); }
}
