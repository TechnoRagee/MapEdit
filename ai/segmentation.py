"""
ai/segmentation.py — Computer Vision & AI Contour/Polygon Extraction Pipeline
Uses OpenCV & Connected Components to extract clean, non-overlapping district boundaries and point-prompted masks.
Conforms strictly to TRD schema and zero-hallucination boundary principles.
"""

import cv2
import numpy as np
from typing import List, Dict, Any, Tuple, Optional

def analyze_map_profile(image: np.ndarray) -> Dict[str, Any]:
    """
    Intelligently analyzes map visual characteristics:
    - Edge density & line continuity
    - Background brightness & uniformity
    - Color saturation distribution (including non-white region saturation)
    - Classifies map profile and calculates adaptive vision thresholds
    """
    h, w = image.shape[:2]
    total_px = w * h

    if len(image.shape) == 3:
        gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
        hsv = cv2.cvtColor(image, cv2.COLOR_BGR2HSV)
        sat_channel = hsv[:, :, 1]
        sat_mean = float(np.mean(sat_channel))
        non_white_mask = gray < 235
        non_white_sat = float(np.mean(sat_channel[non_white_mask])) if np.any(non_white_mask) else sat_mean
        val_mean = float(np.mean(hsv[:, :, 2]))
    else:
        gray = image.copy()
        sat_mean = 0.0
        non_white_sat = 0.0
        val_mean = float(np.mean(gray))

    # Compute raw edges
    edges_raw = cv2.Canny(gray, 50, 150)
    edge_density = float(np.count_nonzero(edges_raw)) / total_px

    # Compute background white ratio
    white_px = np.count_nonzero(gray > 235)
    white_ratio = float(white_px) / total_px

    # Classify map type using non-white saturation so pastel maps on white margins classify accurately
    if non_white_sat > 35:
        map_type = "colored_thematic_map"
        canny_low, canny_high = 28, 105
        bilat_d, bilat_sigma = 7, 45
        min_ratio = 0.0008
    elif white_ratio > 0.45 and non_white_sat <= 20 and edge_density < 0.08:
        map_type = "floor_plan_or_schematic"
        canny_low, canny_high = 40, 140
        bilat_d, bilat_sigma = 5, 40
        min_ratio = 0.0006
    elif edge_density > 0.12:
        map_type = "topographic_or_dense_chart"
        canny_low, canny_high = 35, 130
        bilat_d, bilat_sigma = 9, 60
        min_ratio = 0.0006
    else:
        map_type = "administrative_vector_map"
        canny_low, canny_high = 30, 115
        bilat_d, bilat_sigma = 7, 50
        min_ratio = 0.0008

    return {
        "map_type": map_type,
        "width": w,
        "height": h,
        "edge_density": round(edge_density, 4),
        "white_ratio": round(white_ratio, 3),
        "mean_saturation": round(sat_mean, 1),
        "non_white_saturation": round(non_white_sat, 1),
        "mean_brightness": round(val_mean, 1),
        "recommended_params": {
            "canny_low": canny_low,
            "canny_high": canny_high,
            "bilateral_d": bilat_d,
            "bilateral_sigma": bilat_sigma,
            "min_area_ratio": min_ratio
        }
    }

def preprocess_map_image(image: np.ndarray, d: int = 7, sigma: int = 50) -> Tuple[np.ndarray, np.ndarray]:
    """
    Preprocess map image for boundary extraction with configurable bilateral filter
    """
    if len(image.shape) == 3:
        gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    else:
        gray = image.copy()

    filtered = cv2.bilateralFilter(gray, d, sigma, sigma)
    return gray, filtered

def _build_color_aware_edges(
    image: np.ndarray,
    canny_low: int,
    canny_high: int,
    bilateral_d: int = 7,
    bilateral_sigma: int = 50,
    seal_iterations: int = 1
) -> np.ndarray:
    """
    Builds a fused edge map combining grayscale luminance Canny and CIE LAB chroma (a/b) Canny.
    Prevents adjacent pastel/colored districts of similar brightness from merging into one polygon.
    """
    gray, filtered = preprocess_map_image(image, d=bilateral_d, sigma=bilateral_sigma)
    edges = cv2.Canny(filtered, canny_low, canny_high)

    if len(image.shape) == 3:
        lab = cv2.cvtColor(image, cv2.COLOR_BGR2LAB)
        chroma_low = max(14, int(round(canny_low * 0.75)))
        chroma_high = max(55, int(round(canny_high * 0.75)))
        for ch_idx in (1, 2):
            ch_blur = cv2.GaussianBlur(lab[:, :, ch_idx], (3, 3), 0)
            ch_edges = cv2.Canny(ch_blur, chroma_low, chroma_high)
            edges = cv2.bitwise_or(edges, ch_edges)

    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    return cv2.dilate(edges, kernel, iterations=max(1, seal_iterations))

