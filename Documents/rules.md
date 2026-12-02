# rules.md — AI Image Map Editor Rules

## Frontend Rules
1. V1 frontend must use plain HTML5, CSS3 and vanilla JavaScript.
2. Do not introduce React, Tailwind, Bootstrap or another UI framework for V1.
3. Keep dependencies at zero unless a dependency is clearly justified.
4. Separate HTML structure, CSS styling and JavaScript behavior.
5. Use semantic HTML and accessible labels.

## Image Rules
6. Never modify the original image.
7. Store geometry using original image pixel coordinates.
8. Preserve image aspect ratio.
9. Correctly account for zoom and canvas scaling.

## Geometry Rules
10. Polygon requires at least three valid points.
11. Remove duplicate consecutive points.
12. Reject non-finite coordinates.
13. Flag points outside image bounds.
14. Prevent or flag self-intersecting polygons.
15. Preserve verified geometry unless the user explicitly changes it.

## AI Rules
16. AI-generated areas start as unverified.
17. AI must return structured region data, not directly publish HTML.
18. Record model/source and confidence.
19. OCR text is a suggestion until verified.
20. AI failure must never delete existing manual work.
21. User can Accept, Edit or Reject every AI result.

## Export Rules
22. Export only approved/verified areas by default.
23. Sanitize href values.
24. Reject `javascript:` and other unsafe schemes.
25. Escape HTML attributes.
26. Imported HTML is untrusted and must not execute inside the editor.

## Version Rules
27. V1 = simple manual editor.
28. V2 = advanced editing.
29. V3 = AI detection.
30. V4 = intelligent map understanding.
31. V5 = production/collaboration.
32. Keep project-file compatibility when versions evolve.
