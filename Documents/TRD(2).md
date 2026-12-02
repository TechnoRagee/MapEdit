# TRD — AI Image Map Editor (Simple HTML/CSS Frontend)

## Architecture

### Frontend
Use only:
- HTML5
- CSS3
- Vanilla JavaScript (ES6+)
- HTML Canvas API
- Browser File API
- IndexedDB/localStorage where appropriate

Do NOT require:
- React
- Vue
- Angular
- Tailwind
- Bootstrap
- jQuery

Optional third-party JavaScript libraries should not be required for V1.

## Suggested Structure

```text
ai-image-map-editor/
├── index.html
├── css/
│   ├── style.css
│   └── editor.css
├── js/
│   ├── app.js
│   ├── canvas.js
│   ├── drawing.js
│   ├── geometry.js
│   ├── project.js
│   ├── export.js
│   └── preview.js
├── ai/
│   └── README.md
├── backend/
│   └── README.md
├── projects/
└── exports/
```

## Frontend Responsibilities
- Render image.
- Maintain original-image coordinate system.
- Draw shapes on Canvas.
- Handle mouse/touch/keyboard interactions.
- Maintain selected area state.
- Validate geometry.
- Generate image-map HTML.
- Save/load JSON project files.
- Preview generated map.

## AI Architecture
The AI layer is separate from the simple frontend.

```text
HTML/CSS/JS Frontend
        |
        | HTTP/local process
        v
Python FastAPI
        |
        +-- PyTorch
        +-- SAM2/SAM
        +-- OpenCV
        +-- PaddleOCR
        |
        v
Region JSON
```

For a fully local version, the FastAPI service can run on the user's machine.

## AI Response Schema

```json
{
  "areas": [
    {
      "id": "area_001",
      "name": "Rajasthan",
      "points": [[120,180],[150,160],[200,210]],
      "confidence": 0.96,
      "source": "ai",
      "verified": false
    }
  ]
}
```

## Coordinate Rule
All stored polygon coordinates must be based on the original image pixel dimensions, not the displayed CSS size.

## Export
Generate standard HTML:

```html
<img src="map.png" usemap="#map">
<map name="map">
  <area shape="poly" coords="..." href="..." alt="...">
</map>
```

Sanitize URLs and escape HTML attributes before export.

## Security
- Reject dangerous URL schemes such as `javascript:`.
- Escape user-supplied text.
- Never execute imported HTML scripts inside the editor.
- Treat imported files as untrusted.
