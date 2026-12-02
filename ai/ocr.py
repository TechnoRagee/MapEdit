"""
ai/ocr.py — Map-Agnostic Neural OCR Extraction & Spatial Matching Engine
Extracts textual labels from ANY map image using neural OCR and matches them to detected polygon regions.
Contains ZERO map-specific hardcoded dictionaries and ZERO synthetic/hallucinated fallback labels.
"""

import os
import re
import cv2
import numpy as np
from typing import List, Dict, Any, Optional

_ocr_reader = None


def get_ocr_reader():
    """Lazily load and cache the EasyOCR Reader instance"""
    global _ocr_reader
    if _ocr_reader is None:
        try:
            import easyocr
            _ocr_reader = easyocr.Reader(['en'], gpu=False, verbose=False)
        except Exception as e:
            print(f"Warning: Could not initialize EasyOCR: {e}")
            _ocr_reader = False
    return _ocr_reader


def clean_ocr_text(text: str) -> str:
    """Sanitize raw OCR output into clean, human-readable region label"""
    # Remove leading/trailing punctuation and non-alphanumeric noise
    cleaned = re.sub(r'^[^\w]+|[^\w]+$', '', text.strip())
    # Collapse multiple whitespaces
    cleaned = re.sub(r'\s+', ' ', cleaned)
    return cleaned


def _extract_tesseract_tokens(image: np.ndarray) -> List[Dict[str, Any]]:
    """
    Lightweight Tesseract OCR extraction (~50MB RAM, suitable for 512MB free cloud tiers).
    Uses PSM 11 (sparse scattered text) tuned for map labels.
    """
    try:
        import pytesseract
    except ImportError as e:
        print(f"Warning: pytesseract not available: {e}")
        return []

    h, w = image.shape[:2]
    max_dim = max(h, w)
    scale = 1.0
    ocr_img = image

    if max_dim > 2200:
        scale = 2200.0 / max_dim
        ocr_img = cv2.resize(
            image,
            (max(1, int(round(w * scale))), max(1, int(round(h * scale)))),
            interpolation=cv2.INTER_AREA,
        )
    elif max_dim < 900:
        scale = min(2.0, 1200.0 / max(1, max_dim))
        ocr_img = cv2.resize(
            image,
            (max(1, int(round(w * scale))), max(1, int(round(h * scale)))),
            interpolation=cv2.INTER_CUBIC,
        )

    gray = cv2.cvtColor(ocr_img, cv2.COLOR_BGR2GRAY) if len(ocr_img.shape) == 3 else ocr_img

    try:
        data = pytesseract.image_to_data(
            gray,
            config="--psm 11",
            output_type=pytesseract.Output.DICT,
        )
    except Exception as e:
        print(f"Tesseract execution error: {e}")
        return []

    inv_scale = 1.0 / scale
    tokens = []
    n_items = len(data.get("text", []))
    for i in range(n_items):
        raw_text = data["text"][i]
        try:
            conf_val = float(data["conf"][i])
        except (TypeError, ValueError):
            continue

        if conf_val < 20:
            continue

        clean = clean_ocr_text(raw_text)
        if len(clean) < 2:
            continue

        x1 = float(data["left"][i]) * inv_scale
        y1 = float(data["top"][i]) * inv_scale
        x2 = x1 + float(data["width"][i]) * inv_scale
        y2 = y1 + float(data["height"][i]) * inv_scale
        orig_bbox = [[x1, y1], [x2, y1], [x2, y2], [x1, y2]]

        tokens.append({
            "text": clean,
            "cx": int(round((x1 + x2) / 2.0)),
            "cy": int(round((y1 + y2) / 2.0)),
            "bbox": orig_bbox,
            "conf": round(min(0.99, max(0.20, conf_val / 100.0)), 3),
        })

    return tokens


def _extract_easyocr_tokens(image: np.ndarray) -> List[Dict[str, Any]]:
    """Neural EasyOCR extraction with adaptive downscaling for large maps."""
    reader = get_ocr_reader()
    if not reader:
        return []

    h, w = image.shape[:2]
    max_dim = max(h, w)
    scale = 1.0
    ocr_img = image

    # Adaptive downsampling for massive images: keeps CPU OCR fast (5-12s vs 60s+)
    if max_dim > 1800:
        scale = 1800.0 / max_dim
        new_w = max(1, int(round(w * scale)))
        new_h = max(1, int(round(h * scale)))
        ocr_img = cv2.resize(image, (new_w, new_h), interpolation=cv2.INTER_AREA)

    try:
        raw_results = reader.readtext(ocr_img)
    except Exception as e:
        print(f"OCR execution error: {e}")
        return []

    inv_scale = 1.0 / scale
    tokens = []
    for bbox, text, prob in raw_results:
        clean = clean_ocr_text(text)
        if len(clean) < 2 or prob < 0.15:
            continue

        # Map bbox back to original image coordinates
        orig_bbox = [[float(p[0]) * inv_scale, float(p[1]) * inv_scale] for p in bbox]

        # Compute centroid of bounding quadrilateral in original coordinates
        cx = int(round(sum(p[0] for p in orig_bbox) / 4))
        cy = int(round(sum(p[1] for p in orig_bbox) / 4))

        tokens.append({
            "text": clean,
            "cx": cx,
            "cy": cy,
            "bbox": orig_bbox,
            "conf": float(prob)
        })

    return tokens


