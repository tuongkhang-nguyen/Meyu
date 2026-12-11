# IMG1.1 — High-quality PDF extraction

## Baseline / handoff

`Little English Quest(10).zip` + `MeYu-UX2.12-patch.zip` + this IMG1.1 patch, in that order. The full source ZIP already contains the previous Undo/Redo refinements. The IMG1.1 patch only changes backend PDF extraction, adds a focused test, and this document. The next phase is IMG1.2 — Universal Image Rendering. Preserve any newer local changes and verify the actual working source before applying a future patch.

## Behavior

- The interactive page preview and cover use the existing renderer (scale <= 1.8; page side <= 1850; cover side <= 1000). The preview does not determine stored crop resolution anymore.
- Both manual crop and normalized Excel-coordinate crop render the selected PDF region directly. A temporary crop box maps top-left coordinates in the rotated preview into bottom-left page coordinates, including nonzero crop-box offsets. The original dictionary entry is restored in `finally`, including inherited crop boxes.
- Adaptive rendering targets a long side of 900 px, caps scale at 8 (576 DPI) and bounds equivalent full-page side at 8000 px. The renderer produces a region-sized output, not a full high-resolution page. Small regions may produce fewer than 900 px; no post-render upscaling is done. Existing PNG encoder caps the output at 900 px. Source raster detail may be intrinsically limited even if the output has more pixels.
- Existing direct embedded-image extraction for matched candidates remains intact: it decodes the native image and retains alpha, without upscaling. Coordinate crops are not automatically replaced by a nearby embedded image, because doing so could drop page overlays, vector graphics or intentional crop boundaries.
- Preserve normalized coordinate schema, fingerprint verification, review/commit flow, source PDF bytes, image content-addressed storage, owner/revision checks, background removal and existing images. A crop too small on the original preview is still rejected. The original analysis, manual crop, preflight raster limits and byte budgets remain in place (24 MiB analysis encoded budget, 8 MiB retained manual crops, existing session limits and deadlines). Higher-quality PNGs can consume more of these budgets: use Unit/range imports for large books. Per-region rendering can also take longer than cropping one cached preview page. No dependency additions or schema changes.

## Verification

Executed Java 21 `javac` and a standalone geometry checker against `PdfCropResolution`: fixed edge/error cases and 9,986 accepted randomized plans (10,000 generated; 14 rejected by the original minimum crop-size rule), rotation round-trips, containment and output-size limits all passed.

New `PdfCropResolutionTest` covers geometry, real vector PDF rendering with a small detail, all four rotations and offset crop boxes, lightweight previews, identical coordinate/manual crop output and crop-box restoration across terms. Existing `CurriculumPdfTest` and `LessonImagesTest` should be run too. These PDFBox/Spring integration tests have **not run** in the patch-generation environment: the Maven wrapper failed to download Maven 3.9.11; exact PDFBox 3.0.8 and Spring dependencies are not installed. Full backend compilation is therefore unverified. No original curriculum PDFs are included in the baseline ZIP, so actual source artwork fidelity is also unverified.

Windows CMD, from project root:

```cmd
cd backend
mvnw.cmd -Dtest=PdfCropResolutionTest,CurriculumPdfTest,LessonImagesTest test
mvnw.cmd test
```

Manual acceptance: import the same source PDF and same Excel coordinates for a test Unit; compare saved PNG dimensions and image detail against old originals at equal display size. Verify manual crop, rotated PDF, auto match (including transparency), wrong fingerprint, preview and background removal. Check import duration/memory and byte-limit handling. Confirm only after reviewing candidates; avoid replacing all existing images automatically. Re-importing with the replace-existing option is an explicit action; no data migration is performed by IMG1.1.
