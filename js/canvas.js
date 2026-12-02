/**
 * canvas.js — High-performance HTML5 Canvas renderer with zoom, pan, and vector overlays
 */

import { Geometry } from './geometry.js';

export class CanvasRenderer {
  constructor(canvasElement, containerElement) {
    this.canvas = canvasElement;
    this.container = containerElement;
    this.ctx = canvasElement.getContext('2d');

    // Viewport transform state
    this.viewport = {
      panX: 0,
      panY: 0,
      zoom: 1.0,
      minZoom: 0.1,
      maxZoom: 10.0
    };

    // Rendering theme colors
    this.colors = {
      defaultFill: 'rgba(59, 130, 246, 0.2)',
      defaultStroke: '#2563eb',
      selectedFill: 'rgba(245, 158, 11, 0.28)',
      selectedStroke: '#f59e0b',
      unverifiedStroke: '#ef4444',
      unverifiedFill: 'rgba(239, 68, 68, 0.2)',
      handleFill: '#ffffff',
      handleStroke: '#1e293b',
      activeHandleFill: '#ef4444',
      drawingStroke: '#10b981',
      drawingFill: 'rgba(16, 185, 129, 0.15)',
      previewLine: '#34d399',
      labelBg: 'rgba(15, 23, 42, 0.85)',
      labelText: '#f8fafc'
    };

    this.dpr = window.devicePixelRatio || 1;
    this.initResizeObserver();
  }

  initResizeObserver() {
    const resize = () => {
      const rect = this.container.getBoundingClientRect();
      const width = Math.max(100, Math.floor(rect.width));
      const height = Math.max(100, Math.floor(rect.height));

      this.canvas.width = width * this.dpr;
      this.canvas.height = height * this.dpr;
      this.canvas.style.width = `${width}px`;
      this.canvas.style.height = `${height}px`;

      this.ctx.resetTransform?.();
      this.ctx.scale(this.dpr, this.dpr);
      this.requestRender();
    };

    const ro = new ResizeObserver(resize);
    ro.observe(this.container);
    window.addEventListener('resize', resize);
    resize();
  }

  get width() {
    return this.canvas.width / this.dpr;
  }

  get height() {
    return this.canvas.height / this.dpr;
  }

  /**
   * Center and fit image into canvas container
   */
  fitToScreen(imageWidth, imageHeight) {
    if (!imageWidth || !imageHeight) return;
    const padding = 40;
    const availableW = this.width - padding * 2;
    const availableH = this.height - padding * 2;

    const scaleX = availableW / imageWidth;
    const scaleY = availableH / imageHeight;
    const zoom = Math.min(scaleX, scaleY, 1.0); // Don't upscale past 100% on fit unless smaller

    this.viewport.zoom = Math.max(this.viewport.minZoom, Math.min(this.viewport.maxZoom, zoom));
    this.viewport.panX = Math.round((this.width - imageWidth * this.viewport.zoom) / 2);
    this.viewport.panY = Math.round((this.height - imageHeight * this.viewport.zoom) / 2);

    this.requestRender();
  }

  resetZoom(imageWidth, imageHeight) {
    this.viewport.zoom = 1.0;
    if (imageWidth && imageHeight) {
      this.viewport.panX = Math.round((this.width - imageWidth) / 2);
      this.viewport.panY = Math.round((this.height - imageHeight) / 2);
    } else {
      this.viewport.panX = 0;
      this.viewport.panY = 0;
    }
    this.requestRender();
  }

  zoomAt(screenX, screenY, delta) {
    const oldZoom = this.viewport.zoom;
    const zoomFactor = delta < 0 ? 1.15 : 1 / 1.15;
    let newZoom = oldZoom * zoomFactor;
    newZoom = Math.max(this.viewport.minZoom, Math.min(this.viewport.maxZoom, newZoom));

    // Keep point under cursor invariant
    this.viewport.panX = screenX - (screenX - this.viewport.panX) * (newZoom / oldZoom);
    this.viewport.panY = screenY - (screenY - this.viewport.panY) * (newZoom / oldZoom);
    this.viewport.zoom = newZoom;

    this.requestRender();
  }

  pan(dx, dy) {
    this.viewport.panX += dx;
    this.viewport.panY += dy;
    this.requestRender();
  }

  requestRender() {
    if (this._rafId) cancelAnimationFrame(this._rafId);
    this._rafId = requestAnimationFrame(() => this.render());
  }

  setRenderState(state) {
    this._currentState = state;
    this.requestRender();
  }