def extract_ocr_tokens(image: np.ndarray) -> List[Dict[str, Any]]:
    """
    Runs OCR across the entire map image using the configured engine:
    - OCR_ENGINE=tesseract -> lightweight Tesseract OCR (ideal for 512MB free cloud tiers)
    - OCR_ENGINE=easyocr -> EasyOCR neural engine
    - OCR_ENGINE=auto (default) -> uses EasyOCR if installed, else falls back to Tesseract
    """
    engine = os.environ.get("OCR_ENGINE", "auto").strip().lower()
    if engine == "tesseract":
        return _extract_tesseract_tokens(image)
    if engine == "easyocr":
        return _extract_easyocr_tokens(image)

    tokens = _extract_easyocr_tokens(image)
    if tokens or get_ocr_reader():
        return tokens
    return _extract_tesseract_tokens(image)

def associate_labels_with_regions(
    areas: List[Dict[str, Any]],
    image: np.ndarray
) -> List[Dict[str, Any]]:
    """
    Map-agnostic label matcher:
    1. Extracts real OCR text from the image pixels.
    2. Sorts regions by area size (smallest first) for precise 1-to-1 matching.
    3. Finds OCR text boxes whose center lies INSIDE the polygon, or within immediate proximity.
    4. Concatenates multi-word labels in natural reading order.
    5. Computes composite confidence (polygon geometry + OCR score).
    6. ZERO HALLUCINATION GUARANTEE: If no genuine OCR token matches a region, the region
       remains unlabeled with an empty name. No synthetic sector/district names and no
       fabricated Wikipedia links are ever generated.
    """
    if not areas:
        return areas

    h, w = image.shape[:2]

    # 1. Run neural OCR across the image to extract genuine text tokens
    ocr_tokens = extract_ocr_tokens(image)

    # 2. Sort candidate areas by polygon area ascending (so specific small districts get matched first)
    def compute_area_size(a):
        pts = np.array([[p["x"], p["y"]] for p in a.get("points", [])], np.int32)
        return cv2.contourArea(pts) if len(pts) >= 3 else 0

    indexed_areas = list(enumerate(areas))
    indexed_areas.sort(key=lambda item: compute_area_size(item[1]))

    used_token_indices = set()

    for original_idx, area in indexed_areas:
        pts = area.get("points", [])
        if not pts:
            continue

        poly_pts = np.array([[p["x"], p["y"]] for p in pts], np.int32)
        cx = sum(p["x"] for p in pts) / len(pts)
        cy = sum(p["y"] for p in pts) / len(pts)

        # 3. Find all unused OCR tokens falling strictly inside this polygon
        contained_tokens = []
        for t_idx, token in enumerate(ocr_tokens):
            if t_idx in used_token_indices:
                continue
            if cv2.pointPolygonTest(poly_pts, (token["cx"], token["cy"]), False) >= 0:
                contained_tokens.append((t_idx, token))

        matched_name = None
        composite_conf = area.get("confidence", 0.85)

        if contained_tokens:
            # Sort tokens in reading order (top-to-bottom, left-to-right)
            contained_tokens.sort(key=lambda it: (it[1]["cy"] // 15, it[1]["cx"]))
            
            words = []
            ocr_conf_sum = 0.0
            for t_idx, tok in contained_tokens:
                words.append(tok["text"])
                ocr_conf_sum += tok["conf"]
                used_token_indices.add(t_idx)

            matched_name = " ".join(words)
            avg_ocr_conf = ocr_conf_sum / len(contained_tokens)
            composite_conf = round(float(composite_conf * 0.5 + avg_ocr_conf * 0.5), 2)

        # 4. Proximity fallback: if no token is strictly inside, check closest unassigned token within 55px
        if not matched_name:
            closest_tok = None
            closest_dist = 55.0
            closest_idx = -1

            for t_idx, token in enumerate(ocr_tokens):
                if t_idx in used_token_indices:
                    continue
                dist = np.hypot(cx - token["cx"], cy - token["cy"])
                if dist < closest_dist:
                    closest_dist = dist
                    closest_tok = token
                    closest_idx = t_idx

            if closest_tok:
                matched_name = closest_tok["text"]
                composite_conf = round(float(composite_conf * 0.5 + closest_tok["conf"] * 0.5), 2)
                used_token_indices.add(closest_idx)

        # 5. ZERO HALLUCINATION POLICY:
        # If genuine OCR text was found, populate the label and set default href to "#".
        # If NO genuine OCR text was found, leave name empty, title as "Unlabeled Region", and href to "#".
        # NEVER invent "North District", "Central District", or fabricated Wikipedia links.
        if matched_name:
            area["name"] = matched_name
            area["confidence"] = max(0.65, min(0.99, composite_conf))
            area["title"] = f"{matched_name} (AI Detected)"
            area["alt"] = f"{matched_name} Region"
            area["href"] = "#"
        else:
            area["name"] = ""
            area["confidence"] = round(float(area.get("confidence", 0.80)), 2)
            area["title"] = "Unlabeled Region"
            area["alt"] = "Unlabeled Region"
            area["href"] = "#"

    return areas
