# PRD — AI Image Map Editor (Simple HTML/CSS Frontend)

## Product Vision
A simple, lightweight image-map editor that converts an ordinary image into clickable HTML areas. The frontend must use plain HTML5, CSS3 and vanilla JavaScript rather than React, Tailwind or other frontend frameworks.

## Frontend Principle
Keep the UI simple, dependency-light and easy to understand. The browser frontend owns image display, drawing/editing, project state, preview and HTML generation.

## Versions

### V1 — Core Editor
- Plain HTML/CSS/JavaScript frontend.
- Image upload: PNG/JPG/JPEG/WebP.
- Drag/drop.
- Canvas/image workspace.
- Zoom and pan.
- Polygon, rectangle and circle drawing.
- Vertex editing.
- Area properties: name, URL, alt text, tooltip, target.
- Undo/redo.
- Preview.
- HTML and JSON export.
- Local project save/load.

### V2 — Advanced Editor
- Freehand polygon.
- Layers/areas list.
- Visibility/lock/reorder.
- Hover/highlight styling.
- Import existing HTML image maps.
- SVG export.
- URL templates.
- Better geometry validation.

### V3 — AI Detection
- AI Detect All Regions.
- AI-assisted point selection.
- SAM/SAM2 segmentation.
- OpenCV cleanup and contour extraction.
- OCR using PaddleOCR.
- Region-label matching.
- Confidence scores.
- Low-confidence review.
- Accept/Edit/Reject.
- AI/manual provenance.

### V4 — Intelligent Map Understanding
- Map-type analysis.
- Boundary/topology validation.
- Polygon repair.
- Overlap/duplicate detection.
- Geographic reference matching as an optional module.
- Automatic URL generation.
- Batch processing.

### V5 — Production
- Optional accounts and cloud projects.
- Collaboration.
- Version history.
- API.
- Batch jobs.
- Optional cloud AI inference.
- Enterprise controls.

## Success Criteria
A user can upload a normal map image, draw or AI-detect regions, verify them, attach URLs and export a working clickable HTML map without needing a frontend framework.
