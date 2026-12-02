/**
 * drawing.js — Interactive drawing, selection, and vertex editing engine
 */

import { Geometry } from './geometry.js';

export class DrawingController {
  constructor(canvasRenderer, projectState) {
    this.renderer = canvasRenderer;
    this.project = projectState;
    this.canvas = canvasRenderer.canvas;

    this.activeTool = 'select'; // 'select' | 'poly' | 'rect' | 'circle' | 'pan'

    // Interactive state
    this.isMouseDown = false;
    this.isPanning = false;
    this.panStart = { x: 0, y: 0 };

    // Selection & dragging state
    this.dragTarget = null; // { type: 'shape' | 'vertex' | 'rect-handle' | 'circle-handle', areaId, index, handle }
    this.dragStartImg = { x: 0, y: 0 };
    this.initialShapeState = null;

    // Active in-progress drawing
    this.activeDrawing = {
      active: false,
      tool: null,
      points: [],
      currentPoint: null,
      rect: null,
      circle: null
    };

    this.onCursorMove = null; // Callback for status bar

    this.bindEvents();
    this.syncRenderer();
  }

  setTool(tool) {
    if (this.activeDrawing.active) {
      this.cancelDrawing();
    }
    this.activeTool = tool;
    this.updateCursor();
    this.syncRenderer();
    if (this.onToolChange) {
      this.onToolChange(tool);
    }
  }

  syncRenderer() {
    this.renderer.setRenderState({
      image: this.project.image,
      areas: this.project.areas,
      selectedAreaId: this.project.selectedAreaId,
      drawingState: this.activeDrawing
    });
  }

  cancelDrawing() {
    this.activeDrawing = {
      active: false,
      tool: null,
      points: [],
      currentPoint: null,
      rect: null,
      circle: null
    };
    this.syncRenderer();
  }

  finishPolygon() {
    if (!this.activeDrawing.active || this.activeDrawing.tool !== 'poly') return;
    const pts = this.activeDrawing.points;
    const validation = Geometry.validatePolygon(pts, this.project.imageWidth, this.project.imageHeight);

    if (validation.points.length >= 3) {
      this.project.addArea({
        type: 'poly',
        name: `Polygon ${this.project.areas.length + 1}`,
        points: validation.points,
        verified: true,
        source: 'manual'
      });
    }
    this.cancelDrawing();
  }

  bindEvents() {
    const el = this.canvas;

    el.addEventListener('pointerdown', (e) => this.handlePointerDown(e));
    window.addEventListener('pointermove', (e) => this.handlePointerMove(e));
    window.addEventListener('pointerup', (e) => this.handlePointerUp(e));
    el.addEventListener('wheel', (e) => this.handleWheel(e), { passive: false });
    el.addEventListener('dblclick', (e) => this.handleDblClick(e));

    // Keyboard shortcuts
    window.addEventListener('keydown', (e) => {
      // Don't trigger shortcuts when typing in an input
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
        return;
      }

      if (e.key === 'Escape') {
        if (this.activeDrawing.active) {
          this.cancelDrawing();
        } else {
          this.project.selectArea(null);
        }
      } else if (e.key === 'Enter') {
        if (this.activeDrawing.active && this.activeDrawing.tool === 'poly') {
          this.finishPolygon();
        }
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (this.project.selectedAreaId) {
          this.project.deleteArea(this.project.selectedAreaId);
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          this.project.redo();
        } else {
          this.project.undo();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        this.project.redo();
      } else if (e.key.toLowerCase() === 's') {
        this.setTool('select');
      } else if (e.key.toLowerCase() === 'p') {
        this.setTool('poly');
      } else if (e.key.toLowerCase() === 'f') {
        this.setTool('freehand');
      } else if (e.key.toLowerCase() === 'r') {
        this.setTool('rect');
      } else if (e.key.toLowerCase() === 'c') {
        this.setTool('circle');
      } else if (e.key.toLowerCase() === 'w') {
        this.setTool('ai-point');
      } else if (e.key.toLowerCase() === 'h' || e.key === ' ') {
        this.setTool('pan');
      }
    });

    this.project.on('change', () => this.syncRenderer());
    this.project.on('image-loaded', () => {
      this.renderer.fitToScreen(this.project.imageWidth, this.project.imageHeight);
      this.syncRenderer();
    });
  }

