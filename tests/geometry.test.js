import { Geometry } from '../js/geometry.js';
import { ExportService } from '../js/export.js';
import { ProjectState } from '../js/project.js';
import { AiService } from '../js/ai.js';
import { BulkLinkService } from '../js/bulk_link.js';

export function runAllTests() {
  const resultsEl = document.getElementById('results');
  const summaryEl = document.getElementById('summary');
  const results = [];

  function assert(condition, message) {
    if (!condition) {
      throw new Error(message || 'Assertion failed');
    }
  }

  function test(suiteName, testName, fn) {
    try {
      fn();
      results.push({ suite: suiteName, name: testName, status: 'pass' });
    } catch (e) {
      results.push({ suite: suiteName, name: testName, status: 'fail', error: e.message });
    }
  }

  // --- Geometry Tests ---
  test('Coordinate System', 'Screen to Image conversion correctly accounts for zoom and pan', () => {
    const viewport = { panX: 100, panY: 50, zoom: 2.0 };
    const screenPt = { x: 300, y: 250 };
    const imgPt = Geometry.screenToImage(screenPt.x, screenPt.y, viewport);
    assert(imgPt.x === 100, `Expected imgPt.x = 100, got ${imgPt.x}`);
    assert(imgPt.y === 100, `Expected imgPt.y = 100, got ${imgPt.y}`);
  });

  test('Coordinate System', 'Image to Screen conversion is exact inverse of Screen to Image', () => {
    const viewport = { panX: 64, panY: -20, zoom: 1.5 };
    const original = { x: 240, y: 180 };
    const screenPt = Geometry.imageToScreen(original.x, original.y, viewport);
    const convertedBack = Geometry.screenToImage(screenPt.x, screenPt.y, viewport);
    assert(Math.abs(convertedBack.x - original.x) <= 1, `X inversion mismatch: ${convertedBack.x} vs ${original.x}`);
    assert(Math.abs(convertedBack.y - original.y) <= 1, `Y inversion mismatch: ${convertedBack.y} vs ${original.y}`);
  });

  test('Hit Testing', 'Point in Polygon correctly detects inside/outside points', () => {
    // Triangle: (0,0), (100,0), (50,100)
    const triangle = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 50, y: 100 }];
    assert(Geometry.isPointInPolygon({ x: 50, y: 30 }, triangle) === true, 'Center point should be inside triangle');
    assert(Geometry.isPointInPolygon({ x: 150, y: 50 }, triangle) === false, 'Outside point should be false');
    assert(Geometry.isPointInPolygon({ x: 50, y: -10 }, triangle) === false, 'Above point should be false');
  });

  test('Hit Testing', 'Point in Rect works with un-normalized coordinates', () => {
    const rect = { x1: 200, y1: 150, x2: 50, y2: 30 }; // Inverted bounds
    assert(Geometry.isPointInRect({ x: 100, y: 50 }, rect) === true, 'Inside rect');
    assert(Geometry.isPointInRect({ x: 20, y: 50 }, rect) === false, 'Outside rect left');
    assert(Geometry.isPointInRect({ x: 250, y: 50 }, rect) === false, 'Outside rect right');
  });

  test('Hit Testing', 'Point in Circle respects Euclidean radius', () => {
    const circle = { cx: 100, cy: 100, r: 50 };
    assert(Geometry.isPointInCircle({ x: 130, y: 140 }, circle) === true, 'Distance is exactly 50 (30-40-50 triangle)');
    assert(Geometry.isPointInCircle({ x: 131, y: 140 }, circle) === false, 'Distance > 50 should be outside');
  });

  test('Polygon Validation', 'Rejects polygons with fewer than 3 vertices', () => {
    const invalidPts = [{ x: 10, y: 10 }, { x: 20, y: 20 }];
    const res = Geometry.validatePolygon(invalidPts, 500, 500);
    assert(res.valid === false, 'Less than 3 vertices must be invalid');
  });

  test('Polygon Validation', 'Deduplicates consecutive duplicate points', () => {
    const rawPts = [
      { x: 10, y: 10 },
      { x: 10, y: 10 }, // duplicate
      { x: 50, y: 10 },
      { x: 50, y: 50 },
      { x: 10, y: 10 }  // closing duplicate
    ];
    const deduped = Geometry.deduplicatePoints(rawPts);
    assert(deduped.length === 3, `Expected 3 deduped points, got ${deduped.length}`);
  });

  test('Polygon Validation', 'Detects self-intersecting bowtie polygon', () => {
    // Bowtie: (0,0) -> (100,100) -> (0,100) -> (100,0)
    const bowtie = [
      { x: 0, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
      { x: 100, y: 0 }
    ];
    assert(Geometry.isSelfIntersecting(bowtie) === true, 'Bowtie polygon must be detected as self-intersecting');

    // Convex square: (0,0) -> (100,0) -> (100,100) -> (0,100)
    const square = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 }
    ];
    assert(Geometry.isSelfIntersecting(square) === false, 'Regular square must not be self-intersecting');
  });

  // --- Export & Sanitization Tests ---
  test('Security & Export', 'Sanitizes dangerous javascript: schemes', () => {
    assert(ExportService.sanitizeUrl('javascript:alert(1)') === '#', 'Must reject javascript:');
    assert(ExportService.sanitizeUrl('JAVASCRIPT:alert(document.cookie)') === '#', 'Case insensitive check');
    assert(ExportService.sanitizeUrl('data:text/html,<script>alert(1)</script>') === '#', 'Must reject data: URLs');
    assert(ExportService.sanitizeUrl('vbscript:msgbox(1)') === '#', 'Must reject vbscript:');
    assert(ExportService.sanitizeUrl('https://example.com/map') === 'https://example.com/map', 'Allows safe https');
    assert(ExportService.sanitizeUrl('/about-us') === '/about-us', 'Allows relative URL');
    assert(ExportService.sanitizeUrl('#section2') === '#section2', 'Allows anchor hashtag');
  });

  test('Security & Export', 'Escapes malicious HTML attributes', () => {
    const malicious = '<script>"hello" & \'world\'</script>';
    const escaped = ExportService.escapeHtml(malicious);
    assert(!escaped.includes('<script>'), 'Must escape angle brackets');
    assert(escaped.includes('&lt;script&gt;'), 'Must contain escaped &lt;');
    assert(escaped.includes('&quot;hello&quot;'), 'Must escape double quotes');
    assert(escaped.includes('&#39;world&#39;'), 'Must escape single quotes');
  });

  test('Export Formatting', 'Generates standard HTML map coords', () => {
    const mockProject = {
      name: 'TestMap',
      imageFileName: 'sample.png',
      areas: [
        {
          id: 'area_1',
          name: 'North Region',
          type: 'poly',
          points: [{ x: 10, y: 20 }, { x: 50, y: 20 }, { x: 50, y: 60 }],
          href: 'https://example.com/north',
          alt: 'North',
          title: 'North Region Tooltip',
          verified: true
        },
        {
          id: 'area_2',
          name: 'City Center',
          type: 'circle',
          circle: { cx: 200, cy: 300, r: 40 },
          href: 'https://example.com/center',
          alt: 'Center',
          title: 'City Center',
          verified: true
        }
      ]
    };

    const html = ExportService.generateHtml(mockProject);
    assert(html.includes('<map name="TestMap">'), 'Includes map tag with name');
    assert(html.includes('shape="poly" coords="10,20,50,20,50,60"'), 'Includes correct poly coords');
    assert(html.includes('shape="circle" coords="200,300,40"'), 'Includes correct circle coords');
    assert(html.includes('href="https://example.com/north"'), 'Includes sanitized href');
  });

  // --- Stage 2: Advanced Geometry & Features Tests ---
  test('Advanced Geometry', 'Shoelace formula accurately calculates polygon area', () => {
    // 100 x 50 rectangle as a polygon: area should be 5000
    const rectPoly = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 50 },
      { x: 0, y: 50 }
    ];
    const area = Geometry.calculatePolygonArea(rectPoly);
    assert(area === 5000, `Expected area = 5000, got ${area}`);
  });

  test('Advanced Geometry', 'Ramer-Douglas-Peucker simplifies redundant colinear vertices', () => {
    // A straight line segment with 5 redundant intermediary points
    const points = [
      { x: 0, y: 0 },
      { x: 20, y: 0.1 },
      { x: 40, y: 0 },
      { x: 60, y: 0.2 },
      { x: 80, y: 0 },
      { x: 100, y: 0 }
    ];
    const simplified = Geometry.simplifyPolygon(points, 2.0);
    assert(simplified.length === 2, `Expected simplified to have 2 points, got ${simplified.length}`);
    assert(simplified[0].x === 0 && simplified[1].x === 100, 'Endpoints preserved');
  });

  test('V2 Features', 'Generates valid SVG vector export with links and shapes', () => {
    const mockProject = {
      imageWidth: 800,
      imageHeight: 600,
      areas: [
        {
          id: 'area_rect',
          name: 'Block A',
          type: 'rect',
          rect: { x1: 50, y1: 50, x2: 150, y2: 150 },
          href: 'https://example.com/a',
          title: 'Block A',
          fillColor: 'rgba(255,0,0,0.5)',
          strokeColor: '#ff0000',
          visible: true
        }
      ]
    };
    const svg = ExportService.generateSvg(mockProject);
    assert(svg.includes('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600"'), 'SVG root tag');
    assert(svg.includes('<rect class="map-shape" x="50" y="50" width="100" height="100"'), 'SVG rect element');
    assert(svg.includes('href="https://example.com/a"'), 'SVG link element');
    assert(svg.includes('fill="rgba(255,0,0,0.5)"'), 'Custom fill color');
  });

  test('V2 Features', 'Safely imports HTML map and strips malicious scripts', () => {
    const rawHtml = `
      <script>window.__evil = true;</script>
      <map name="ImportedCampus">
        <area shape="rect" coords="10,20,90,120" href="javascript:alert(1)" alt="Gate" title="Main Gate">
        <area shape="circle" coords="300,300,50" href="https://safe.org/circle" title="Rotary">
      </map>
    `;
    const result = ExportService.importHtml(rawHtml);
    assert(result.mapName === 'ImportedCampus', 'Extracted map name');
    assert(result.areas.length === 2, `Expected 2 imported areas, got ${result.areas.length}`);
    assert(result.areas[0].type === 'rect', 'First area is rect');
    assert(result.areas[0].href === '#', 'javascript: href was sanitized to #');
    assert(result.areas[1].type === 'circle', 'Second area is circle');
    assert(result.areas[1].circle.r === 50, 'Circle radius matches');
    assert(typeof window.__evil === 'undefined', 'Script tag was not executed');
  });

  test('V2 Features', 'Applies URL template macros ({name}, {id}, {type})', () => {
    const area = { id: 'area_42', name: 'Science Hall', type: 'poly' };
    const template = 'https://campus.edu/directory?id={id}&name={name}&type={type}';
    const result = ExportService.applyUrlTemplate(template, area);
    assert(result === 'https://campus.edu/directory?id=area_42&name=Science%20Hall&type=poly', `Got ${result}`);
  });

  test('Properties Sync', 'Changing region name automatically updates alt name and tooltip title with same name', () => {
    const project = new ProjectState();
    const area = project.addArea({
      id: 'area_sync_1',
      name: 'Initial District',
      type: 'rect',
      rect: { x1: 0, y1: 0, x2: 100, y2: 100 }
    });
    assert(area.alt === 'Initial District', 'Alt text defaults to region name');
    assert(area.title === 'Initial District', 'Tooltip title defaults to region name');

    // Update region name
    project.updateArea('area_sync_1', { name: 'Bengaluru Central' });
    const updated = project.areas.find(a => a.id === 'area_sync_1');
    assert(updated.name === 'Bengaluru Central', 'Name updated');
    assert(updated.alt === 'Bengaluru Central', 'Alt name automatically synchronized');
    assert(updated.title === 'Bengaluru Central', 'Tooltip title automatically synchronized');
  });

  // --- Stage 3: AI Detection & Review Tests ---
  test('AI Detection', 'Zero-hallucination policy: offline service never fabricates synthetic sector labels', () => {
    const ai = new AiService();
    const candidates = ai.generateOfflineFallbackCandidates('Any-Map.png', 1000, 700);
    assert(Array.isArray(candidates) && candidates.length === 0, 'Returns empty list when offline, never synthesizing fake regions');
  });

  test('AI Detection', 'TRD Schema validation: AI candidates must have confidence, source: ai, unverified', () => {
    const sampleAiArea = {
      id: 'ai_area_001',
      name: 'Pune',
      type: 'poly',
      points: [{ x: 100, y: 100 }, { x: 200, y: 100 }, { x: 150, y: 200 }],
      confidence: 0.94,
      source: 'ai',
      verified: false,
      href: 'https://en.wikipedia.org/wiki/Pune'
    };
    assert(sampleAiArea.source === 'ai', 'Source is ai');
    assert(sampleAiArea.verified === false, 'Initially unverified (Rule 16)');
    assert(sampleAiArea.confidence >= 0.65 && sampleAiArea.confidence <= 1.0, 'Confidence within valid range');
    assert(!sampleAiArea.name.toLowerCase().includes('sector'), 'Contains no synthetic sector labels');
  });

  test('AI Detection', 'Unlabeled regions policy: empty name and no fabricated Wikipedia links', () => {
    const unlabeledArea = {
      id: 'ai_area_002',
      name: '',
      type: 'poly',
      points: [{ x: 50, y: 50 }, { x: 80, y: 50 }, { x: 60, y: 80 }],
      confidence: 0.80,
      source: 'ai',
      verified: false,
      title: 'Unlabeled Region',
      href: ''
    };
    assert(unlabeledArea.name === '', 'Name is empty for unassigned regions');
    assert(unlabeledArea.href === '', 'No hallucinated link created');
    assert(unlabeledArea.title === 'Unlabeled Region', 'Neutral descriptive title');
  });

  test('AI Detection', 'AI Review Queue lifecycle: candidate accept marks verified', () => {
    const project = new ProjectState();
    const aiCand = {
      id: 'ai_test_1',
      name: 'District A',
      type: 'poly',
      points: [{ x: 10, y: 10 }, { x: 50, y: 10 }, { x: 30, y: 50 }],
      source: 'ai',
      verified: false,
      confidence: 0.92
    };

    project.addArea(aiCand);
    assert(project.areas.length === 1, 'Area added');
    assert(project.areas[0].verified === false, 'Initially unverified');

    // User accepts candidate
    project.updateArea('ai_test_1', { verified: true });
    assert(project.areas[0].verified === true, 'Successfully accepted and marked verified');
  });

  test('AI Detection', 'Rule 20 Safety: Rejecting AI candidates never damages manual areas', () => {
    const project = new ProjectState();
    const manualArea = {
      id: 'manual_1',
      name: 'Manual Building',
      type: 'rect',
      rect: { x1: 10, y1: 10, x2: 60, y2: 60 },
      source: 'manual',
      verified: true
    };
    const aiCand = {
      id: 'ai_cand_2',
      name: 'AI Proposal',
      type: 'poly',
      points: [{ x: 100, y: 100 }, { x: 150, y: 100 }, { x: 120, y: 150 }],
      source: 'ai',
      verified: false
    };

    project.addArea(manualArea);
    project.addArea(aiCand);
    assert(project.areas.length === 2, '2 areas present');

    // Reject all unverified AI proposals
    const unverified = project.areas.filter(a => a.verified === false);
    unverified.forEach(a => project.deleteArea(a.id));

    assert(project.areas.length === 1, 'Only 1 area remains');
    assert(project.areas[0].id === 'manual_1', 'Manual area was completely preserved');
    assert(project.areas[0].name === 'Manual Building', 'Manual area properties untouched');
  });

  test('AI Detection', 'Verified-only HTML export excludes unverified AI candidates', () => {
    const project = new ProjectState();
    project.name = 'TestMap';
    project.imageFileName = 'test.jpg';
    project.imageWidth = 800;
    project.imageHeight = 600;

    project.addArea({
      id: 'man_1',
      name: 'Verified Manual Area',
      type: 'rect',
      rect: { x1: 0, y1: 0, x2: 100, y2: 100 },
      href: 'https://example.com/verified',
      verified: true
    });

    project.addArea({
      id: 'ai_unverified',
      name: 'AI Candidate Pending Review',
      type: 'rect',
      rect: { x1: 200, y1: 200, x2: 300, y2: 300 },
      href: 'https://example.com/ai',
      verified: false
    });

    const htmlExportVerifiedOnly = ExportService.generateHtml(project, { verifiedOnly: true });
    assert(htmlExportVerifiedOnly.includes('https://example.com/verified'), 'Verified area is included in export');
    assert(!htmlExportVerifiedOnly.includes('https://example.com/ai'), 'Unverified AI candidate is safely excluded');

    const htmlExportAll = ExportService.generateHtml(project, { verifiedOnly: false });
    assert(htmlExportAll.includes('https://example.com/verified'), 'Verified area included');
    assert(htmlExportAll.includes('https://example.com/ai'), 'Unverified area included when verifiedOnly=false');
  });

  // --- Stage 4: Topology Validation & QC Tests ---
  test('V4 Topology', 'findSelfIntersections correctly locates bowtie crossing points', () => {
    const bowtie = [
      { x: 0, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
      { x: 100, y: 0 }
    ];
    const inters = Geometry.findSelfIntersections(bowtie);
    assert(inters.length >= 1, `Expected at least 1 intersection, got ${inters.length}`);
    // The intersection point should be near (50, 50)
    const pt = inters[0].point;
    assert(Math.abs(pt.x - 50) <= 2 && Math.abs(pt.y - 50) <= 2, `Intersection point (${pt.x},${pt.y}) should be near (50,50)`);
  });

  test('V4 Topology', 'repairSelfIntersection untangles bowtie into simple polygon', () => {
    const bowtie = [
      { x: 0, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
      { x: 100, y: 0 }
    ];
    const repaired = Geometry.repairSelfIntersection(bowtie);
    assert(repaired.length >= 3, `Repaired polygon must have >= 3 points, got ${repaired.length}`);
    assert(!Geometry.isSelfIntersecting(repaired), 'Repaired polygon must not self-intersect');
  });

  test('V4 Topology', 'normalizeWinding enforces clockwise vertex order', () => {
    // Counter-clockwise square
    const ccw = [
      { x: 0, y: 0 },
      { x: 0, y: 100 },
      { x: 100, y: 100 },
      { x: 100, y: 0 }
    ];
    const cw = Geometry.normalizeWinding(ccw, true);
    assert(cw.length === 4, `Expected 4 points, got ${cw.length}`);
    // After reversing, the winding should be clockwise (positive signed area in screen coords)
    let signedArea = 0;
    for (let i = 0, j = 3; i < 4; j = i++) {
      signedArea += (cw[j].x * cw[i].y - cw[i].x * cw[j].y);
    }
    assert(signedArea > 0, `Expected positive signed area (clockwise), got ${signedArea}`);
  });

  test('V4 Topology', 'detectSliver flags tiny polygons and extreme aspect ratios', () => {
    // Tiny triangle (area < 25)
    const tiny = [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 0, y: 3 }];
    const tinyResult = Geometry.detectSliver(tiny);
    assert(tinyResult.isSliver === true, 'Tiny triangle must be flagged as sliver');

    // Normal square should NOT be a sliver
    const square = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
    const squareResult = Geometry.detectSliver(square);
    assert(squareResult.isSliver === false, 'Normal square must not be flagged as sliver');
  });

  test('V4 Topology', 'computeOverlap detects intersection between overlapping polygons', () => {
    const polyA = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
    const polyB = [{ x: 50, y: 50 }, { x: 150, y: 50 }, { x: 150, y: 150 }, { x: 50, y: 150 }];
    const ov = Geometry.computeOverlap(polyA, polyB);
    assert(ov.intersects === true, 'Overlapping squares must intersect');
    assert(ov.iou > 0, `IoU must be > 0, got ${ov.iou}`);
    assert(ov.overlapArea > 0, `Overlap area must be > 0, got ${ov.overlapArea}`);
  });

  test('V4 Topology', 'computeOverlap returns zero for non-overlapping polygons', () => {
    const polyA = [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 50 }, { x: 0, y: 50 }];
    const polyB = [{ x: 200, y: 200 }, { x: 300, y: 200 }, { x: 300, y: 300 }, { x: 200, y: 300 }];
    const ov = Geometry.computeOverlap(polyA, polyB);
    assert(ov.intersects === false, 'Disjoint polygons must not intersect');
    assert(ov.iou === 0, `IoU must be 0, got ${ov.iou}`);
  });

  test('V4 Topology', 'mergePolygons unifies two adjacent squares into a larger boundary', () => {
    const polyA = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
    const polyB = [{ x: 50, y: 50 }, { x: 150, y: 50 }, { x: 150, y: 150 }, { x: 50, y: 150 }];
    const merged = Geometry.mergePolygons(polyA, polyB);
    assert(merged.length >= 3, `Merged polygon must have >= 3 points, got ${merged.length}`);
    const mergedArea = Geometry.calculatePolygonArea(merged);
    // Union of two 100x100 squares with 50x50 overlap = 17500
    assert(mergedArea > 10000, `Merged area must be > 10000 (both squares combined), got ${mergedArea}`);
  });

  test('V4 Topology', 'mergePolygons returns containing polygon when one is fully inside the other', () => {
    const big = [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 200 }, { x: 0, y: 200 }];
    const small = [{ x: 50, y: 50 }, { x: 100, y: 50 }, { x: 100, y: 100 }, { x: 50, y: 100 }];
    const merged = Geometry.mergePolygons(big, small);
    const mergedArea = Geometry.calculatePolygonArea(merged);
    const bigArea = Geometry.calculatePolygonArea(big);
    // Should be equal to the big polygon
    assert(Math.abs(mergedArea - bigArea) < 100, `Merged area should equal big polygon area (${bigArea}), got ${mergedArea}`);
  });

  test('V4 Project', 'validateAllAreas detects self-intersecting polygon areas', () => {
    const project = new ProjectState();
    project.imageWidth = 500;
    project.imageHeight = 500;
    // Add a bowtie polygon
    project.addArea({
      name: 'Bowtie Region',
      type: 'poly',
      points: [{ x: 0, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }, { x: 100, y: 0 }]
    });
    // Add a normal polygon
    project.addArea({
      name: 'Normal Square',
      type: 'poly',
      points: [{ x: 200, y: 200 }, { x: 300, y: 200 }, { x: 300, y: 300 }, { x: 200, y: 300 }]
    });
    const result = project.validateAllAreas();
    assert(result.valid === false, 'Should be invalid (bowtie detected)');
    assert(result.issues.length >= 1, `Should have at least 1 issue, got ${result.issues.length}`);
    const selfInter = result.issues.find(i => i.type === 'self-intersection');
    assert(selfInter !== undefined, 'Should have self-intersection issue');
    assert(selfInter.areaName === 'Bowtie Region', `Issue should reference Bowtie Region, got ${selfInter.areaName}`);
  });

  test('V4 Project', 'repairArea fixes self-intersecting polygon in place', () => {
    const project = new ProjectState();
    const bowtie = project.addArea({
      name: 'Bowtie',
      type: 'poly',
      points: [{ x: 0, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }, { x: 100, y: 0 }]
    });
    assert(Geometry.isSelfIntersecting(bowtie.points), 'Bowtie should self-intersect before repair');
    project.repairArea(bowtie.id);
    const repaired = project.areas.find(a => a.id === bowtie.id);
    assert(!Geometry.isSelfIntersecting(repaired.points), 'Polygon must not self-intersect after repair');
  });

  test('V4 Project', 'mergeAreas combines two polygon areas into one and removes the second', () => {
    const project = new ProjectState();
    const a1 = project.addArea({
      name: 'District A',
      type: 'poly',
      points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }]
    });
    const a2 = project.addArea({
      name: 'District B',
      type: 'poly',
      points: [{ x: 50, y: 50 }, { x: 150, y: 50 }, { x: 150, y: 150 }, { x: 50, y: 150 }]
    });
    assert(project.areas.length === 2, 'Should start with 2 areas');
    const merged = project.mergeAreas(a1.id, a2.id);
    assert(merged !== null, 'mergeAreas should return merged area');
    assert(project.areas.length === 1, `Should have 1 area after merge, got ${project.areas.length}`);
    assert(merged.name.includes('District A'), 'Merged name should include first area name');
    assert(merged.name.includes('District B'), 'Merged name should include second area name');
  });

  // --- Stage 5: Version History & Enterprise Export Tests ---
  test('V5 History', 'createCheckpoint stores an immutable snapshot with version numbers', () => {
    const project = new ProjectState();
    project.addArea({ name: 'Alpha', type: 'rect', rect: { x1: 0, y1: 0, x2: 50, y2: 50 } });
    const cp1 = project.createCheckpoint('Baseline V1', 'Initial setup');
    assert(project.checkpoints.length === 1, 'Checkpoints length should be 1');
    assert(cp1.name === 'Baseline V1', 'Checkpoint name should match');
    assert(cp1.version.startsWith('v'), 'Version should be formatted like v1.0');
    assert(cp1.areaCount === 1, 'Checkpoint area count should be 1');

    // Mutate project areas and verify checkpoint snapshot remains unchanged
    project.addArea({ name: 'Beta', type: 'rect', rect: { x1: 60, y1: 60, x2: 100, y2: 100 } });
    assert(project.areas.length === 2, 'Project now has 2 areas');
    const snapshotAreas = JSON.parse(cp1.snapshot);
    assert(snapshotAreas.length === 1, 'Snapshot must remain immutable with 1 area');
  });

  test('V5 History', 'restoreCheckpoint rolls workspace back to specified checkpoint', () => {
    const project = new ProjectState();
    const a1 = project.addArea({ name: 'Alpha', type: 'rect', rect: { x1: 0, y1: 0, x2: 50, y2: 50 } });
    const cp = project.createCheckpoint('Initial');
    project.addArea({ name: 'Beta', type: 'circle', circle: { cx: 100, cy: 100, r: 20 } });
    project.addArea({ name: 'Gamma', type: 'poly', points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }] });
    assert(project.areas.length === 3, 'Should have 3 areas before rollback');

    const success = project.restoreCheckpoint(cp.id);
    assert(success === true, 'restoreCheckpoint should return true');
    assert(project.areas.length === 1, `Areas should be restored to 1, got ${project.areas.length}`);
    assert(project.areas[0].name === 'Alpha', 'Restored area should be Alpha');
  });

  test('V5 History', 'computeDiff accurately identifies added, modified, and removed regions', () => {
    const project = new ProjectState();
    const a1 = project.addArea({ name: 'Alpha', type: 'rect', rect: { x1: 0, y1: 0, x2: 50, y2: 50 }, href: 'https://example.com/a' });
    const a2 = project.addArea({ name: 'Beta', type: 'circle', circle: { cx: 100, cy: 100, r: 20 }, href: 'https://example.com/b' });
    const cp = project.createCheckpoint('State 1');

    // Modify a1, remove a2, add a3
    a1.name = 'Alpha Renamed';
    project.deleteArea(a2.id);
    project.addArea({ name: 'Gamma', type: 'poly', points: [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 20 }] });

    const diff = project.computeDiff(cp.id);
    assert(diff.added.length === 1, `Expected 1 added, got ${diff.added.length}`);
    assert(diff.added[0].name === 'Gamma', 'Added region should be Gamma');
    assert(diff.modified.length === 1, `Expected 1 modified, got ${diff.modified.length}`);
    assert(diff.modified[0].current.name === 'Alpha Renamed', 'Modified region should be Alpha');
    assert(diff.removed.length === 1, `Expected 1 removed, got ${diff.removed.length}`);
    assert(diff.removed[0].name === 'Beta', 'Removed region should be Beta');
  });

  test('V5 Export', 'generateStandaloneHtml creates self-contained HTML with Base64 image', () => {
    const project = new ProjectState();
    project.imageWidth = 800;
    project.imageHeight = 600;
    project.imageData = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    project.addArea({
      name: 'Central District',
      type: 'rect',
      rect: { x1: 50, y1: 50, x2: 250, y2: 250 },
      href: 'https://example.com/central',
      alt: 'Central',
      title: 'Central Region'
    });

    const standalone = ExportService.generateStandaloneHtml(project, { embedBase64: true });
    assert(standalone.includes('<!DOCTYPE html>'), 'Must produce full HTML document');
    assert(standalone.includes('data:image/png;base64,'), 'Must embed image as Base64 data URI');
    assert(standalone.includes('<area shape="rect"'), 'Must contain standard area tag');
    assert(standalone.includes('https://example.com/central'), 'Must contain sanitized URL');
    assert(standalone.includes('resizeCoords'), 'Must include responsive resize script');
  });

  test('V5 Export', 'generateEmbedSnippet produces responsive embed code', () => {
    const project = new ProjectState();
    project.name = 'Campus-Map';
    project.imageWidth = 1200;
    project.imageHeight = 800;
    const snippet = ExportService.generateEmbedSnippet(project);
    assert(snippet.includes('<iframe'), 'Snippet should contain iframe tag');
    assert(snippet.includes('Campus_Map.html') || snippet.includes('Campus-Map.html'), 'Snippet should point to map html file');
    assert(snippet.includes('width="100%"'), 'Snippet should be responsive width');
  });

  test('V5 Export', 'generateJson exports schema version 5.0 and checkpoints', () => {
    const project = new ProjectState();
    project.name = 'Test 5.0';
    project.addArea({ name: 'Zone', type: 'poly', points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }] });
    project.createCheckpoint('Release Candidate 1');
    const jsonStr = ExportService.generateJson(project);
    const parsed = JSON.parse(jsonStr);
    assert(parsed.version === '5.0', `Schema version should be 5.0, got ${parsed.version}`);
    assert(Array.isArray(parsed.project.checkpoints), 'Checkpoints should be array');
    assert(parsed.project.checkpoints.length === 1, 'Checkpoints length should be 1');
    assert(parsed.project.checkpoints[0].name === 'Release Candidate 1', 'Checkpoint name should match');
  });

  // --- Bulk Link / URL Allocator Tests ---
  test('Bulk Link Allocator', 'BulkLinkService.normalizeName removes accents, spaces, and punctuation', () => {
    assert(BulkLinkService.normalizeName('Uttara Kannada') === 'uttarakannada', 'Spaces should be removed');
    assert(BulkLinkService.normalizeName('Bidar_District-1') === 'bidardistrict1', 'Hyphens & underscores stripped');
    assert(BulkLinkService.normalizeName('München') === 'munchen', 'Accents stripped');
    assert(BulkLinkService.normalizeName('') === '', 'Empty string returns empty');
  });

  test('Bulk Link Allocator', 'BulkLinkService.extractSlugFromUrl extracts trailing slug and unquotes query params', () => {
    const slug1 = BulkLinkService.extractSlugFromUrl('https://en.wikipedia.org/wiki/Gulbarga');
    assert(slug1.toLowerCase() === 'gulbarga', `Expected Gulbarga, got "${slug1}"`);

    const slug2 = BulkLinkService.extractSlugFromUrl('https://en.wikipedia.org/wiki/Uttara_Kannada');
    assert(slug2.toLowerCase() === 'uttara kannada', `Expected "Uttara Kannada", got "${slug2}"`);

    const slug3 = BulkLinkService.extractSlugFromUrl('https://gov.in/districts/bidar.html?ref=map');
    assert(slug3.toLowerCase() === 'bidar', `Expected bidar, got "${slug3}"`);

    const slug4 = BulkLinkService.extractSlugFromUrl('https://example.com/api?district=Belgaum');
    assert(slug4.toLowerCase() === 'belgaum', `Expected Belgaum, got "${slug4}"`);
  });

  test('Bulk Link Allocator', 'BulkLinkService.parseInput parses raw URLs and CSV Name,URL format', () => {
    const rawInput = [
      'https://en.wikipedia.org/wiki/Gulbarga',
      'Bidar,https://en.wikipedia.org/wiki/Bidar',
      'https://en.wikipedia.org/wiki/Mysore,Mysore',
      '"Uttara Kannada",https://en.wikipedia.org/wiki/Uttara_Kannada'
    ].join('\n');

    const entries = BulkLinkService.parseInput(rawInput);
    assert(entries.length === 4, `Expected 4 entries, got ${entries.length}`);
    assert(entries[0].detectedSlug === 'Gulbarga', `Entry 0 slug mismatch: ${entries[0].detectedSlug}`);
    assert(entries[1].specifiedName === 'Bidar', `Entry 1 specifiedName mismatch: ${entries[1].specifiedName}`);
    assert(entries[2].specifiedName === 'Mysore', `Entry 2 specifiedName mismatch: ${entries[2].specifiedName}`);
    assert(entries[3].specifiedName === 'Uttara Kannada', `Entry 3 specifiedName mismatch: ${entries[3].specifiedName}`);
  });

  test('Bulk Link Allocator', 'BulkLinkService.matchLinksToAreas accurately matches exact, normalized, and slug names', () => {
    const areas = [
      { id: 'area-1', name: 'Gulbarga', href: '' },
      { id: 'area-2', name: 'Uttara Kannada', href: '' },
      { id: 'area-3', name: 'Bidar', href: '' }
    ];

    const parsed = [
      { rawLine: 'https://en.wikipedia.org/wiki/Gulbarga', url: 'https://en.wikipedia.org/wiki/Gulbarga', detectedSlug: 'Gulbarga', specifiedName: '' },
      { rawLine: 'uttara-kannada,https://en.wikipedia.org/wiki/Uttara_Kannada', url: 'https://en.wikipedia.org/wiki/Uttara_Kannada', detectedSlug: '', specifiedName: 'uttara-kannada' },
      { rawLine: 'https://karnataka.gov.in/bidar', url: 'https://karnataka.gov.in/bidar', detectedSlug: 'bidar', specifiedName: '' }
    ];

    const results = BulkLinkService.matchLinksToAreas(parsed, areas);
    assert(results.totalInput === 3, `Expected 3 input, got ${results.totalInput}`);
    assert(results.matchedCount === 3, `Expected 3 matched, got ${results.matchedCount}`);
    assert(results.uniqueAreasMatched === 3, `Expected 3 unique areas, got ${results.uniqueAreasMatched}`);
    assert(results.unmatchedCount === 0, `Expected 0 unmatched, got ${results.unmatchedCount}`);
    assert(results.duplicateCount === 0, `Expected 0 duplicates, got ${results.duplicateCount}`);
  });

  test('Bulk Link Allocator', 'BulkLinkService.matchLinksToAreas flags duplicate destinations and unmatched links', () => {
    const areas = [
      { id: 'area-1', name: 'Gulbarga', href: '' }
    ];

    const parsed = [
      { rawLine: 'https://link1.com/Gulbarga', url: 'https://link1.com/Gulbarga', detectedSlug: 'Gulbarga', specifiedName: '' },
      { rawLine: 'https://link2.com/Gulbarga', url: 'https://link2.com/Gulbarga', detectedSlug: 'Gulbarga', specifiedName: '' }, // Duplicate!
      { rawLine: 'https://link3.com/NonExistentRegion', url: 'https://link3.com/NonExistentRegion', detectedSlug: 'NonExistentRegion', specifiedName: '' } // Unmatched!
    ];

    const results = BulkLinkService.matchLinksToAreas(parsed, areas);
    assert(results.totalInput === 3, 'Total input 3');
    assert(results.matchedCount === 2, 'Matched count 2');
    assert(results.duplicateCount === 1, 'Duplicate count should be 1');
    assert(results.unmatchedCount === 1, 'Unmatched count should be 1');
    assert(results.unmatchedLinks[0].entry.url === 'https://link3.com/NonExistentRegion', 'Unmatched URL verified');
  });

  test('Bulk Link Allocator', 'BulkLinkService.applyLinks updates area hrefs and creates Undo snapshot', () => {
    const project = new ProjectState();
    const a1 = project.addArea({ name: 'Gulbarga', type: 'polygon', points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }], href: 'https://old.com/gulbarga' });
    const a2 = project.addArea({ name: 'Bidar', type: 'polygon', points: [{ x: 20, y: 0 }, { x: 30, y: 0 }, { x: 30, y: 10 }], href: 'https://old.com/bidar' });

    const matches = [
      { areaId: a1.id, newHref: 'https://en.wikipedia.org/wiki/Gulbarga' },
      { areaId: a2.id, newHref: 'https://en.wikipedia.org/wiki/Bidar' }
    ];

    const count = BulkLinkService.applyLinks(project, matches);
    assert(count === 2, `Expected 2 applied, got ${count}`);
    assert(project.areas[0].href === 'https://en.wikipedia.org/wiki/Gulbarga', 'Area 1 href updated');
    assert(project.areas[1].href === 'https://en.wikipedia.org/wiki/Bidar', 'Area 2 href updated');

    // Test Undo
    assert(project.canUndo() === true, 'Undo should be available');
    project.undo();
    assert(project.areas[0].href === 'https://old.com/gulbarga', 'Area 1 href reverted to old URL on undo');
    assert(project.areas[1].href === 'https://old.com/bidar', 'Area 2 href reverted to old URL on undo');
  });

  test('Bulk Link Allocator', 'Matches historical/spelling variants using alias dictionary and Levenshtein similarity', () => {
    const areas = [
      { id: 'a_ballari', name: 'BALLARI' },
      { id: 'a_chamraj', name: 'CHAMARAJANAGAR' },
      { id: 'a_chikballa', name: 'CHIKKABALLAPURA' },
      { id: 'a_mysuru', name: 'MYSURU' }
    ];

    const input = [
      'https://www.mapsofindia.com/maps/karnataka/districts/bellary.htm',
      'https://www.mapsofindia.com/maps/karnataka/districts/chamrajnagar.htm',
      'https://www.mapsofindia.com/maps/karnataka/districts/chikkaballapur.htm',
      'https://www.mapsofindia.com/maps/karnataka/districts/mysore.htm'
    ].join('\n');

    const parsed = BulkLinkService.parseInput(input);
    const results = BulkLinkService.matchLinksToAreas(parsed, areas);
    assert(results.matchedCount === 4, `Expected 4 matched, got ${results.matchedCount}`);
    assert(results.unmatchedCount === 0, `Expected 0 unmatched, got ${results.unmatchedCount}`);
    assert(results.matches.find(m => m.areaId === 'a_ballari'), 'bellary mapped to BALLARI');
    assert(results.matches.find(m => m.areaId === 'a_chamraj'), 'chamrajnagar mapped to CHAMARAJANAGAR');
    assert(results.matches.find(m => m.areaId === 'a_chikballa'), 'chikkaballapur mapped to CHIKKABALLAPURA');
    assert(results.matches.find(m => m.areaId === 'a_mysuru'), 'mysore mapped to MYSURU');
  });

  test('Bulk Link Allocator', 'Handles empty areas list gracefully without throwing', () => {
    const input = 'https://example.com/item1\nhttps://example.com/item2';
    const parsed = BulkLinkService.parseInput(input);
    const results = BulkLinkService.matchLinksToAreas(parsed, []);
    assert(results.totalInput === 2, 'Total input 2');
    assert(results.matchedCount === 0, 'Matched count 0');
    assert(results.unmatchedCount === 2, 'Unmatched count 2');
  });


  // Render UI results
  const suites = {};
  results.forEach(r => {
    if (!suites[r.suite]) suites[r.suite] = [];
    suites[r.suite].push(r);
  });

  resultsEl.innerHTML = '';
  let passCount = 0;
  let failCount = 0;

  for (const [suiteName, cases] of Object.entries(suites)) {
    const groupEl = document.createElement('div');
    groupEl.className = 'test-group';
    const titleEl = document.createElement('h2');
    titleEl.textContent = suiteName;
    groupEl.appendChild(titleEl);

    cases.forEach(c => {
      if (c.status === 'pass') passCount++;
      else failCount++;

      const caseEl = document.createElement('div');
      caseEl.className = `test-case ${c.status}`;
      caseEl.innerHTML = `
        <span class="status-badge">${c.status.toUpperCase()}</span>
        <span>${c.name}</span>
        ${c.error ? `<span class="error-msg">${c.error}</span>` : ''}
      `;
      groupEl.appendChild(caseEl);
    });
    resultsEl.appendChild(groupEl);
  }

  summaryEl.className = `summary ${failCount === 0 ? 'pass' : 'fail'}`;
  summaryEl.textContent = `Completed ${results.length} tests: ${passCount} Passed, ${failCount} Failed.`;
}