  /**
   * Main render method
   */
  render() {
    const ctx = this.ctx;
    const state = this._currentState;
    const width = this.width;
    const height = this.height;

    // Clear background
    ctx.clearRect(0, 0, width, height);

    // Draw workspace background grid/checkerboard
    this.drawBackground(ctx, width, height);

    if (!state || !state.image) {
      this.drawEmptyPlaceholder(ctx, width, height);
      return;
    }

    const { image, areas, selectedAreaId, drawingState } = state;
    const { panX, panY, zoom } = this.viewport;

    ctx.save();
    // Apply viewport transform
    ctx.translate(panX, panY);
    ctx.scale(zoom, zoom);

    // 1. Draw image
    ctx.imageSmoothingEnabled = zoom < 2.5; // Nearest neighbor when zoomed close for crisp pixel precision
    ctx.drawImage(image, 0, 0, image.naturalWidth, image.naturalHeight);

    // Image border drop-shadow line
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.lineWidth = 1 / zoom;
    ctx.strokeRect(0, 0, image.naturalWidth, image.naturalHeight);

    ctx.restore();

    // 2. Draw Vector Areas in screen space (to maintain crisp lines and handles regardless of zoom)
    if (areas && areas.length > 0) {
      for (const area of areas) {
        if (area.visible === false) continue; // Respect layer visibility
        const isSelected = area.id === selectedAreaId;
        this.drawArea(ctx, area, isSelected);
      }
    }

    // 3. Draw Active Drawing In-Progress (e.g. poly line rubber-band, freehand)
    if (drawingState && drawingState.active) {
      this.drawActiveDrawing(ctx, drawingState);
    }

    // Notify listeners (e.g. scrollbars) of viewport changes
    if (this.onViewportChange) {
      this.onViewportChange(this.viewport);
    }
  }

  drawBackground(ctx, width, height) {
    // Subtle modern dark workspace background
    ctx.fillStyle = '#0b0f19';
    ctx.fillRect(0, 0, width, height);

    // Subtle dot grid
    ctx.fillStyle = '#1e293b';
    const dotSpacing = 24;
    const offsetX = Math.floor(this.viewport.panX % dotSpacing);
    const offsetY = Math.floor(this.viewport.panY % dotSpacing);

    for (let x = offsetX; x < width; x += dotSpacing) {
      for (let y = offsetY; y < height; y += dotSpacing) {
        ctx.fillRect(x, y, 1.5, 1.5);
      }
    }
  }

  drawEmptyPlaceholder(ctx, width, height) {
    ctx.fillStyle = '#64748b';
    ctx.font = '500 16px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('No image loaded', width / 2, height / 2 - 12);
    ctx.font = '400 13px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillStyle = '#475569';
    ctx.fillText('Drag & drop an image here, or click "Upload Image"', width / 2, height / 2 + 16);
  }

