---
title: AI Image Map Editor
emoji: 🗺️
colorFrom: blue
colorTo: indigo
sdk: gradio
sdk_version: 6.33.0
app_file: app.py
short_description: AI Image Map Editor with neural OCR & polygon detection
python_version: "3.12"
---

# AI Image Map Editor — Hugging Face Space

Interactive browser-based HTML Image Map Editor powered by OpenCV region segmentation and EasyOCR label matching.

- **Live Demo:** Use the editor directly in this Space (try the **Karnataka Map** or **Kerala Map** buttons, then click **AI Detect**).
- **REST API Endpoints:** `/api/health`, `/api/detect-regions`, `/api/segment-point`, `/api/analyze-profile`, `/api/batch-detect` (CORS-enabled for the Netlify frontend).
