/**
 * scrollbar.js — Interactive Map Viewport Scrollbars (Horizontal & Vertical)
 * Provides visual, draggable, track-clickable scrollbars synchronized with HTML5 Canvas pan & zoom.
 */

export class MapScrollbar {
  constructor(containerElement, renderer, project) {
    this.container = containerElement;
    this.renderer = renderer;
    this.project = project;

    // DOM Elements
    this.trackV = document.getElementById('map-scrollbar-v');
    this.thumbV = document.getElementById('map-scrollbar-v-thumb');
    this.trackH = document.getElementById('map-scrollbar-h');
    this.thumbH = document.getElementById('map-scrollbar-h-thumb');
    this.corner = document.getElementById('map-scrollbar-corner');

    // Drag state
    this.draggingV = false;
    this.draggingH = false;
    this.dragStartCoord = 0;
    this.dragStartPan = 0;

    this.minThumbSize = 28;

    this.bindEvents();

    // Hook into renderer viewport notifications
    this.renderer.onViewportChange = () => this.update();
    this.update();
  }

  bindEvents() {
    // 1. Vertical Thumb Dragging
    this.thumbV.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      e.preventDefault();
      this.draggingV = true;
      this.thumbV.classList.add('dragging');
      this.thumbV.setPointerCapture(e.pointerId);
      this.dragStartCoord = e.clientY;
      this.dragStartPan = this.renderer.viewport.panY;
    });

    this.thumbV.addEventListener('pointermove', (e) => {
      if (!this.draggingV) return;
      e.preventDefault();
      const deltaY = e.clientY - this.dragStartCoord;
      this.handleThumbDrag(deltaY, 'v');
    });

    const endDragV = (e) => {
      if (!this.draggingV) return;
      this.draggingV = false;
      this.thumbV.classList.remove('dragging');
      try { this.thumbV.releasePointerCapture(e.pointerId); } catch (_) {}
    };
    this.thumbV.addEventListener('pointerup', endDragV);
    this.thumbV.addEventListener('pointercancel', endDragV);

    // 2. Horizontal Thumb Dragging
    this.thumbH.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      e.preventDefault();
      this.draggingH = true;
      this.thumbH.classList.add('dragging');
      this.thumbH.setPointerCapture(e.pointerId);
      this.dragStartCoord = e.clientX;
      this.dragStartPan = this.renderer.viewport.panX;
    });

    this.thumbH.addEventListener('pointermove', (e) => {
      if (!this.draggingH) return;
      e.preventDefault();
      const deltaX = e.clientX - this.dragStartCoord;
      this.handleThumbDrag(deltaX, 'h');
    });

    const endDragH = (e) => {
      if (!this.draggingH) return;
      this.draggingH = false;
      this.thumbH.classList.remove('dragging');
      try { this.thumbH.releasePointerCapture(e.pointerId); } catch (_) {}
    };
    this.thumbH.addEventListener('pointerup', endDragH);
    this.thumbH.addEventListener('pointercancel', endDragH);

    // 3. Track Click (Jump to Position)
    this.trackV.addEventListener('pointerdown', (e) => {
      if (e.target === this.thumbV) return;
      const rect = this.trackV.getBoundingClientRect();
      const clickY = e.clientY - rect.top;
      this.jumpToTrackPosition(clickY, 'v');
    });

    this.trackH.addEventListener('pointerdown', (e) => {
      if (e.target === this.thumbH) return;
      const rect = this.trackH.getBoundingClientRect();
      const clickX = e.clientX - rect.left;
      this.jumpToTrackPosition(clickX, 'h');
    });
  }

  handleThumbDrag(deltaPx, orientation) {
    const metrics = this.getMetrics();
    if (!metrics) return;

    if (orientation === 'v') {
      const trackSize = this.trackV.clientHeight;
      const availableTrack = Math.max(1, trackSize - metrics.thumbH);
      const scrollableSpan = metrics.totalH - metrics.viewportH;
      if (scrollableSpan <= 0) return;

      const dragRatio = scrollableSpan / availableTrack;
      const targetPan = this.dragStartPan - (deltaPx * dragRatio);
      this.renderer.viewport.panY = targetPan;
      this.renderer.requestRender();
      this.update();
    } else {
      const trackSize = this.trackH.clientWidth;
      const availableTrack = Math.max(1, trackSize - metrics.thumbW);
      const scrollableSpan = metrics.totalW - metrics.viewportW;
      if (scrollableSpan <= 0) return;

      const dragRatio = scrollableSpan / availableTrack;
      const targetPan = this.dragStartPan - (deltaPx * dragRatio);
      this.renderer.viewport.panX = targetPan;
      this.renderer.requestRender();
      this.update();
    }
  }

  jumpToTrackPosition(clickPx, orientation) {
    const metrics = this.getMetrics();
    if (!metrics) return;

    if (orientation === 'v') {
      const trackSize = this.trackV.clientHeight;
      const thumbSize = metrics.thumbH;
      const availableTrack = Math.max(1, trackSize - thumbSize);
      const targetThumbPos = Math.max(0, Math.min(availableTrack, clickPx - thumbSize / 2));
      const progress = targetThumbPos / availableTrack;
      const scrollableSpan = metrics.totalH - metrics.viewportH;
      
      this.renderer.viewport.panY = -(progress * scrollableSpan - metrics.padY);
      this.renderer.requestRender();
      this.update();
    } else {
      const trackSize = this.trackH.clientWidth;
      const thumbSize = metrics.thumbW;
      const availableTrack = Math.max(1, trackSize - thumbSize);
      const targetThumbPos = Math.max(0, Math.min(availableTrack, clickPx - thumbSize / 2));
      const progress = targetThumbPos / availableTrack;
      const scrollableSpan = metrics.totalW - metrics.viewportW;

      this.renderer.viewport.panX = -(progress * scrollableSpan - metrics.padX);
      this.renderer.requestRender();
      this.update();
    }
  }

  getMetrics() {
    const state = this.renderer._currentState;
    if (!state || !state.image) return null;

    const img = state.image;
    const { panX, panY, zoom } = this.renderer.viewport;
    const viewportW = this.renderer.width;
    const viewportH = this.renderer.height;
    const contentW = img.naturalWidth * zoom;
    const contentH = img.naturalHeight * zoom;

    // Generous scroll margins so the map is never clamped awkwardly
    const padX = Math.max(40, viewportW * 0.2);
    const padY = Math.max(40, viewportH * 0.2);

    const minX = Math.min(-padX, panX);
    const maxX = Math.max(viewportW + padX, panX + contentW);
    const totalW = maxX - minX;

    const minY = Math.min(-padY, panY);
    const maxY = Math.max(viewportH + padY, panY + contentH);
    const totalH = maxY - minY;

    const trackW = this.trackH.clientWidth || 100;
    const trackH = this.trackV.clientHeight || 100;

    const ratioW = Math.min(1.0, viewportW / totalW);
    const thumbW = Math.max(this.minThumbSize, Math.min(trackW, trackW * ratioW));

    const ratioH = Math.min(1.0, viewportH / totalH);
    const thumbH = Math.max(this.minThumbSize, Math.min(trackH, trackH * ratioH));

    return {
      viewportW, viewportH,
      contentW, contentH,
      padX, padY,
      minX, maxX, totalW,
      minY, maxY, totalH,
      thumbW, thumbH,
      panX, panY
    };
  }

  update() {
    const metrics = this.getMetrics();
    if (!metrics) {
      this.trackV.style.display = 'none';
      this.trackH.style.display = 'none';
      if (this.corner) this.corner.style.display = 'none';
      return;
    }

    this.trackV.style.display = 'block';
    this.trackH.style.display = 'block';
    if (this.corner) this.corner.style.display = 'block';

    const trackW = this.trackH.clientWidth;
    const trackH = this.trackV.clientHeight;

    // Horizontal thumb positioning
    const scrollableW = metrics.totalW - metrics.viewportW;
    const progressX = scrollableW > 0 ? Math.max(0, Math.min(1.0, (metrics.padX - metrics.panX) / scrollableW)) : 0;
    const availableTrackW = Math.max(0, trackW - metrics.thumbW);
    const thumbLeft = Math.round(progressX * availableTrackW);

    this.thumbH.style.width = `${Math.round(metrics.thumbW)}px`;
    this.thumbH.style.left = `${thumbLeft}px`;

    // Vertical thumb positioning
    const scrollableH = metrics.totalH - metrics.viewportH;
    const progressY = scrollableH > 0 ? Math.max(0, Math.min(1.0, (metrics.padY - metrics.panY) / scrollableH)) : 0;
    const availableTrackH = Math.max(0, trackH - metrics.thumbH);
    const thumbTop = Math.round(progressY * availableTrackH);

    this.thumbV.style.height = `${Math.round(metrics.thumbH)}px`;
    this.thumbV.style.top = `${thumbTop}px`;
  }
}
