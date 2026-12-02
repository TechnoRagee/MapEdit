# design.md — Simple HTML/CSS Frontend Design

## Design Direction
Use a clean desktop-first editor. Avoid heavy visual effects and unnecessary UI complexity.

## Layout

```text
┌────────────────────────────────────────────────────────────┐
│ AI IMAGE MAP EDITOR     Open  Save  Undo  Redo  AI Detect  │
├───────────┬──────────────────────────────────────┬─────────┤
│ TOOLS     │                                      │ PROPS   │
│           │                                      │         │
│ Select    │             IMAGE / CANVAS           │ Name    │
│ Polygon   │                                      │ URL     │
│ Rectangle │          clickable regions           │ Alt     │
│ Circle    │                                      │ Tooltip │
│ Pan       │                                      │ Target  │
│           │                                      │         │
├───────────┴──────────────────────────────────────┴─────────┤
│ Zoom 100% | Image 1920×1080 | Areas: 23 | AI: Ready       │
└────────────────────────────────────────────────────────────┘
```

## HTML
Use semantic elements:
- header
- nav
- main
- aside
- section
- footer
- buttons
- labels
- inputs

## CSS
Use:
- CSS variables
- Flexbox
- CSS Grid
- media queries
- no CSS framework

Example variables:

```css
:root {
  --bg: #f5f6f8;
  --panel: #ffffff;
  --border: #d9dde5;
  --text: #20242a;
  --muted: #6b7280;
  --accent: #2563eb;
}
```

## Canvas
The canvas is the primary workspace. Do not stretch the source image independently from its geometry.

## AI States
- AI candidate: dashed outline.
- Verified region: solid outline.
- Low confidence: warning indicator.
- Selected region: visible vertex handles.

## Responsive
Desktop is primary. At smaller widths, tool panels become collapsible drawers.
