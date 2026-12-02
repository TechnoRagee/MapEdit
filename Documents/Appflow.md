# Appflow.md — AI Image Map Editor

## V1 Manual Flow

START
→ Open `index.html`
→ New Project
→ Upload/Drop Image
→ Image appears on Canvas
→ Choose Polygon / Rectangle / Circle
→ Draw Area
→ Select Area
→ Edit Properties
→ Save
→ Preview
→ Export HTML

## V2 Advanced Flow

Open Project
→ Load Image Map
→ Layers/Areas Panel
→ Select Region
→ Edit Geometry/Style
→ Reorder/Hide/Lock
→ Preview
→ Export

## V3 AI Flow

Upload Map
→ Click AI Detect
→ Frontend sends image to local FastAPI service
→ Preprocess
→ SAM2/SAM segmentation
→ OpenCV mask cleanup
→ Contour → Polygon
→ OCR
→ Label matching
→ Confidence scoring
→ Return Region JSON
→ Render AI candidates
→ User Accept/Edit/Reject
→ Mark Verified
→ Assign URL
→ Preview
→ Export

## AI Assisted Flow

Upload
→ AI Assisted
→ User clicks inside a region
→ Point prompt
→ SAM2/SAM
→ Polygon
→ User correction
→ Verify
→ URL
→ Export

## Error Flow
Invalid image → show error.
AI unavailable → continue with manual editor.
Low confidence → review queue.
Invalid polygon → show correction message.
Unsafe URL → reject.
Export error → preserve project and allow retry.
