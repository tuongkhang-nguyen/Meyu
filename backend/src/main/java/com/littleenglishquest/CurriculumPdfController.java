package com.littleenglishquest;

import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/curricula/{code}/pdf-imports")
class CurriculumPdfController {
    private final TeacherSessions teachers;
    private final CurriculumPdfImports imports;

    CurriculumPdfController(TeacherSessions teachers, CurriculumPdfImports imports) {
        this.teachers = teachers;
        this.imports = imports;
    }

    @PostMapping(consumes = MediaType.APPLICATION_PDF_VALUE)
    CurriculumPdfImports.Preview preview(HttpServletRequest request, @PathVariable String code,
            @RequestParam(required = false) String unit, @RequestParam(required = false) Integer first,
            @RequestParam(required = false) Integer last, @RequestParam(defaultValue = "false") boolean replace,
            @RequestParam(defaultValue = "true") boolean removeBackground, @RequestParam(required = false) UUID requestId,
            @RequestParam(required = false) java.util.List<String> vocabulary,
            @RequestParam(required = false) Long recoveryRevision) throws IOException {
        String owner = mutation(request);
        DataMaintenance.requireGeneration(request);
        if (request.getContentLengthLong() > CurriculumPdf.MAX_UPLOAD)
            throw new RoomError(org.springframework.http.HttpStatus.PAYLOAD_TOO_LARGE, "PDF_SIZE");
        return imports.analyze(owner, code, new CurriculumPdfImports.Scope(unit, first, last, replace, removeBackground, vocabulary, recoveryRevision),
            request.getInputStream(), requestId);
    }

    @PostMapping("/{id}/analyze")
    CurriculumPdfImports.Preview reanalyze(HttpServletRequest request, @PathVariable String code, @PathVariable UUID id,
                                          @RequestBody CurriculumPdfImports.Scope scope, @RequestParam(required = false) UUID requestId) {
        String owner = mutation(request);
        DataMaintenance.requireGeneration(request);
        return imports.reanalyze(owner, code, id, scope, requestId);
    }

    @GetMapping("/progress/{id}")
    ResponseEntity<CurriculumPdfImports.Progress> progress(HttpServletRequest request, @PathVariable String code, @PathVariable UUID id) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(imports.progress(teachers.requireTeacher(request), code, id));
    }

    @GetMapping("/{id}/images/{candidate}")
    ResponseEntity<byte[]> image(HttpServletRequest request, @PathVariable String code, @PathVariable UUID id, @PathVariable UUID candidate) {
        return png(imports.image(teachers.requireTeacher(request), code, id, candidate));
    }

    @GetMapping("/{id}/cover")
    ResponseEntity<byte[]> cover(HttpServletRequest request, @PathVariable String code, @PathVariable UUID id) {
        return png(imports.cover(teachers.requireTeacher(request), code, id));
    }

    @GetMapping("/{id}/pages/{page}")
    ResponseEntity<byte[]> page(HttpServletRequest request, @PathVariable String code, @PathVariable UUID id, @PathVariable int page) {
        return png(imports.page(teachers.requireTeacher(request), code, id, page));
    }

    @GetMapping("/{id}/backgrounds/{version}")
    ResponseEntity<byte[]> background(HttpServletRequest request, @PathVariable String code,
                                      @PathVariable UUID id, @PathVariable UUID version) {
        return png(imports.backgroundImage(teachers.requireTeacher(request), code, id, version));
    }

    @PostMapping("/{id}/backgrounds")
    java.util.List<CurriculumPdfImports.Background> backgrounds(HttpServletRequest request, @PathVariable String code,
                                                               @PathVariable UUID id, @RequestBody CurriculumPdfImports.BackgroundRequest body) {
        return imports.backgrounds(mutation(request), code, id, body);
    }

    @PostMapping("/{id}/enhanced")
    Map<String, Boolean> enhanced(HttpServletRequest request, @PathVariable String code, @PathVariable UUID id,
                                  @RequestParam String vocabulary, @RequestParam UUID candidate, @RequestParam(required = false) UUID version,
                                  @RequestParam("image") org.springframework.web.multipart.MultipartFile image) throws IOException {
        String owner = mutation(request);
        if (image.getSize() > CurriculumPdfImports.MAX_ENHANCED_IMAGE)
            throw new RoomError(org.springframework.http.HttpStatus.PAYLOAD_TOO_LARGE, "PDF_LIMIT");
        imports.enhance(owner, code, id, new CurriculumPdfImports.Pick(vocabulary, candidate, version), image.getBytes());
        return Map.of("saved", true);
    }

    @PostMapping("/{id}/crop")
    CurriculumPdfImports.Cropped crop(HttpServletRequest request, @PathVariable String code, @PathVariable UUID id,
                                 @RequestBody CurriculumPdfImports.CropPick body) {
        return imports.crop(mutation(request), code, id, body);
    }

    private ResponseEntity<byte[]> png(byte[] png) {
        return ResponseEntity.ok().contentType(MediaType.IMAGE_PNG).cacheControl(CacheControl.noStore())
            .header("X-Content-Type-Options", "nosniff").body(png);
    }

    @PostMapping("/{id}/review-check")
    java.util.List<String> checkReview(HttpServletRequest request, @PathVariable String code, @PathVariable UUID id,
                                       @RequestBody CurriculumPdfImports.ReviewCheck body) {
        return imports.checkReview(mutation(request), code, id, body);
    }

    @PostMapping("/{id}/commit")
    CurriculumStore.PdfSaved commit(HttpServletRequest request, @PathVariable String code, @PathVariable UUID id,
                                    @RequestBody CurriculumPdfImports.Confirm body) {
        String owner = mutation(request);
        DataMaintenance.requireGeneration(request);
        return imports.commit(owner, code, id, body);
    }

    @PostMapping("/{id}/cancel")
    Map<String, Boolean> cancel(HttpServletRequest request, @PathVariable String code, @PathVariable UUID id) {
        imports.cancel(mutation(request), code, id);
        return Map.of("cancelled", true);
    }

    private String mutation(HttpServletRequest request) {
        OriginPolicy.require(request);
        return teachers.requireTeacher(request);
    }
}
