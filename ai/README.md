# AI Service Module (Planned for V3)

This directory will host the AI polygon extraction service using:
- Python FastAPI
- PyTorch
- Meta SAM / SAM2 (Segment Anything Model)
- OpenCV for contour cleanup and polygon simplification
- PaddleOCR for map label detection and association

## Response Schema (TRD compliant)
```json
{
  "areas": [
    {
      "id": "area_001",
      "name": "Region A",
      "points": [[120, 180], [150, 160], [200, 210]],
      "confidence": 0.96,
      "source": "ai",
      "verified": false
    }
  ]
}
```
All AI-detected regions will default to `verified: false` and render with dashed outlines for user acceptance or editing.