  getCanvasPoint(e) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top
    };
  }

  handleWheel(e) {
    e.preventDefault();
    const pt = this.getCanvasPoint(e);

    if (e.ctrlKey || e.metaKey) {
      // Pinch / Ctrl + Wheel zooms in and out at cursor point
      this.renderer.zoomAt(pt.x, pt.y, e.deltaY);
    } else if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
      // Shift + Wheel or horizontal trackpad scroll scrolls horizontally
      const dx = e.deltaX !== 0 ? -e.deltaX : -e.deltaY;
      this.renderer.pan(dx, 0);
    } else {
      // Normal mouse wheel scrolls map vertically
      this.renderer.pan(0, -e.deltaY);
    }

    this.syncRenderer();
    if (this.onCursorMove) {
      const imgPt = Geometry.screenToImage(pt.x, pt.y, this.renderer.viewport);
      this.onCursorMove(imgPt, this.renderer.viewport.zoom);
    }
  }

  handlePointerDown(e) {
    if (!this.project.image) return;
    const screenPt = this.getCanvasPoint(e);
    const imgPt = Geometry.screenToImage(screenPt.x, screenPt.y, this.renderer.viewport);

    // AI Assisted point tool
    if (this.activeTool === 'ai-point') {
      if (this.onAiPointClick) {
        this.onAiPointClick(imgPt);
      }
      return;
    }

    // Middle button or Pan tool
    if (e.button === 1 || this.activeTool === 'pan' || e.spaceKey) {
      this.isPanning = true;
      this.panStart = { x: e.clientX, y: e.clientY };
      this.canvas.style.cursor = 'grabbing';
      return;
    }

    if (e.button !== 0) return; // Only primary button for drawing/selecting

    this.isMouseDown = true;

    if (this.activeTool === 'select') {
      const selected = this.project.getSelectedArea();

      // 1. Check if clicking handle of already selected area (only if NOT locked)
      if (selected && !selected.locked) {
        if (selected.type === 'poly') {
          const vIdx = Geometry.hitTestVertex(screenPt, selected.points, this.renderer.viewport, 8);
          if (vIdx !== -1) {
            this.dragTarget = { type: 'vertex', areaId: selected.id, index: vIdx };
            this.dragStartImg = { ...imgPt };
            this.initialShapeState = JSON.parse(JSON.stringify(selected));
            return;
          }
        } else if (selected.type === 'rect') {
          const handle = Geometry.hitTestRectHandles(screenPt, selected.rect, this.renderer.viewport, 8);
          if (handle) {
            this.dragTarget = { type: 'rect-handle', areaId: selected.id, handle };
            this.dragStartImg = { ...imgPt };
            this.initialShapeState = JSON.parse(JSON.stringify(selected));
            return;
          }
        } else if (selected.type === 'circle') {
          const isRadiusHandle = Geometry.hitTestCircleHandle(screenPt, selected.circle, this.renderer.viewport, 8);
          if (isRadiusHandle) {
            this.dragTarget = { type: 'circle-handle', areaId: selected.id };
            this.dragStartImg = { ...imgPt };
            this.initialShapeState = JSON.parse(JSON.stringify(selected));
            return;
          }
        }
      }

      // 2. Hit test shapes (top to bottom)
      let clickedArea = null;
      for (let i = this.project.areas.length - 1; i >= 0; i--) {
        const area = this.project.areas[i];
        if (area.visible === false) continue; // Cannot select hidden area directly on canvas
        if (Geometry.hitTestArea(imgPt, area)) {
          clickedArea = area;
          break;
        }
      }

      if (clickedArea) {
        this.project.selectArea(clickedArea.id);
        if (!clickedArea.locked) {
          this.dragTarget = { type: 'shape', areaId: clickedArea.id };
          this.dragStartImg = { ...imgPt };
          this.initialShapeState = JSON.parse(JSON.stringify(clickedArea));
        } else {
          this.dragTarget = null;
        }
      } else {
        this.project.selectArea(null);
        this.dragTarget = null;
      }
      this.syncRenderer();
    } else if (this.activeTool === 'poly') {
      if (!this.activeDrawing.active) {
        this.activeDrawing = {
          active: true,
          tool: 'poly',
          points: [imgPt],
          currentPoint: imgPt
        };
      } else {
        // Check if clicking close to first point to close poly
        const firstPt = this.activeDrawing.points[0];
        const firstScreen = Geometry.imageToScreen(firstPt.x, firstPt.y, this.renderer.viewport);
        if (this.activeDrawing.points.length >= 3 && Geometry.distance(screenPt, firstScreen) <= 10) {
          this.finishPolygon();
          return;
        }
        this.activeDrawing.points.push(imgPt);
      }
      this.syncRenderer();
    } else if (this.activeTool === 'freehand') {
      this.activeDrawing = {
        active: true,
        tool: 'freehand',
        points: [imgPt]
      };
      this.syncRenderer();
    } else if (this.activeTool === 'rect') {
      this.activeDrawing = {
        active: true,
        tool: 'rect',
        startPt: imgPt,
        rect: { x1: imgPt.x, y1: imgPt.y, x2: imgPt.x, y2: imgPt.y }
      };
      this.syncRenderer();
    } else if (this.activeTool === 'circle') {
      this.activeDrawing = {
        active: true,
        tool: 'circle',
        circle: { cx: imgPt.x, cy: imgPt.y, r: 0 }
      };
      this.syncRenderer();
    }
  }

  handlePointerMove(e) {
    const screenPt = this.getCanvasPoint(e);
    const imgPt = Geometry.screenToImage(screenPt.x, screenPt.y, this.renderer.viewport);

    if (this.onCursorMove) {
      this.onCursorMove(imgPt, this.renderer.viewport.zoom);
    }

    if (this.isPanning) {
      const dx = e.clientX - this.panStart.x;
      const dy = e.clientY - this.panStart.y;
      this.panStart = { x: e.clientX, y: e.clientY };
      this.renderer.pan(dx, dy);
      this.syncRenderer();
      return;
    }

    // Interactive dragging of shapes or handles
    if (this.isMouseDown && this.dragTarget) {
      const dx = imgPt.x - this.dragStartImg.x;
      const dy = imgPt.y - this.dragStartImg.y;
      const initial = this.initialShapeState;

      if (this.dragTarget.type === 'shape') {
        if (initial.type === 'poly') {
          const newPts = initial.points.map(p => ({ x: p.x + dx, y: p.y + dy }));
          this.project.updateArea(this.dragTarget.areaId, { points: newPts }, false);
        } else if (initial.type === 'rect') {
          const newRect = {
            x1: initial.rect.x1 + dx,
            y1: initial.rect.y1 + dy,
            x2: initial.rect.x2 + dx,
            y2: initial.rect.y2 + dy
          };
          this.project.updateArea(this.dragTarget.areaId, { rect: newRect }, false);
        } else if (initial.type === 'circle') {
          const newCircle = {
            cx: initial.circle.cx + dx,
            cy: initial.circle.cy + dy,
            r: initial.circle.r
          };
          this.project.updateArea(this.dragTarget.areaId, { circle: newCircle }, false);
        }
      } else if (this.dragTarget.type === 'vertex') {
        const newPts = [...initial.points];
        newPts[this.dragTarget.index] = { x: initial.points[this.dragTarget.index].x + dx, y: initial.points[this.dragTarget.index].y + dy };
        this.project.updateArea(this.dragTarget.areaId, { points: newPts }, false);
      } else if (this.dragTarget.type === 'rect-handle') {
        const handle = this.dragTarget.handle;
        const r = { ...initial.rect };
        if (handle === 'nw') { r.x1 += dx; r.y1 += dy; }
        else if (handle === 'ne') { r.x2 += dx; r.y1 += dy; }
        else if (handle === 'se') { r.x2 += dx; r.y2 += dy; }
        else if (handle === 'sw') { r.x1 += dx; r.y2 += dy; }
        this.project.updateArea(this.dragTarget.areaId, { rect: r }, false);
      } else if (this.dragTarget.type === 'circle-handle') {
        const dist = Geometry.distance({ x: initial.circle.cx, y: initial.circle.cy }, imgPt);
        this.project.updateArea(this.dragTarget.areaId, { circle: { cx: initial.circle.cx, cy: initial.circle.cy, r: Math.round(dist) } }, false);
      }
      this.syncRenderer();
      return;
    }

    // Active in-progress drawing preview updates
    if (this.activeDrawing.active) {
      if (this.activeDrawing.tool === 'poly') {
        this.activeDrawing.currentPoint = imgPt;
        this.syncRenderer();
      } else if (this.activeDrawing.tool === 'rect' && this.isMouseDown) {
        this.activeDrawing.rect = {
          x1: this.activeDrawing.startPt.x,
          y1: this.activeDrawing.startPt.y,
          x2: imgPt.x,
          y2: imgPt.y
        };
        this.syncRenderer();
      } else if (this.activeDrawing.tool === 'circle' && this.isMouseDown) {
        const r = Math.round(Geometry.distance({ x: this.activeDrawing.circle.cx, y: this.activeDrawing.circle.cy }, imgPt));
        this.activeDrawing.circle.r = r;
        this.syncRenderer();
      } else if (this.activeDrawing.tool === 'freehand' && this.isMouseDown) {
        const pts = this.activeDrawing.points;
        const last = pts[pts.length - 1];
        if (Geometry.distance(last, imgPt) >= 3) {
          pts.push(imgPt);
          this.syncRenderer();
        }
      }
      return;
    }

    this.updateHoverCursor(screenPt, imgPt);
  }

  handlePointerUp(e) {
    if (this.isPanning) {
      this.isPanning = false;
      this.updateCursor();
    }

    if (this.isMouseDown && this.dragTarget) {
      // Record history snapshot after drag finishes
      this.project.pushSnapshot('Transform Shape');
      this.dragTarget = null;
      this.initialShapeState = null;
    }

    this.isMouseDown = false;

    // Complete Rect, Circle or Freehand drawing on mouse up
    if (this.activeDrawing.active) {
      if (this.activeDrawing.tool === 'rect' && this.activeDrawing.rect) {
        const r = this.activeDrawing.rect;
        const norm = Geometry.normalizeRect(r.x1, r.y1, r.x2, r.y2);
        if (norm.x2 - norm.x1 > 4 && norm.y2 - norm.y1 > 4) {
          this.project.addArea({
            type: 'rect',
            name: `Rect ${this.project.areas.length + 1}`,
            rect: norm,
            verified: true,
            source: 'manual'
          });
        }
        this.cancelDrawing();
      } else if (this.activeDrawing.tool === 'circle' && this.activeDrawing.circle) {
        if (this.activeDrawing.circle.r > 4) {
          this.project.addArea({
            type: 'circle',
            name: `Circle ${this.project.areas.length + 1}`,
            circle: { ...this.activeDrawing.circle },
            verified: true,
            source: 'manual'
          });
        }
        this.cancelDrawing();
      } else if (this.activeDrawing.tool === 'freehand' && this.activeDrawing.points.length >= 3) {
        const rawPts = this.activeDrawing.points;
        const simplified = Geometry.simplifyPolygon(rawPts, 2.5);
        const validation = Geometry.validatePolygon(simplified, this.project.imageWidth, this.project.imageHeight);
        if (validation.points.length >= 3) {
          this.project.addArea({
            type: 'poly',
            name: `Freehand ${this.project.areas.length + 1}`,
            points: validation.points,
            verified: true,
            source: 'manual'
          });
        }
        this.cancelDrawing();
      }
    }
  }

  handleDblClick(e) {
    if (this.activeDrawing.active && this.activeDrawing.tool === 'poly') {
      this.finishPolygon();
    }
  }

  updateCursor() {
    if (this.activeTool === 'pan') {
      this.canvas.style.cursor = 'grab';
    } else if (this.activeTool === 'select') {
      this.canvas.style.cursor = 'default';
    } else {
      this.canvas.style.cursor = 'crosshair';
    }
  }

  updateHoverCursor(screenPt, imgPt) {
    if (this.activeTool !== 'select') return;
    const selected = this.project.getSelectedArea();

    if (selected) {
      if (selected.type === 'poly') {
        const vIdx = Geometry.hitTestVertex(screenPt, selected.points, this.renderer.viewport, 8);
        if (vIdx !== -1) {
          this.canvas.style.cursor = 'pointer';
          return;
        }
      } else if (selected.type === 'rect') {
        const handle = Geometry.hitTestRectHandles(screenPt, selected.rect, this.renderer.viewport, 8);
        if (handle) {
          this.canvas.style.cursor = (handle === 'nw' || handle === 'se') ? 'nwse-resize' : 'nesw-resize';
          return;
        }
      } else if (selected.type === 'circle') {
        const isRadiusHandle = Geometry.hitTestCircleHandle(screenPt, selected.circle, this.renderer.viewport, 8);
        if (isRadiusHandle) {
          this.canvas.style.cursor = 'ew-resize';
          return;
        }
      }
    }

    // Check shape hover
    let hovered = false;
    for (const area of this.project.areas) {
      if (Geometry.hitTestArea(imgPt, area)) {
        hovered = true;
        break;
      }
    }

    this.canvas.style.cursor = hovered ? 'move' : 'default';
  }
}
