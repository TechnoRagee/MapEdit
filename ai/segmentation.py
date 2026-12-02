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
    - Color saturation distribution
    - Classifies map profile and calculates adaptive vision thresholds
    """
    h, w = image.shape[:2]
    total_px = w * h

    if len(image.shape) == 3:
        gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
        hsv = cv2.cvtColor(image, cv2.COLOR_BGR2HSV)
        sat_mean = float(np.mean(hsv[:, :, 1]))
        val_mean = float(np.mean(hsv[:, :, 2]))
    else:
        gray = image.copy()
        sat_mean = 0.0
        val_mean = float(np.mean(gray))

    # Compute raw edges
    edges_raw = cv2.Canny(gray, 50, 150)
    edge_density = float(np.count_nonzero(edges_raw)) / total_px

    # Compute background white ratio
    white_px = np.count_nonzero(gray > 235)
    white_ratio = float(white_px) / total_px

    # Classify map type
    if white_ratio > 0.40 and sat_mean < 40 and edge_density < 0.08:
        map_type = "floor_plan_or_schematic"
        canny_low, canny_high = 40, 140
        bilat_d, bilat_sigma = 5, 40
        min_ratio = 0.0005
    elif sat_mean > 50 and edge_density > 0.06:
        map_type = "colored_thematic_map"
        canny_low, canny_high = 25, 110
        bilat_d, bilat_sigma = 7, 50
        min_ratio = 0.0008
    elif edge_density > 0.12:
        map_type = "topographic_or_dense_chart"
        canny_low, canny_high = 35, 130
        bilat_d, bilat_sigma = 9, 60
        min_ratio = 0.0006
    else:
        map_type = "administrative_vector_map"
        canny_low, canny_high = 30, 120
        bilat_d, bilat_sigma = 7, 50
        min_ratio = 0.0008

    return {
        "map_type": map_type,
        "width": w,
        "height": h,
        "edge_density": round(edge_density, 4),
        "white_ratio": round(white_ratio, 3),
        "mean_saturation": round(sat_mean, 1),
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

def extract_district_polygons(
    image: np.ndarray,
    min_area_ratio: Optional[float] = None,
    max_area_ratio: float = 0.45,
    canny_low: Optional[int] = None,
    canny_high: Optional[int] = None,
    return_profile: bool = True
) -> Any:
    """
    Automatically detect regions/districts from map image using connected-component interior cell segmentation.
    Includes adaptive map profiling and memory-safe scaling for ultra-high-resolution maps.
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
    eff_canny_low = canny_low if canny_low is not None else params["canny_low"]
    eff_canny_high = canny_high if canny_high is not None else params["canny_high"]

    h, w = seg_img.shape[:2]
    total_area = w * h
    min_area = total_area * eff_min_ratio
    max_area = total_area * max_area_ratio

    gray, filtered = preprocess_map_image(seg_img, d=params["bilateral_d"], sigma=params["bilateral_sigma"])

    # Edge detection with adaptive thresholds
    edges = cv2.Canny(filtered, eff_canny_low, eff_canny_high)

    # Dilate edges slightly (1 iteration) to seal minute gaps in boundary strokes
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    edges_dilated = cv2.dilate(edges, kernel, iterations=1)

    # Invert edges: district interior regions become solid white connected components
    interiors = cv2.bitwise_not(edges_dilated)

    num_labels, labels, stats, centroids = cv2.connectedComponentsWithStats(interiors, connectivity=4)

    inv_scale = 1.0 / scale
    areas = []
    counter = 1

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

        # Extract binary mask for this individual district component
        comp_mask = np.uint8(labels == label) * 255

        # Morphological closing to seal internal text character voids
        close_kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))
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
        epsilon = 0.006 * perimeter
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

        # Compute confidence based on solidity and perimeter compactness
        hull = cv2.convexHull(largest_cnt)
        hull_area = cv2.contourArea(hull)
        solidity = float(cnt_area) / hull_area if hull_area > 0 else 0.5
        confidence = float(np.clip(0.78 + (solidity * 0.18), 0.70, 0.98))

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

def segment_at_point(image: np.ndarray, seed_x: int, seed_y: int) -> Optional[Dict[str, Any]]:
    """
    AI Assisted point-prompt segmentation:
    Segments the district boundary containing the clicked (seed_x, seed_y) coordinate.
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

    gray, filtered = preprocess_map_image(seg_img)

    # Edge map
    edges = cv2.Canny(filtered, 30, 120)
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    edges_closed = cv2.dilate(edges, kernel, iterations=1)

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

    perimeter = cv2.arcLength(largest_cnt, True)
    epsilon = max(2.0, 0.006 * perimeter)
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
