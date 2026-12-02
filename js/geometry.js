/**
 * geometry.js — Mathematical and geometric utilities for the AI Image Map Editor
 * Conforms to rules:
 * - Store geometry using original image pixel coordinates
 * - Polygon requires >= 3 valid points
 * - Remove duplicate consecutive points
 * - Reject non-finite coordinates
 * - Check image bounds and detect self-intersection
 */

export const Geometry = {
  /**
   * Convert screen (canvas) coordinates to original image coordinates
   */
  screenToImage(screenX, screenY, viewport) {
    const { panX, panY, zoom } = viewport;
    const imgX = (screenX - panX) / zoom;
    const imgY = (screenY - panY) / zoom;
    return {
      x: Math.round(imgX),
      y: Math.round(imgY)
    };
  },

  /**
   * Convert original image coordinates to screen (canvas) coordinates
   */
  imageToScreen(imgX, imgY, viewport) {
    const { panX, panY, zoom } = viewport;
    return {
      x: imgX * zoom + panX,
      y: imgY * zoom + panY
    };
  },

  /**
   * Calculate Euclidean distance between two points
   */
  distance(p1, p2) {
    const dx = p1.x - p2.x;
    const dy = p1.y - p2.y;
    return Math.sqrt(dx * dx + dy * dy);
  },

  /**
   * Distance from point p to line segment (a, b)
   */
  distanceToSegment(p, a, b) {
    const l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
    if (l2 === 0) return this.distance(p, a);
    let t = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l2;
    t = Math.max(0, Math.min(1, t));
    const proj = {
      x: a.x + t * (b.x - a.x),
      y: a.y + t * (b.y - a.y)
    };
    return this.distance(p, proj);
  },

  /**
   * Ray casting algorithm for point-in-polygon
   * @param {{x: number, y: number}} point
   * @param {Array<{x: number, y: number}>} points
   */
  isPointInPolygon(point, points) {
    if (!points || points.length < 3) return false;
    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const xi = points[i].x, yi = points[i].y;
      const xj = points[j].x, yj = points[j].y;
      const intersect = ((yi > point.y) !== (yj > point.y)) &&
        (point.x < ((xj - xi) * (point.y - yi)) / (yj - yi) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  },

  /**
   * Check if point is inside rectangle
   */
  isPointInRect(point, rect) {
    const minX = Math.min(rect.x1, rect.x2);
    const maxX = Math.max(rect.x1, rect.x2);
    const minY = Math.min(rect.y1, rect.y2);
    const maxY = Math.max(rect.y1, rect.y2);
    return point.x >= minX && point.x <= maxX && point.y >= minY && point.y <= maxY;
  },

  /**
   * Check if point is inside circle
   */
  isPointInCircle(point, circle) {
    return this.distance(point, { x: circle.cx, y: circle.cy }) <= circle.r;
  },

  /**
   * Hit test a point against any area (in image coordinates)
   */
  hitTestArea(point, area) {
    if (!area) return false;
    if (area.type === 'poly') {
      return this.isPointInPolygon(point, area.points);
    } else if (area.type === 'rect') {
      return this.isPointInRect(point, area.rect);
    } else if (area.type === 'circle') {
      return this.isPointInCircle(point, area.circle);
    }
    return false;
  },

  /**
   * Find vertex index near point within tolerance (tolerance given in screen pixels)
   */
  hitTestVertex(screenPoint, vertices, viewport, tolerancePx = 8) {
    if (!vertices || vertices.length === 0) return -1;
    for (let i = 0; i < vertices.length; i++) {
      const screenV = this.imageToScreen(vertices[i].x, vertices[i].y, viewport);
      if (this.distance(screenPoint, screenV) <= tolerancePx) {
        return i;
      }
    }
    return -1;
  },

  /**
   * Find handle index for rectangle corners or center
   */
  hitTestRectHandles(screenPoint, rect, viewport, tolerancePx = 8) {
    if (!rect) return null;
    const corners = [
      { name: 'nw', x: Math.min(rect.x1, rect.x2), y: Math.min(rect.y1, rect.y2) },
      { name: 'ne', x: Math.max(rect.x1, rect.x2), y: Math.min(rect.y1, rect.y2) },
      { name: 'se', x: Math.max(rect.x1, rect.x2), y: Math.max(rect.y1, rect.y2) },
      { name: 'sw', x: Math.min(rect.x1, rect.x2), y: Math.max(rect.y1, rect.y2) }
    ];
    for (const corner of corners) {
      const screenCorner = this.imageToScreen(corner.x, corner.y, viewport);
      if (this.distance(screenPoint, screenCorner) <= tolerancePx) {
        return corner.name;
      }
    }
    return null;
  },

  /**
   * Hit test circle radius handle
   */
  hitTestCircleHandle(screenPoint, circle, viewport, tolerancePx = 8) {
    if (!circle) return false;
    // Radius handle positioned at (cx + r, cy)
    const handleScreen = this.imageToScreen(circle.cx + circle.r, circle.cy, viewport);
    return this.distance(screenPoint, handleScreen) <= tolerancePx;
  },

  /**
   * Check if two line segments (p1, p2) and (p3, p4) intersect
   */
  segmentsIntersect(p1, p2, p3, p4) {
    function ccw(a, b, c) {
      return (c.y - a.y) * (b.x - a.x) > (b.y - a.y) * (c.x - a.x);
    }
    // Strict intersection (excluding shared endpoints)
    if ((p1.x === p3.x && p1.y === p3.y) || (p1.x === p4.x && p1.y === p4.y) ||
        (p2.x === p3.x && p2.y === p3.y) || (p2.x === p4.x && p2.y === p4.y)) {
      return false;
    }
    return (ccw(p1, p3, p4) !== ccw(p2, p3, p4)) && (ccw(p1, p2, p3) !== ccw(p1, p2, p4));
  },

  /**
   * Detect if a polygon has self-intersecting segments
   */
  isSelfIntersecting(points) {
    if (!points || points.length < 4) return false;
    const n = points.length;
    for (let i = 0; i < n; i++) {
      const p1 = points[i];
      const p2 = points[(i + 1) % n];
      for (let j = i + 1; j < n; j++) {
        // Adjacent edges share a vertex, skip
        if (Math.abs(i - j) <= 1 || (i === 0 && j === n - 1)) continue;
        const p3 = points[j];
        const p4 = points[(j + 1) % n];
        if (this.segmentsIntersect(p1, p2, p3, p4)) {
          return true;
        }
      }
    }
    return false;
  },

  /**
   * Remove consecutive duplicate points
   */
  deduplicatePoints(points) {
    if (!points || points.length === 0) return [];
    const result = [points[0]];
    for (let i = 1; i < points.length; i++) {
      const prev = result[result.length - 1];
      const curr = points[i];
      if (prev.x !== curr.x || prev.y !== curr.y) {
        result.push(curr);
      }
    }
    // Check if last is duplicate of first
    if (result.length > 1) {
      const first = result[0];
      const last = result[result.length - 1];
      if (first.x === last.x && first.y === last.y) {
        result.pop();
      }
    }
    return result;
  },

  /**
   * Validate polygon points
   */
  validatePolygon(points, imageWidth, imageHeight) {
    const errors = [];
    if (!points || !Array.isArray(points)) {
      return { valid: false, errors: ['Invalid points array'], points: [] };
    }

    // Filter finite numbers
    const clean = [];
    for (const pt of points) {
      if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) {
        errors.push(`Non-finite coordinates detected: (${pt.x}, ${pt.y})`);
      } else {
        clean.push({ x: Math.round(pt.x), y: Math.round(pt.y) });
      }
    }

    const deduped = this.deduplicatePoints(clean);

    if (deduped.length < 3) {
      errors.push('Polygon requires at least 3 valid points.');
    }

    // Check bounds
    if (imageWidth && imageHeight) {
      const outOfBounds = deduped.some(p => p.x < 0 || p.x > imageWidth || p.y < 0 || p.y > imageHeight);
      if (outOfBounds) {
        errors.push('Warning: Polygon has vertices outside image bounds.');
      }
    }

    if (this.isSelfIntersecting(deduped)) {
      errors.push('Warning: Polygon is self-intersecting.');
    }

    return {
      valid: errors.filter(e => !e.startsWith('Warning')).length === 0,
      errors,
      points: deduped
    };
  },

  /**
   * Calculate polygon area using Shoelace formula
   */
  calculatePolygonArea(points) {
    if (!points || points.length < 3) return 0;
    let area = 0;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      area += (points[j].x + points[i].x) * (points[j].y - points[i].y);
    }
    return Math.abs(area / 2);
  },

  /**
   * Ramer-Douglas-Peucker (RDP) algorithm for polygon simplification
   */
  simplifyPolygon(points, epsilon = 2.5) {
    if (!points || points.length <= 2) return points ? [...points] : [];

    // Find the point with maximum distance from segment between first and last
    let maxDist = 0;
    let maxIndex = 0;
    const first = points[0];
    const last = points[points.length - 1];

    for (let i = 1; i < points.length - 1; i++) {
      const d = this.distanceToSegment(points[i], first, last);
      if (d > maxDist) {
        maxDist = d;
        maxIndex = i;
      }
    }

    // If max distance is greater than epsilon, recursively simplify
    if (maxDist > epsilon) {
      const left = this.simplifyPolygon(points.slice(0, maxIndex + 1), epsilon);
      const right = this.simplifyPolygon(points.slice(maxIndex), epsilon);
      return left.slice(0, left.length - 1).concat(right);
    } else {
      return [first, last];
    }
  },

  /**
   * Format HTML <area> coords string
   */
  formatCoords(area) {
    if (!area) return '';
    if (area.type === 'poly') {
      const pts = area.points || [];
      return pts.map(p => `${Math.round(p.x)},${Math.round(p.y)}`).join(',');
    } else if (area.type === 'rect') {
      const r = area.rect || { x1: 0, y1: 0, x2: 0, y2: 0 };
      const x1 = Math.round(Math.min(r.x1, r.x2));
      const y1 = Math.round(Math.min(r.y1, r.y2));
      const x2 = Math.round(Math.max(r.x1, r.x2));
      const y2 = Math.round(Math.max(r.y1, r.y2));
      return `${x1},${y1},${x2},${y2}`;
    } else if (area.type === 'circle') {
      const c = area.circle || { cx: 0, cy: 0, r: 0 };
      return `${Math.round(c.cx)},${Math.round(c.cy)},${Math.round(c.r)}`;
    }
    return '';
  },

  /**
   * Normalize rectangle
   */
  normalizeRect(x1, y1, x2, y2) {
    return {
      x1: Math.min(x1, x2),
      y1: Math.min(y1, y2),
      x2: Math.max(x1, x2),
      y2: Math.max(y1, y2)
    };
  },

  /**
   * Get bounding box of points array
   */
  getBounds(points) {
    if (!points || points.length === 0) {
      return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 };
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of points) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
  },

  /**
   * Compute exact intersection point between two line segments (p1, p2) and (p3, p4)
   * Returns null if they do not intersect strictly in their interiors.
   */
  segmentIntersectionPoint(p1, p2, p3, p4) {
    const denom = (p1.x - p2.x) * (p3.y - p4.y) - (p1.y - p2.y) * (p3.x - p4.x);
    if (Math.abs(denom) < 1e-9) return null;

    const t = ((p1.x - p3.x) * (p3.y - p4.y) - (p1.y - p3.y) * (p3.x - p4.x)) / denom;
    const u = -((p1.x - p2.x) * (p1.y - p3.y) - (p1.y - p2.y) * (p1.x - p3.x)) / denom;

    if (t > 1e-5 && t < 1 - 1e-5 && u > 1e-5 && u < 1 - 1e-5) {
      return {
        x: p1.x + t * (p2.x - p1.x),
        y: p1.y + t * (p2.y - p1.y)
      };
    }
    return null;
  },

  /**
   * Find all self-intersections in a polygon
   * @returns {Array<{segIndexA: number, segIndexB: number, point: {x: number, y: number}}>}
   */
  findSelfIntersections(points) {
    if (!points || points.length < 4) return [];
    const intersections = [];
    const n = points.length;
    for (let i = 0; i < n; i++) {
      const p1 = points[i];
      const p2 = points[(i + 1) % n];
      for (let j = i + 1; j < n; j++) {
        // Skip adjacent edges
        if (Math.abs(i - j) <= 1 || (i === 0 && j === n - 1)) continue;
        const p3 = points[j];
        const p4 = points[(j + 1) % n];
        const pt = this.segmentIntersectionPoint(p1, p2, p3, p4);
        if (pt) {
          intersections.push({
            segIndexA: i,
            segIndexB: j,
            point: { x: Math.round(pt.x), y: Math.round(pt.y) }
          });
        }
      }
    }
    return intersections;
  },

  /**
   * Automatically repair self-intersecting polygons (resolves bowties and crossing loops)
   * @param {Array<{x: number, y: number}>} points
   * @returns {Array<{x: number, y: number}>} Repaired simple polygon points
   */
  repairSelfIntersection(points) {
    if (!points || points.length < 4) return points ? [...points] : [];
    let current = this.deduplicatePoints(points);
    let iterations = 25;

    // Iterative 2-opt untangling
    while (iterations-- > 0) {
      const inters = this.findSelfIntersections(current);
      if (inters.length === 0) break;

      const { segIndexA: i, segIndexB: j } = inters[0];
      // 2-opt flip: reverse vertices between i+1 and j
      const candidate = current.slice(0, i + 1)
        .concat(current.slice(i + 1, j + 1).reverse())
        .concat(current.slice(j + 1));
      
      const candidateDeduped = this.deduplicatePoints(candidate);
      if (this.findSelfIntersections(candidateDeduped).length < inters.length) {
        current = candidateDeduped;
      } else {
        // Cut at intersection point into two loops and pick the larger loop
        const { segIndexA, segIndexB, point: I } = inters[0];
        const loop1 = this.deduplicatePoints(current.slice(0, segIndexA + 1).concat([I]).concat(current.slice(segIndexB + 1)));
        const loop2 = this.deduplicatePoints([I].concat(current.slice(segIndexA + 1, segIndexB + 1)));
        const a1 = this.calculatePolygonArea(loop1);
        const a2 = this.calculatePolygonArea(loop2);
        current = (a1 >= a2 && loop1.length >= 3) ? loop1 : (loop2.length >= 3 ? loop2 : loop1);
        break;
      }
    }

    // Final safety check
    if (this.isSelfIntersecting(current)) {
      const inters = this.findSelfIntersections(current);
      if (inters.length > 0) {
        const { segIndexA, segIndexB, point: I } = inters[0];
        const loop1 = this.deduplicatePoints(current.slice(0, segIndexA + 1).concat([I]).concat(current.slice(segIndexB + 1)));
        const loop2 = this.deduplicatePoints([I].concat(current.slice(segIndexA + 1, segIndexB + 1)));
        const a1 = this.calculatePolygonArea(loop1);
        const a2 = this.calculatePolygonArea(loop2);
        current = (a1 >= a2 && loop1.length >= 3) ? loop1 : (loop2.length >= 3 ? loop2 : loop1);
      }
    }

    return this.deduplicatePoints(current);
  },

  /**
   * Enforce consistent vertex winding order (clockwise by default in screen coordinates)
   * @param {Array<{x: number, y: number}>} points
   * @param {boolean} clockwise
   */
  normalizeWinding(points, clockwise = true) {
    if (!points || points.length < 3) return points ? [...points] : [];
    let signedArea = 0;
    const n = points.length;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      signedArea += (points[j].x * points[i].y - points[i].x * points[j].y);
    }
    const isClockwise = signedArea > 0;
    if (clockwise !== isClockwise) {
      return [...points].reverse();
    }
    return [...points];
  },

  /**
   * Detect sliver artifacts (extremely thin or tiny polygons)
   */
  detectSliver(points, minArea = 25, maxPerimeterAreaRatio = 120) {
    if (!points || points.length < 3) {
      return { isSliver: true, reason: 'Too few vertices', area: 0, perimeter: 0, ratio: 0 };
    }
    const area = this.calculatePolygonArea(points);
    let perimeter = 0;
    const n = points.length;
    for (let i = 0; i < n; i++) {
      perimeter += this.distance(points[i], points[(i + 1) % n]);
    }
    if (area < minArea) {
      return { isSliver: true, reason: 'Area too small', area: Math.round(area), perimeter: Math.round(perimeter), ratio: Infinity };
    }
    const ratio = (perimeter * perimeter) / (area || 1);
    if (ratio > maxPerimeterAreaRatio) {
      return {
        isSliver: true,
        reason: 'High perimeter-to-area ratio (sliver)',
        area: Math.round(area),
        perimeter: Math.round(perimeter),
        ratio: Math.round(ratio)
      };
    }
    return {
      isSliver: false,
      area: Math.round(area),
      perimeter: Math.round(perimeter),
      ratio: Math.round(ratio)
    };
  },

  /**
   * Compute overlap area and IoU between two polygons
   */
  computeOverlap(polyA, polyB) {
    if (!polyA || polyA.length < 3 || !polyB || polyB.length < 3) {
      return { overlapArea: 0, iou: 0, intersects: false };
    }
    const bbA = this.getBounds(polyA);
    const bbB = this.getBounds(polyB);

    // Fast bounding box intersection test
    const intMinX = Math.max(bbA.minX, bbB.minX);
    const intMaxX = Math.min(bbA.maxX, bbB.maxX);
    const intMinY = Math.max(bbA.minY, bbB.minY);
    const intMaxY = Math.min(bbA.maxY, bbB.maxY);

    if (intMinX >= intMaxX || intMinY >= intMaxY) {
      return { overlapArea: 0, iou: 0, intersects: false };
    }

    const boxWidth = intMaxX - intMinX;
    const boxHeight = intMaxY - intMinY;
    const stepX = Math.max(2, Math.floor(boxWidth / 30));
    const stepY = Math.max(2, Math.floor(boxHeight / 30));

    let sampleCountBoth = 0;
    let totalSamples = 0;

    for (let x = intMinX + stepX / 2; x <= intMaxX; x += stepX) {
      for (let y = intMinY + stepY / 2; y <= intMaxY; y += stepY) {
        totalSamples++;
        const pt = { x, y };
        if (this.isPointInPolygon(pt, polyA) && this.isPointInPolygon(pt, polyB)) {
          sampleCountBoth++;
        }
      }
    }

    const boxArea = boxWidth * boxHeight;
    const overlapArea = totalSamples > 0 ? (sampleCountBoth / totalSamples) * boxArea : 0;
    const areaA = this.calculatePolygonArea(polyA);
    const areaB = this.calculatePolygonArea(polyB);
    const unionArea = Math.max(1, areaA + areaB - overlapArea);
    const iou = overlapArea / unionArea;

    return {
      overlapArea: Math.round(overlapArea),
      iou: parseFloat(iou.toFixed(3)),
      intersects: overlapArea > 0
    };
  },

  /**
   * Merge two adjacent or overlapping polygons into a single unified polygon boundary
   */
  mergePolygons(polyA, polyB) {
    if (!polyA || polyA.length < 3) return polyB ? [...polyB] : [];
    if (!polyB || polyB.length < 3) return polyA ? [...polyA] : [];

    // Check if polyA completely contains polyB
    const bInsideA = polyB.every(p => this.isPointInPolygon(p, polyA));
    if (bInsideA) return [...polyA];

    // Check if polyB completely contains polyA
    const aInsideB = polyA.every(p => this.isPointInPolygon(p, polyB));
    if (aInsideB) return [...polyB];

    // Prepare oriented edges
    const normA = this.normalizeWinding(this.deduplicatePoints(polyA), true);
    const normB = this.normalizeWinding(this.deduplicatePoints(polyB), true);

    // Collect all vertices of A outside B, and all vertices of B outside A
    const outerA = normA.filter(p => !this.isPointInPolygon(p, normB));
    const outerB = normB.filter(p => !this.isPointInPolygon(p, normA));

    // Also collect intersection points
    const interPoints = [];
    const nA = normA.length;
    const nB = normB.length;
    for (let i = 0; i < nA; i++) {
      const a1 = normA[i];
      const a2 = normA[(i + 1) % nA];
      for (let j = 0; j < nB; j++) {
        const b1 = normB[j];
        const b2 = normB[(j + 1) % nB];
        const ip = this.segmentIntersectionPoint(a1, a2, b1, b2);
        if (ip) {
          interPoints.push({ x: Math.round(ip.x), y: Math.round(ip.y) });
        }
      }
    }

    const allOuter = [...outerA, ...outerB, ...interPoints];
    if (allOuter.length < 3) {
      return normA.length >= normB.length ? normA : normB;
    }

    // Compute centroid and radial sort around centroid
    const center = allOuter.reduce((acc, p) => ({ x: acc.x + p.x / allOuter.length, y: acc.y + p.y / allOuter.length }), { x: 0, y: 0 });
    const sorted = [...allOuter].sort((p1, p2) => {
      const a1 = Math.atan2(p1.y - center.y, p1.x - center.x);
      const a2 = Math.atan2(p2.y - center.y, p2.x - center.x);
      return a1 - a2;
    });

    const merged = this.simplifyPolygon(this.deduplicatePoints(sorted), 2.0);
    return merged.length >= 3 ? merged : normA;
  }
};