  drawArea(ctx, area, isSelected) {
    const isUnverified = area.verified === false;
    const isLocked = area.locked === true;

    // Use custom area colors if provided, otherwise standard theme tokens
    let fillStyle = area.fillColor || (isSelected ? this.colors.selectedFill : (isUnverified ? this.colors.unverifiedFill : this.colors.defaultFill));
    let strokeStyle = area.strokeColor || (isSelected ? this.colors.selectedStroke : (isUnverified ? this.colors.unverifiedStroke : this.colors.defaultStroke));

    ctx.save();
    ctx.fillStyle = fillStyle;
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = isSelected ? 2.5 : 1.5;

    if (isUnverified) {
      ctx.setLineDash([6, 4]);
    } else if (isLocked) {
      ctx.setLineDash([2, 2]);
    } else {
      ctx.setLineDash([]);
    }

    let centerScreen = null;

    if (area.type === 'poly' && area.points && area.points.length >= 3) {
      ctx.beginPath();
      const p0 = Geometry.imageToScreen(area.points[0].x, area.points[0].y, this.viewport);
      ctx.moveTo(p0.x, p0.y);
      let sumX = p0.x, sumY = p0.y;

      for (let i = 1; i < area.points.length; i++) {
        const p = Geometry.imageToScreen(area.points[i].x, area.points[i].y, this.viewport);
        ctx.lineTo(p.x, p.y);
        sumX += p.x;
        sumY += p.y;
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      centerScreen = { x: sumX / area.points.length, y: sumY / area.points.length };

      if (isSelected && !isLocked) {
        for (const pt of area.points) {
          const sp = Geometry.imageToScreen(pt.x, pt.y, this.viewport);
          this.drawHandle(ctx, sp.x, sp.y);
        }
      }
    } else if (area.type === 'rect' && area.rect) {
      const r = area.rect;
      const p1 = Geometry.imageToScreen(Math.min(r.x1, r.x2), Math.min(r.y1, r.y2), this.viewport);
      const p2 = Geometry.imageToScreen(Math.max(r.x1, r.x2), Math.max(r.y1, r.y2), this.viewport);
      const w = p2.x - p1.x;
      const h = p2.y - p1.y;

      ctx.beginPath();
      ctx.rect(p1.x, p1.y, w, h);
      ctx.fill();
      ctx.stroke();

      centerScreen = { x: p1.x + w / 2, y: p1.y + h / 2 };

      if (isSelected && !isLocked) {
        this.drawHandle(ctx, p1.x, p1.y);
        this.drawHandle(ctx, p1.x + w, p1.y);
        this.drawHandle(ctx, p1.x + w, p1.y + h);
        this.drawHandle(ctx, p1.x, p1.y + h);
      }
    } else if (area.type === 'circle' && area.circle) {
      const c = area.circle;
      const center = Geometry.imageToScreen(c.cx, c.cy, this.viewport);
      const screenR = c.r * this.viewport.zoom;

      ctx.beginPath();
      ctx.arc(center.x, center.y, screenR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      centerScreen = center;

      if (isSelected && !isLocked) {
        // Radius handle
        this.drawHandle(ctx, center.x + screenR, center.y);
        // Center handle
        this.drawHandle(ctx, center.x, center.y, 3.5);
      }
    }

    // Draw label & status
    if (centerScreen && (isSelected || this.viewport.zoom >= 0.7)) {
      const confStr = (isUnverified && area.confidence) ? `[${Math.round(area.confidence * 100)}%] ` : '';
      const label = `${isLocked ? '🔒 ' : ''}${isUnverified ? '🤖 ' + confStr : ''}${area.name || area.id}`;
      this.drawLabel(ctx, label, centerScreen.x, centerScreen.y, isSelected, isUnverified);
    }

    ctx.restore();
  }

  drawHandle(ctx, x, y, radius = 5) {
    ctx.save();
    ctx.setLineDash([]);
    ctx.fillStyle = this.colors.handleFill;
    ctx.strokeStyle = this.colors.handleStroke;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  drawLabel(ctx, text, x, y, isSelected, isUnverified = false) {
    if (!text) return;
    ctx.save();
    ctx.setLineDash([]);
    ctx.font = '600 11px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    const padding = 5;
    const metrics = ctx.measureText(text);
    const w = metrics.width + padding * 2;
    const h = 18;

    let bg = isSelected ? '#f59e0b' : (isUnverified ? '#dc2626' : 'rgba(15, 23, 42, 0.85)');
    let textCol = isSelected ? '#0f172a' : '#f8fafc';

    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - h / 2, w, h, 3);
    ctx.fill();

    ctx.fillStyle = textCol;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  drawActiveDrawing(ctx, drawing) {
    const { tool, points, currentPoint, rect, circle } = drawing;

    ctx.save();
    ctx.fillStyle = this.colors.drawingFill;
    ctx.strokeStyle = this.colors.drawingStroke;
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);

    if (tool === 'poly' && points && points.length > 0) {
      ctx.beginPath();
      const p0 = Geometry.imageToScreen(points[0].x, points[0].y, this.viewport);
      ctx.moveTo(p0.x, p0.y);
      this.drawHandle(ctx, p0.x, p0.y, 6); // First point snap target

      for (let i = 1; i < points.length; i++) {
        const p = Geometry.imageToScreen(points[i].x, points[i].y, this.viewport);
        ctx.lineTo(p.x, p.y);
        this.drawHandle(ctx, p.x, p.y, 4);
      }

      if (currentPoint) {
        const currScreen = Geometry.imageToScreen(currentPoint.x, currentPoint.y, this.viewport);
        ctx.lineTo(currScreen.x, currScreen.y);
      }
      ctx.stroke();
    } else if (tool === 'rect' && rect) {
      const p1 = Geometry.imageToScreen(Math.min(rect.x1, rect.x2), Math.min(rect.y1, rect.y2), this.viewport);
      const p2 = Geometry.imageToScreen(Math.max(rect.x1, rect.x2), Math.max(rect.y1, rect.y2), this.viewport);
      const w = p2.x - p1.x;
      const h = p2.y - p1.y;

      ctx.beginPath();
      ctx.rect(p1.x, p1.y, w, h);
      ctx.fill();
      ctx.stroke();
    } else if (tool === 'circle' && circle) {
      const center = Geometry.imageToScreen(circle.cx, circle.cy, this.viewport);
      const screenR = circle.r * this.viewport.zoom;

      ctx.beginPath();
      ctx.arc(center.x, center.y, screenR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (tool === 'freehand' && points && points.length > 1) {
      ctx.beginPath();
      const p0 = Geometry.imageToScreen(points[0].x, points[0].y, this.viewport);
      ctx.moveTo(p0.x, p0.y);
      for (let i = 1; i < points.length; i++) {
        const p = Geometry.imageToScreen(points[i].x, points[i].y, this.viewport);
        ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    }

    ctx.restore();
  }
}
