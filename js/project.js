/**
 * project.js — Project State Management and Undo/Redo Engine
 */

import { Geometry } from './geometry.js';

export class ProjectState {
  constructor() {
    this.id = 'proj_' + Date.now();
    this.name = 'Untitled Map';
    this.title = 'Interactive Image Map';
    this.image = null; // HTMLImageElement
    this.imageFileName = '';
    this.imageData = ''; // Data URL
    this.imageWidth = 0;
    this.imageHeight = 0;
    this.areas = [];
    this.selectedAreaId = null;
    this.version = '5.0';
    this.checkpoints = [];

    // History stack
    this.undoStack = [];
    this.redoStack = [];
    this.maxHistory = 50;

    // Listeners
    this.listeners = new Map();
  }

  on(event, callback) {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, []);
    }
    this.listeners.get(event).push(callback);
  }

  emit(event, data) {
    if (this.listeners.has(event)) {
      for (const cb of this.listeners.get(event)) {
        cb(data);
      }
    }
  }

  /**
   * Snapshot current areas state for Undo
   */
  pushSnapshot(actionName = 'Edit') {
    const snapshot = JSON.stringify({
      areas: this.areas,
      selectedAreaId: this.selectedAreaId
    });
    this.undoStack.push({ action: actionName, data: snapshot });
    if (this.undoStack.length > this.maxHistory) {
      this.undoStack.shift();
    }
    this.redoStack = []; // Clear redo stack on new action
    this.emit('history-change', { canUndo: this.canUndo(), canRedo: this.canRedo() });
  }

  // ── Stage 5: Version History Checkpoints ─────────────────────────────────

  createCheckpoint(name, description = '') {
    const versionNum = `v${Math.floor(this.checkpoints.length / 10) + 1}.${this.checkpoints.length % 10}`;
    const checkpoint = {
      id: 'cp_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6),
      version: versionNum,
      name: name || `Checkpoint ${this.checkpoints.length + 1}`,
      description: description || '',
      timestamp: new Date().toISOString(),
      areaCount: this.areas.length,
      snapshot: JSON.stringify(this.areas.map(a => ({ ...a }))),
      selectedAreaId: this.selectedAreaId
    };
    this.checkpoints.push(checkpoint);
    this.emit('checkpoint-created', { checkpoint });
    this.emit('change', { source: 'create-checkpoint' });
    return checkpoint;
  }

  restoreCheckpoint(checkpointId) {
    const cp = this.checkpoints.find(c => c.id === checkpointId);
    if (!cp) return false;
    this.pushSnapshot(`Restore Checkpoint (${cp.name})`);
    try {
      const restored = JSON.parse(cp.snapshot);
      this.areas = restored;
      this.selectedAreaId = cp.selectedAreaId || (this.areas.length > 0 ? this.areas[0].id : null);
      this.emit('change', { source: 'restore-checkpoint', checkpoint: cp });
      this.emit('checkpoint-restored', { checkpoint: cp });
      this.emit('area-selected', this.getSelectedArea());
      return true;
    } catch (e) {
      console.error('Failed to restore checkpoint:', e);
      return false;
    }
  }

  deleteCheckpoint(checkpointId) {
    const idx = this.checkpoints.findIndex(c => c.id === checkpointId);
    if (idx < 0) return false;
    const removed = this.checkpoints.splice(idx, 1)[0];
    this.emit('checkpoint-deleted', { checkpoint: removed });
    this.emit('change', { source: 'delete-checkpoint' });
    return true;
  }

  computeDiff(targetCheckpointIdOrAreas) {
    let baseAreas = [];
    if (typeof targetCheckpointIdOrAreas === 'string') {
      const cp = this.checkpoints.find(c => c.id === targetCheckpointIdOrAreas);
      if (cp) {
        try { baseAreas = JSON.parse(cp.snapshot); } catch (e) { baseAreas = []; }
      }
    } else if (Array.isArray(targetCheckpointIdOrAreas)) {
      baseAreas = targetCheckpointIdOrAreas;
    }

    const currentAreas = this.areas || [];
    const baseMap = new Map(baseAreas.map(a => [a.id, a]));
    const currentMap = new Map(currentAreas.map(a => [a.id, a]));

    const added = [];
    const modified = [];
    const unchanged = [];
    const removed = [];

    for (const cur of currentAreas) {
      if (!baseMap.has(cur.id)) {
        added.push(cur);
      } else {
        const base = baseMap.get(cur.id);
        const nameChanged = cur.name !== base.name;
        const hrefChanged = cur.href !== base.href;
        const typeChanged = cur.type !== base.type;
        const ptsChanged = JSON.stringify(cur.points) !== JSON.stringify(base.points)
          || JSON.stringify(cur.rect) !== JSON.stringify(base.rect)
          || JSON.stringify(cur.circle) !== JSON.stringify(base.circle);

        if (nameChanged || hrefChanged || typeChanged || ptsChanged) {
          modified.push({
            current: cur,
            base: base,
            changes: { nameChanged, hrefChanged, typeChanged, ptsChanged }
          });
        } else {
          unchanged.push(cur);
        }
      }
    }

    for (const b of baseAreas) {
      if (!currentMap.has(b.id)) {
        removed.push(b);
      }
    }

    return {
      totalCurrent: currentAreas.length,
      totalBase: baseAreas.length,
      added,
      modified,
      removed,
      unchanged
    };
  }

  canUndo() {
    return this.undoStack.length > 0;
  }

  canRedo() {
    return this.redoStack.length > 0;
  }

  undo() {
    if (!this.canUndo()) return;
    const currentSnapshot = JSON.stringify({
      areas: this.areas,
      selectedAreaId: this.selectedAreaId
    });
    this.redoStack.push({ data: currentSnapshot });

    const prev = this.undoStack.pop();
    const state = JSON.parse(prev.data);
    this.areas = state.areas;
    this.selectedAreaId = state.selectedAreaId;

    this.emit('change', { source: 'undo' });
    this.emit('history-change', { canUndo: this.canUndo(), canRedo: this.canRedo() });
  }

  redo() {
    if (!this.canRedo()) return;
    const currentSnapshot = JSON.stringify({
      areas: this.areas,
      selectedAreaId: this.selectedAreaId
    });
    this.undoStack.push({ data: currentSnapshot });

    const next = this.redoStack.pop();
    const state = JSON.parse(next.data);
    this.areas = state.areas;
    this.selectedAreaId = state.selectedAreaId;

    this.emit('change', { source: 'redo' });
    this.emit('history-change', { canUndo: this.canUndo(), canRedo: this.canRedo() });
  }

  /**
   * Load image file from File API
   */
  loadImage(file) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type.startsWith('image/')) {
        return reject(new Error('Selected file is not a supported image.'));
      }

      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          this.pushSnapshot('Load Image');
          this.image = img;
          this.imageFileName = file.name;
          this.name = file.name.replace(/\.[^/.]+$/, "");
          this.imageData = e.target.result;
          this.imageWidth = img.naturalWidth;
          this.imageHeight = img.naturalHeight;
          this.emit('image-loaded', {
            width: this.imageWidth,
            height: this.imageHeight,
            name: this.imageFileName
          });
          this.emit('change', { source: 'image' });
          resolve(img);
        };
        img.onerror = () => reject(new Error('Failed to decode image data.'));
        img.src = e.target.result;
      };
      reader.onerror = () => reject(new Error('Error reading image file.'));
      reader.readAsDataURL(file);
    });
  }

  /**
   * Load image directly from URL / file path
   */
  loadImageUrl(url, fileName = 'Karnataka-Index-Map.jpg') {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        this.pushSnapshot(`Load ${fileName}`);
        this.image = img;
        this.imageFileName = fileName;
        this.name = fileName.replace(/\.[^/.]+$/, "");
        this.imageData = url;
        this.imageWidth = img.naturalWidth;
        this.imageHeight = img.naturalHeight;
        this.areas = [];
        this.selectedAreaId = null;
        this.emit('image-loaded', {
          width: this.imageWidth,
          height: this.imageHeight,
          name: this.imageFileName
        });
        this.emit('change', { source: 'image' });
        resolve(img);
      };
      img.onerror = () => reject(new Error('Failed to load image from ' + url));
      img.src = url;
    });
  }

  /**
   * Universally retrieve high-quality base64 JPEG data URL for ANY loaded map
   */
  getImageBase64() {
    if (!this.image) return null;
    if (this.imageData && this.imageData.startsWith('data:image/')) {
      return this.imageData;
    }
    try {
      const c = document.createElement('canvas');
      const w = this.imageWidth || this.image.naturalWidth || this.image.width || 800;
      const h = this.imageHeight || this.image.naturalHeight || this.image.height || 600;
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      ctx.drawImage(this.image, 0, 0, w, h);
      return c.toDataURL('image/jpeg', 0.90);
    } catch (e) {
      console.warn('Failed to extract image base64:', e);
      return null;
    }
  }

  /**
   * Load demo placeholder image (SVG canvas representation)
   */
  loadDemoImage() {
    const canvas = document.createElement('canvas');
    canvas.width = 1000;
    canvas.height = 650;
    const ctx = canvas.getContext('2d');

    // Draw blueprint / architectural style demo map
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle grid lines
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1;
    for (let x = 0; x < canvas.width; x += 50) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height);
      ctx.stroke();
    }
    for (let y = 0; y < canvas.height; y += 50) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
      ctx.stroke();
    }

    // Draw world/region continents / zones
    ctx.fillStyle = '#0ea5e9';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText('DEMO INTERACTIVE CAMPUS MAP', 50, 60);
    ctx.font = '14px sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('Draw polygons, rectangles, or circles over zones to create clickable areas.', 50, 90);

    // Zone 1: Main Building
    ctx.fillStyle = '#38bdf8';
    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 3;
    ctx.fillRect(80, 160, 260, 180);
    ctx.strokeRect(80, 160, 260, 180);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText('MAIN BUILDING', 120, 255);

    // Zone 2: Science Wing
    ctx.fillStyle = '#34d399';
    ctx.strokeStyle = '#6ee7b7';
    ctx.fillRect(420, 140, 240, 220);
    ctx.strokeRect(420, 140, 240, 220);
    ctx.fillStyle = '#064e3b';
    ctx.fillText('SCIENCE WING', 460, 255);

    // Zone 3: Auditorium (Circle)
    ctx.beginPath();
    ctx.arc(800, 250, 90, 0, Math.PI * 2);
    ctx.fillStyle = '#f59e0b';
    ctx.fill();
    ctx.strokeStyle = '#fcd34d';
    ctx.stroke();
    ctx.fillStyle = '#451a03';
    ctx.fillText('AUDITORIUM', 740, 255);

    // Zone 4: Park / Green Complex (Polygon)
    ctx.beginPath();
    ctx.moveTo(120, 420);
    ctx.lineTo(380, 400);
    ctx.lineTo(460, 560);
    ctx.lineTo(240, 590);
    ctx.lineTo(100, 520);
    ctx.closePath();
    ctx.fillStyle = '#10b981';
    ctx.fill();
    ctx.strokeStyle = '#34d399';
    ctx.stroke();
    ctx.fillStyle = '#022c22';
    ctx.fillText('CENTRAL PARK & GARDENS', 150, 500);

    // Zone 5: Tech Hub
    ctx.fillStyle = '#a855f7';
    ctx.strokeStyle = '#c084fc';
    ctx.fillRect(580, 420, 320, 160);
    ctx.strokeRect(580, 420, 320, 160);
    ctx.fillStyle = '#3b0764';
    ctx.fillText('INNOVATION & TECH HUB', 610, 505);

    const dataUrl = canvas.toDataURL('image/png');
    const img = new Image();
    img.src = dataUrl;
    img.onload = () => {
      this.pushSnapshot('Load Demo Map');
      this.image = img;
      this.imageFileName = 'demo-campus-map.png';
      this.name = 'Campus Interactive Map';
      this.imageData = dataUrl;
      this.imageWidth = canvas.width;
      this.imageHeight = canvas.height;
      this.areas = [
        {
          id: 'area_1',
          name: 'Main Administration Building',
          type: 'rect',
          rect: { x1: 80, y1: 160, x2: 340, y2: 340 },
          href: 'https://example.com/admin',
          alt: 'Administration Building',
          title: 'Campus Administration & Admissions',
          target: '_blank',
          verified: true,
          source: 'manual',
          confidence: 1.0
        },
        {
          id: 'area_2',
          name: 'Auditorium Complex',
          type: 'circle',
          circle: { cx: 800, cy: 250, r: 90 },
          href: 'https://example.com/auditorium',
          alt: 'Auditorium',
          title: 'Grand Hall & Events Venue',
          target: '_blank',
          verified: true,
          source: 'manual',
          confidence: 1.0
        }
      ];
      this.selectedAreaId = this.areas[0].id;
      this.emit('image-loaded', {
        width: this.imageWidth,
        height: this.imageHeight,
        name: this.imageFileName
      });
      this.emit('change', { source: 'demo' });
      this.emit('area-selected', this.areas[0]);
    };
  }

  /**
   * Add a new area
   */
  addArea(area) {
    this.pushSnapshot('Add Area');
    const defaultName = area.name || `Area ${this.areas.length + 1}`;
    const newArea = {
      id: area.id || 'area_' + Math.random().toString(36).substr(2, 9),
      name: defaultName,
      type: area.type, // 'poly' | 'rect' | 'circle'
      points: area.points || null,
      rect: area.rect || null,
      circle: area.circle || null,
      href: area.href || '#',
      alt: area.alt !== undefined && area.alt !== '' ? area.alt : defaultName,
      title: area.title !== undefined && area.title !== '' ? area.title : defaultName,
      target: area.target || '_self',
      verified: area.verified ?? true,
      source: area.source || 'manual',
      confidence: area.confidence ?? 1.0,
      visible: true,
      locked: false
    };

    this.areas.push(newArea);
    this.selectedAreaId = newArea.id;
    this.emit('change', { source: 'add-area' });
    this.emit('area-selected', newArea);
    return newArea;
  }

  /**
   * Update an existing area's properties or geometry
   */
  updateArea(id, updates, recordHistory = true) {
    const idx = this.areas.findIndex(a => a.id === id);
    if (idx === -1) return;

    if (recordHistory) {
      this.pushSnapshot('Update Area');
    }

    // Automatically synchronize alt name and tooltip title when region name is changed
    const finalUpdates = { ...updates };
    if (finalUpdates.name !== undefined) {
      if (finalUpdates.alt === undefined) finalUpdates.alt = finalUpdates.name;
      if (finalUpdates.title === undefined) finalUpdates.title = finalUpdates.name;
    }

    this.areas[idx] = { ...this.areas[idx], ...finalUpdates };
    this.emit('change', { source: 'update-area', id });

    if (this.selectedAreaId === id) {
      this.emit('area-selected', this.areas[idx]);
    }
  }

  /**
   * Delete an area by ID
   */
  deleteArea(id) {
    const idx = this.areas.findIndex(a => a.id === id);
    if (idx === -1) return;

    this.pushSnapshot('Delete Area');
    this.areas.splice(idx, 1);
    if (this.selectedAreaId === id) {
      this.selectedAreaId = this.areas.length > 0 ? this.areas[this.areas.length - 1].id : null;
    }
    this.emit('change', { source: 'delete-area' });
    this.emit('area-selected', this.getSelectedArea());
  }

  /**
   * Select an area by ID
   */
  selectArea(id) {
    if (this.selectedAreaId === id) return;
    this.selectedAreaId = id;
    this.emit('area-selected', this.getSelectedArea());
    this.emit('change', { source: 'select-area' });
  }

  get selectedArea() {
    return this.getSelectedArea();
  }

  getSelectedArea() {
    return this.areas.find(a => a.id === this.selectedAreaId) || null;
  }

  /**
   * Load project from JSON
   */
  loadProjectJson(jsonString) {
    try {
      const data = typeof jsonString === 'string' ? JSON.parse(jsonString) : jsonString;
      const proj = data.project || data;
      this.pushSnapshot('Load Project');

      this.id = proj.id || 'proj_' + Date.now();
      this.name = proj.name || 'Imported Project';
      this.version = proj.version || '5.0';
      this.checkpoints = Array.isArray(proj.checkpoints) ? proj.checkpoints : [];
      this.areas = (proj.areas || []).map(a => ({
        id: a.id || 'area_' + Math.random().toString(36).substr(2, 9),
        name: a.name || 'Unnamed',
        type: a.type,
        points: a.points || null,
        rect: a.rect || null,
        circle: a.circle || null,
        href: a.href || '#',
        alt: a.alt || '',
        title: a.title || '',
        target: a.target || '_self',
        verified: a.verified !== false,
        source: a.source || 'manual',
        confidence: a.confidence ?? 1.0,
        visible: true,
        locked: false
      }));

      this.selectedAreaId = this.areas.length > 0 ? this.areas[0].id : null;
      this.emit('change', { source: 'load-project' });
      this.emit('area-selected', this.getSelectedArea());
      return true;
    } catch (e) {
      console.error('Failed to parse project JSON:', e);
      throw new Error('Invalid project file format: ' + e.message);
    }
  }

  /**
   * Reorder area up (higher in stack / visually in front)
   */
  moveAreaUp(id) {
    const idx = this.areas.findIndex(a => a.id === id);
    if (idx < 0 || idx >= this.areas.length - 1) return;
    this.pushSnapshot('Reorder Layer Up');
    const temp = this.areas[idx];
    this.areas[idx] = this.areas[idx + 1];
    this.areas[idx + 1] = temp;
    this.emit('change', { source: 'reorder' });
  }

  /**
   * Reorder area down (lower in stack / visually behind)
   */
  moveAreaDown(id) {
    const idx = this.areas.findIndex(a => a.id === id);
    if (idx <= 0) return;
    this.pushSnapshot('Reorder Layer Down');
    const temp = this.areas[idx];
    this.areas[idx] = this.areas[idx - 1];
    this.areas[idx - 1] = temp;
    this.emit('change', { source: 'reorder' });
  }

  /**
   * Toggle visibility of an area
   */
  toggleAreaVisibility(id) {
    const area = this.areas.find(a => a.id === id);
    if (!area) return;
    this.pushSnapshot('Toggle Visibility');
    area.visible = area.visible === false ? true : false;
    this.emit('change', { source: 'visibility', id });
  }

  /**
   * Toggle locked status of an area
   */
  toggleAreaLock(id) {
    const area = this.areas.find(a => a.id === id);
    if (!area) return;
    this.pushSnapshot('Toggle Lock');
    area.locked = !area.locked;
    this.emit('change', { source: 'lock', id });
  }

  /**
   * Import areas parsed from external HTML
   */
  importAreas(importedAreas, mapName) {
    if (!importedAreas || importedAreas.length === 0) return;
    this.pushSnapshot('Import HTML Image Map');
    if (mapName && mapName !== 'Imported Map') {
      this.name = mapName;
    }
    this.areas = this.areas.concat(importedAreas);
    if (importedAreas.length > 0) {
      this.selectedAreaId = importedAreas[0].id;
    }
    this.emit('change', { source: 'import-html' });
    this.emit('area-selected', this.getSelectedArea());
  }

  /**
   * Apply a URL template to all areas or active area
   */
  applyUrlTemplate(templateString, allAreas = true) {
    if (!templateString) return;
    this.pushSnapshot('Apply URL Template');
    const targets = allAreas ? this.areas : (this.getSelectedArea() ? [this.getSelectedArea()] : []);
    for (const area of targets) {
      area.href = templateString
        .replace(/\{name\}/gi, encodeURIComponent(area.name || ''))
        .replace(/\{id\}/gi, encodeURIComponent(area.id || ''))
        .replace(/\{title\}/gi, encodeURIComponent(area.title || ''))
        .replace(/\{type\}/gi, encodeURIComponent(area.type || ''));
    }
    this.emit('change', { source: 'url-template' });
    this.emit('area-selected', this.getSelectedArea());
  }

  /**
   * Validate all areas against topological and geometric rules
   * Checks for self-intersections, slivers, out-of-bounds, and significant overlaps
   */
  validateAllAreas() {
    const issues = [];
    const imageW = this.imageWidth || 0;
    const imageH = this.imageHeight || 0;

    for (let i = 0; i < this.areas.length; i++) {
      const area = this.areas[i];
      area.validationIssues = [];

      if (area.type === 'poly') {
        const pts = area.points || [];
        if (pts.length < 3) {
          const issue = { areaId: area.id, areaName: area.name, type: 'too-few-points', message: 'Polygon has fewer than 3 vertices.' };
          area.validationIssues.push(issue);
          issues.push(issue);
          continue;
        }

        // Self-intersection check
        if (!area.topologyApproved) {
          const selfInters = Geometry.findSelfIntersections(pts);
          if (selfInters.length > 0) {
            const issue = {
              areaId: area.id,
              areaName: area.name,
              type: 'self-intersection',
              message: `Polygon has ${selfInters.length} self-intersecting crossing(s).`,
              details: selfInters
            };
            area.validationIssues.push(issue);
            issues.push(issue);
          }
        }

        // Sliver check
        if (!area.topologyApproved) {
          const sliverRes = Geometry.detectSliver(pts);
          if (sliverRes.isSliver) {
            const issue = {
              areaId: area.id,
              areaName: area.name,
              type: 'sliver',
              message: `Region flagged as sliver artifact: ${sliverRes.reason}.`,
              details: sliverRes
            };
            area.validationIssues.push(issue);
            issues.push(issue);
          }
        }

        // Out-of-bounds check
        if (imageW > 0 && imageH > 0) {
          const outOfBounds = pts.some(p => p.x < 0 || p.x > imageW || p.y < 0 || p.y > imageH);
          if (outOfBounds) {
            const issue = {
              areaId: area.id,
              areaName: area.name,
              type: 'out-of-bounds',
              message: 'Region has vertices exceeding image boundaries.'
            };
            area.validationIssues.push(issue);
            issues.push(issue);
          }
        }
      }

      // Check overlap with subsequent areas
      for (let j = i + 1; j < this.areas.length; j++) {
        const other = this.areas[j];
        if (area.type === 'poly' && other.type === 'poly') {
          const ov = Geometry.computeOverlap(area.points, other.points);
          // Flag if IoU > 0.15 or substantial overlapping pixel area > 500
          if (ov.iou > 0.15 || ov.overlapArea > 500) {
            const issue = {
              areaId: area.id,
              otherAreaId: other.id,
              areaName: `${area.name} & ${other.name}`,
              type: 'overlap',
              message: `High overlap detected between "${area.name}" and "${other.name}" (IoU: ${Math.round(ov.iou * 100)}%, Area: ${ov.overlapArea}px).`,
              details: ov
            };
            area.validationIssues.push(issue);
            issues.push(issue);
          }
        }
      }
    }

    this.emit('qc-validated', { issues, valid: issues.length === 0 });
    return { valid: issues.length === 0, issues };
  }

  /**
   * One-click automated geometric self-repair for an area
   */
  repairArea(id) {
    const area = this.areas.find(a => a.id === id);
    if (!area || (area.type !== 'poly' && area.type !== 'polygon') || !area.points) return false;

    this.pushSnapshot('Auto-Repair Area Topology');

    // 1. Untangle crossings if any
    const repaired = Geometry.repairSelfIntersection(area.points);
    let wound = Geometry.normalizeWinding(repaired, true);

    // 2. Simplify polygon with Douglas-Peucker to eliminate noisy micro-collinear spikes
    const simplified = Geometry.simplifyPolygon(wound, 2.0);
    if (simplified && simplified.length >= 3) {
      wound = simplified;
    }

    area.points = wound;
    area.topologyApproved = true;
    area.validationIssues = [];

    this.emit('change', { source: 'repair-area', id });
    if (this.selectedAreaId === id) {
      this.emit('area-selected', area);
    }
    return true;
  }

  /**
   * Merge two areas into a single unified polygon area
   */
  mergeAreas(id1, id2) {
    const area1 = this.areas.find(a => a.id === id1);
    const area2 = this.areas.find(a => a.id === id2);
    if (!area1 || !area2) return null;

    const toPolyPoints = (area) => {
      if (area.type === 'poly') return area.points;
      if (area.type === 'rect' && area.rect) {
        const { x1, y1, x2, y2 } = Geometry.normalizeRect(area.rect.x1, area.rect.y1, area.rect.x2, area.rect.y2);
        return [{ x: x1, y: y1 }, { x: x2, y: y1 }, { x: x2, y: y2 }, { x: x1, y: y2 }];
      }
      return null;
    };

    const pts1 = toPolyPoints(area1);
    const pts2 = toPolyPoints(area2);
    if (!pts1 || !pts2) return null;

    this.pushSnapshot(`Merge "${area1.name}" and "${area2.name}"`);

    const mergedPoints = Geometry.mergePolygons(pts1, pts2);
    const mergedName = `${area1.name} & ${area2.name}`;

    area1.type = 'poly';
    area1.points = mergedPoints;
    area1.rect = null;
    area1.circle = null;
    area1.name = mergedName;
    area1.alt = mergedName;
    area1.title = mergedName;
    area1.confidence = Math.min(area1.confidence ?? 1.0, area2.confidence ?? 1.0);

    // Remove area2
    const idx2 = this.areas.findIndex(a => a.id === id2);
    if (idx2 !== -1) {
      this.areas.splice(idx2, 1);
    }

    this.selectedAreaId = area1.id;
    this.emit('change', { source: 'merge-areas', id: area1.id });
    this.emit('area-selected', area1);
    return area1;
  }
}