def _resolve_canny_from_sensitivity(
    base_low: int,
    base_high: int,
    sensitivity: Optional[float],
    canny_low: Optional[int],
    canny_high: Optional[int]
) -> Tuple[int, int]:
    """Maps normalized sensitivity (0.1..1.0, default 0.5) to Canny thresholds."""
    if canny_low is not None and canny_high is not None:
        return max(5, int(canny_low)), max(15, int(canny_high))
    if sensitivity is not None:
        sens = float(np.clip(sensitivity, 0.05, 1.0))
        # Higher sensitivity -> lower Canny thresholds (catches faint borders)
        # sens=0.5 -> factor=1.0; sens=1.0 -> factor=0.45; sens=0.1 -> factor=1.65
        factor = 1.65 - (sens * 1.2)
        eff_low = max(8, int(round(base_low * factor))) if canny_low is None else int(canny_low)
        eff_high = max(eff_low + 25, int(round(base_high * factor))) if canny_high is None else int(canny_high)
        return eff_low, eff_high
    eff_low = int(canny_low) if canny_low is not None else base_low
    eff_high = int(canny_high) if canny_high is not None else base_high
    return eff_low, eff_high

def extract_district_polygons(
    image: np.ndarray,
    min_area_ratio: Optional[float] = None,
    max_area_ratio: float = 0.45,
    canny_low: Optional[int] = None,
    canny_high: Optional[int] = None,
    sensitivity: Optional[float] = None,
    detail_level: Optional[float] = None,
    filter_background: bool = True,
    return_profile: bool = True
) -> Any:
    """
    Automatically detect regions/districts from map image using color-aware interior cell segmentation.
    Includes adaptive map profiling, outer-margin filtering, sliver rejection, and RAM-safe scaling.
    """
    orig_h, orig_w = image.shape[:2]
    max_dim = max(orig_h, orig_w)
    scale = 1.0
    seg_img = image

    # Cap working segmentation resolution at 2000px to keep peak RAM low (< 220MB)
    if max_dim > 2000:
        scale = 2000.0 / max_dim
        seg_w = max(1, int(round(orig_w * scale)))
        seg_h = max(1, int(round(orig_h * scale)))
        seg_img = cv2.resize(image, (seg_w, seg_h), interpolation=cv2.INTER_AREA)

    profile = analyze_map_profile(seg_img)
    profile["width"] = orig_w
    profile["height"] = orig_h
    params = profile["recommended_params"]

    eff_min_ratio = min_area_ratio if min_area_ratio is not None else params["min_area_ratio"]
    eff_canny_low, eff_canny_high = _resolve_canny_from_sensitivity(
        params["canny_low"], params["canny_high"], sensitivity, canny_low, canny_high
    )
    # detail_level: 0.0 (smooth/few pts) .. 0.5 (balanced=0.0055) .. 1.0 (crisp=0.002)
    if detail_level is not None:
        dl = float(np.clip(detail_level, 0.0, 1.0))
        eps_factor = 0.011 - (dl * 0.009)
    else:
        eps_factor = 0.0055

    h, w = seg_img.shape[:2]
    total_area = w * h
    min_area = total_area * eff_min_ratio
    max_area = total_area * max_area_ratio

    edges_dilated = _build_color_aware_edges(
        seg_img,
        eff_canny_low,
        eff_canny_high,
        bilateral_d=params["bilateral_d"],
        bilateral_sigma=params["bilateral_sigma"],
        seal_iterations=1,
    )

    # Invert edges: district interior regions become solid white connected components
    interiors = cv2.bitwise_not(edges_dilated)

    num_labels, labels, stats, centroids = cv2.connectedComponentsWithStats(interiors, connectivity=4)

    close_size = max(5, int(min(w, h) * 0.007))
    if close_size % 2 == 0:
        close_size += 1
    close_kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (close_size, close_size))

    inv_scale = 1.0 / scale
    areas = []
    counter = 1
    edge_pad = 6

    for label in range(1, num_labels):
        area_size = stats[label, cv2.CC_STAT_AREA]
        if area_size < min_area or area_size > max_area:
            continue

        x = stats[label, cv2.CC_STAT_LEFT]
        y = stats[label, cv2.CC_STAT_TOP]
        bw = stats[label, cv2.CC_STAT_WIDTH]
        bh = stats[label, cv2.CC_STAT_HEIGHT]

        # Filter out whole-canvas background border frame
        if x <= 2 and y <= 2 and bw >= w - 4 and bh >= h - 4:
            continue

        # Filter extreme thin border slivers / text-line artifacts
        min_side = min(bw, bh)
        aspect = max(bw, bh) / max(1, min_side)
        if min_side < 14 or aspect > 10.0:
            continue

        if filter_background:
            touches_left = x <= edge_pad
            touches_top = y <= edge_pad
            touches_right = (x + bw) >= (w - edge_pad)
            touches_bottom = (y + bh) >= (h - edge_pad)
            edge_touches = sum([touches_left, touches_top, touches_right, touches_bottom])
            area_fraction = float(area_size) / total_area
            # Reject outer ocean/margin components spanning >=3 borders or >=2 borders with large area
            if edge_touches >= 3 or (edge_touches >= 2 and area_fraction > 0.045):
                continue

        # Extract binary mask for this individual district component
        comp_mask = np.uint8(labels == label) * 255

        # Morphological closing to seal internal text character voids
        comp_mask_closed = cv2.morphologyEx(comp_mask, cv2.MORPH_CLOSE, close_kernel)

        # Find external contour of this district component
        cnts, _ = cv2.findContours(comp_mask_closed, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        if not cnts:
            continue

        largest_cnt = max(cnts, key=cv2.contourArea)
        cnt_area = cv2.contourArea(largest_cnt)
        if cnt_area < min_area:
            continue

        # Polygon simplification using RDP (approxPolyDP)
        perimeter = cv2.arcLength(largest_cnt, True)
        epsilon = max(1.2, eps_factor * perimeter)
        approx = cv2.approxPolyDP(largest_cnt, epsilon, True)

        if len(approx) < 3:
            continue

        points = []
        for pt in approx:
            px, py = pt[0]
            points.append({
                "x": min(orig_w, max(0, int(round(px * inv_scale)))),
                "y": min(orig_h, max(0, int(round(py * inv_scale)))),
            })

        # Compute realistic confidence combining solidity, fill ratio, and vertex quality
        hull = cv2.convexHull(largest_cnt)
        hull_area = cv2.contourArea(hull)
        solidity = float(cnt_area) / hull_area if hull_area > 0 else 0.5
        if solidity < 0.22:
            continue
        bbox_fill = float(cnt_area) / max(1.0, float(bw * bh))
        confidence = float(np.clip(0.58 + (solidity * 0.28) + (bbox_fill * 0.14), 0.50, 0.98))

        areas.append({
            "id": f"ai_area_{counter:03d}",
            "name": "",
            "type": "poly",
            "points": points,
            "confidence": round(confidence, 2),
            "source": "ai",
            "verified": False
        })
        counter += 1

    if return_profile:
        return areas, profile
    return areas

def segment_at_point(
    image: np.ndarray,
    seed_x: int,
    seed_y: int,
    sensitivity: Optional[float] = None,
    detail_level: Optional[float] = None
) -> Optional[Dict[str, Any]]:
    """
    AI Assisted point-prompt segmentation:
    Segments the district boundary containing the clicked (seed_x, seed_y) coordinate.
    Uses fused LAB + Grayscale edge map so pastel adjacent districts don't bleed across borders.
    """
    orig_h, orig_w = image.shape[:2]
    max_dim = max(orig_h, orig_w)
    scale = 1.0
    seg_img = image

    if max_dim > 2000:
        scale = 2000.0 / max_dim
        seg_w = max(1, int(round(orig_w * scale)))
        seg_h = max(1, int(round(orig_h * scale)))
        seg_img = cv2.resize(image, (seg_w, seg_h), interpolation=cv2.INTER_AREA)

    h, w = seg_img.shape[:2]
    sx = int(np.clip(round(seed_x * scale), 0, w - 1))
    sy = int(np.clip(round(seed_y * scale), 0, h - 1))

    eff_low, eff_high = _resolve_canny_from_sensitivity(30, 115, sensitivity, None, None)
    edges_closed = _build_color_aware_edges(seg_img, eff_low, eff_high, seal_iterations=1)

    # Flood fill starting from seed point on inverted edge map
    fill_mask = np.zeros((h + 2, w + 2), np.uint8)
    inv_edges = cv2.bitwise_not(edges_closed)

    try:
        cv2.floodFill(inv_edges, fill_mask, (sx, sy), 128, flags=4 | (255 << 8) | cv2.FLOODFILL_MASK_ONLY)
    except Exception as e:
        print(f"Flood fill error: {e}")
        return None

    # Extract filled component
    segmented = fill_mask[1:h+1, 1:w+1]
    cnts, _ = cv2.findContours(segmented, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)

    if not cnts:
        return None

    largest_cnt = max(cnts, key=cv2.contourArea)
    if cv2.contourArea(largest_cnt) < 100 * (scale ** 2):
        return None

    eps_factor = 0.011 - (float(np.clip(detail_level, 0.0, 1.0)) * 0.009) if detail_level is not None else 0.0055
    perimeter = cv2.arcLength(largest_cnt, True)
    epsilon = max(1.5, eps_factor * perimeter)
    approx = cv2.approxPolyDP(largest_cnt, epsilon, True)

    inv_scale = 1.0 / scale
    points = [
        {
            "x": min(orig_w, max(0, int(round(pt[0][0] * inv_scale)))),
            "y": min(orig_h, max(0, int(round(pt[0][1] * inv_scale)))),
        }
        for pt in approx
    ]

    return {
        "id": f"ai_pt_{seed_x}_{seed_y}",
        "name": "",
        "type": "poly",
        "points": points,
        "confidence": 0.94,
        "source": "ai",
        "verified": False
    }
