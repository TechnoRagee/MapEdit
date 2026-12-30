/**
 * app.js — Main Application Orchestrator for AI Image Map Editor (V2 Advanced)
 */

import { ProjectState } from './project.js';
import { CanvasRenderer } from './canvas.js';
import { DrawingController } from './drawing.js';
import { ExportService } from './export.js';
import { PreviewModal } from './preview.js';
import { Geometry } from './geometry.js';
import { AiService } from './ai.js';
import { MapScrollbar } from './scrollbar.js';
import { BulkLinkService } from './bulk_link.js';

class App {
  constructor() {
    this.project = new ProjectState();
    this.ai = new AiService();

    // DOM Elements
    this.canvasEl = document.getElementById('map-canvas');
    this.canvasContainer = document.getElementById('canvas-container');
    this.renderer = new CanvasRenderer(this.canvasEl, this.canvasContainer);
    this.drawing = new DrawingController(this.renderer, this.project);
    this.scrollbar = new MapScrollbar(this.canvasContainer, this.renderer, this.project);

    // Modals
    this.previewModal = new PreviewModal(document.getElementById('preview-modal'), this.project);
    this.exportModal = document.getElementById('export-modal');
    this.importModal = document.getElementById('import-modal');

    // UI elements
    this.initUI();
    this.bindEvents();
    this.bindPropertiesPanel();
    this.bindLayersPanel();
    this.bindSidebarDrawer();
    this.initImportModalEvents();
    this.initAiFeatures();
    this.initQualityControl();
    this.initBatchProcessing();
    this.initVersionHistory();
    this.initBulkLinkModal();

    // Load initial map into workspace
    this.project.loadImageUrl('Map/Karnataka-Index-Map.jpg', 'Karnataka-Index-Map.jpg')
      .catch(() => this.project.loadDemoImage());
  }

  initUI() {
    // Toolbar buttons
    this.toolButtons = document.querySelectorAll('.tool-btn[data-tool]');
    this.undoBtn = document.getElementById('btn-undo');
    this.redoBtn = document.getElementById('btn-redo');

    // Status bar
    this.statusZoom = document.getElementById('status-zoom');
    this.statusDims = document.getElementById('status-dims');
    this.statusAreas = document.getElementById('status-areas');
    this.statusCoords = document.getElementById('status-coords');

    // File inputs
    this.imageFileInput = document.getElementById('file-input-image');
    this.projectFileInput = document.getElementById('file-input-project');
    this.htmlFileInput = document.getElementById('file-input-html');

    // Properties panel fields
    this.propId = document.getElementById('prop-id');
    this.propName = document.getElementById('prop-name');
    this.propType = document.getElementById('prop-type');
    this.propCoords = document.getElementById('prop-coords');
    this.propAreaSize = document.getElementById('prop-area-size');
    this.propHref = document.getElementById('prop-href');
    this.propAlt = document.getElementById('prop-alt');
    this.propTitle = document.getElementById('prop-title');
    this.propTarget = document.getElementById('prop-target');
    this.propFillColor = document.getElementById('prop-fill-color');
    this.propStrokeColor = document.getElementById('prop-stroke-color');
    this.propVerified = document.getElementById('prop-verified');
    this.propLocked = document.getElementById('prop-locked');
    this.btnDeleteArea = document.getElementById('btn-delete-area');
    this.emptyPropsMsg = document.getElementById('empty-props-msg');
    this.propsEmptyMsg = document.getElementById('empty-props-msg');
    this.propsForm = document.getElementById('props-form');
    this.propPointsCount = document.getElementById('prop-points-count');
    this.propSelectedBadge = document.getElementById('prop-selected-badge');

    // Template elements
    this.templateInput = document.getElementById('template-input');
    this.btnApplyTemplate = document.getElementById('btn-apply-template');

    // Tab buttons & views
    this.tabBtnProps = document.getElementById('tab-btn-props');
    this.tabBtnLayers = document.getElementById('tab-btn-layers');
    this.panelViewProps = document.getElementById('panel-view-props');
    this.panelViewLayers = document.getElementById('panel-view-layers');
    this.layersList = document.getElementById('layers-list');
    this.layersEmptyMsg = document.getElementById('layers-empty-msg');
    this.layersEmptyText = document.getElementById('layers-empty-text');
    this.layersBadge = document.getElementById('layers-badge');
    this.layersSearchInput = document.getElementById('layers-search-input');
    this.btnClearLayersSearch = document.getElementById('btn-clear-layers-search');
    this.layersCounterInfo = document.getElementById('layers-counter-info');
    this.btnBulkLink = document.getElementById('btn-bulk-link');
    this.btnPropBulkLink = document.getElementById('btn-prop-bulk-link');
    this.btnQuickBulkLink = document.getElementById('btn-quick-bulk-link');
    this.layerSearchQuery = '';

    // AI Detection Elements
    this.btnAiDetect = document.getElementById('btn-ai-detect');
    this.aiReviewBanner = document.getElementById('ai-review-banner');
    this.aiBannerText = document.getElementById('ai-banner-text');
    this.btnAiAcceptAll = document.getElementById('btn-ai-accept-all');
    this.btnAiRejectAll = document.getElementById('btn-ai-reject-all');
    this.aiCandidateBox = document.getElementById('ai-candidate-box');
    this.aiConfBadge = document.getElementById('ai-conf-badge');
    this.btnAcceptArea = document.getElementById('btn-accept-area');
    this.btnRejectArea = document.getElementById('btn-reject-area');

    // Quality Control & Topology Validation Elements
    this.btnQc = document.getElementById('btn-qc');
    this.qcBadge = document.getElementById('qc-badge');
    this.modalQc = document.getElementById('modal-qc');
    this.propIssueBox = document.getElementById('prop-issue-box');
    this.propIssueDesc = document.getElementById('prop-issue-desc');
    this.btnAutoRepairSingle = document.getElementById('btn-auto-repair-single');
    this.btnMergeSelected = document.getElementById('btn-merge-selected');
    this.btnQcRunLayers = document.getElementById('btn-qc-run-layers');

    // Batch Processing Elements
    this.btnBatch = document.getElementById('btn-batch');
    this.modalBatch = document.getElementById('modal-batch');
    this.selectedAreaIds = new Set();

    // Stage 5: Version History Elements
    this.btnHistory = document.getElementById('btn-history');
    this.historyBadge = document.getElementById('history-badge');
    this.modalHistory = document.getElementById('modal-history');
    this._selectedCheckpointId = null;
  }

  bindEvents() {
    // Toolbar buttons tool switching
    this.toolButtons.forEach(btn => {
      btn.addEventListener('click', () => {
        const tool = btn.dataset.tool;
        this.toolButtons.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.drawing.setTool(tool);
      });
    });

    // Synchronize toolbar UI when tool changes via keyboard or code
    this.drawing.onToolChange = (tool) => {
      this.toolButtons.forEach(b => {
        b.classList.toggle('active', b.dataset.tool === tool);
      });
    };

    // Top action bar buttons
    document.getElementById('btn-new').addEventListener('click', () => {
      if (confirm('Create a new project? Any unsaved changes will be lost.')) {
        this.project = new ProjectState();
        this.drawing.project = this.project;
        this.previewModal.project = this.project;
        this.drawing.bindEvents();
        this.bindPropertiesPanel();
        this.project.loadDemoImage();
      }
    });

    document.getElementById('btn-upload-image').addEventListener('click', () => {
      this.imageFileInput.click();
    });

    this.imageFileInput.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (file) {
        this.project.loadImage(file).catch(err => alert(err.message));
      }
      this.imageFileInput.value = '';
    });

    document.getElementById('btn-load-karnataka')?.addEventListener('click', () => {
      this.project.loadImageUrl('Map/Karnataka-Index-Map.jpg', 'Karnataka-Index-Map.jpg')
        .catch(err => alert(err.message));
    });

    document.getElementById('btn-load-kerala')?.addEventListener('click', () => {
      this.project.loadImageUrl('Map/Kerala-Index-Map.jpg', 'Kerala-Index-Map.jpg')
        .catch(err => alert(err.message));
    });

    document.getElementById('btn-open-project').addEventListener('click', () => {
      this.projectFileInput.click();
    });

    this.projectFileInput.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (file) {
        const reader = new FileReader();
        reader.onload = (evt) => {
          try {
            this.project.loadProjectJson(evt.target.result);
          } catch (err) {
            alert('Failed to load project: ' + err.message);
          }
        };
        reader.readAsText(file);
      }
      this.projectFileInput.value = '';
    });

    // Import HTML button
    document.getElementById('btn-import-html').addEventListener('click', () => {
      this.importModal.classList.remove('hidden');
    });

    // Undo / Redo
    this.undoBtn.addEventListener('click', () => this.project.undo());
    this.redoBtn.addEventListener('click', () => this.project.redo());

    // Zoom shortcuts
    document.getElementById('btn-zoom-fit').addEventListener('click', () => {
      this.renderer.fitToScreen(this.project.imageWidth, this.project.imageHeight);
      this.drawing.syncRenderer();
      this.updateStatusZoom();
    });

    document.getElementById('btn-zoom-100').addEventListener('click', () => {
      this.renderer.resetZoom(this.project.imageWidth, this.project.imageHeight);
      this.drawing.syncRenderer();
      this.updateStatusZoom();
    });

    // Preview & Export (Quick Actions Bar)
    document.getElementById('btn-quick-preview')?.addEventListener('click', () => this.previewModal.show());
    document.getElementById('btn-quick-export')?.addEventListener('click', () => this.showExportModal());

    this.initExportModalEvents();

    // Drag and drop image onto canvas
    const dropZone = this.canvasContainer;
    ['dragenter', 'dragover'].forEach(name => {
      dropZone.addEventListener(name, (e) => {
        e.preventDefault();
        dropZone.classList.add('drag-over');
      });
    });

    ['dragleave', 'drop'].forEach(name => {
      dropZone.addEventListener(name, (e) => {
        e.preventDefault();
        dropZone.classList.remove('drag-over');
      });
    });

    dropZone.addEventListener('drop', (e) => {
      const file = e.dataTransfer?.files?.[0];
      if (file && file.type.startsWith('image/')) {
        this.project.loadImage(file).catch(err => alert(err.message));
      }
    });

    // Project state listeners
    this.project.on('history-change', ({ canUndo, canRedo }) => {
      this.undoBtn.disabled = !canUndo;
      this.redoBtn.disabled = !canRedo;
    });

    this.project.on('image-loaded', (meta) => {
      this.statusDims.textContent = `Image: ${meta.width} × ${meta.height} px`;
      this.statusAreas.textContent = `Areas: ${this.project.areas.length}`;
      this.updateStatusZoom();
      this.renderLayers();
    });

    this.project.on('change', () => {
      this.statusAreas.textContent = `Areas: ${this.project.areas.length}`;
      this.renderLayers();
    });

    // Cursor position tracker
    this.drawing.onCursorMove = (imgPt, zoom) => {
      this.statusCoords.textContent = `X: ${imgPt.x}, Y: ${imgPt.y}`;
      this.statusZoom.textContent = `${Math.round(zoom * 100)}%`;
    };

    // Sidebar tab switching
    this.tabBtnProps.addEventListener('click', () => {
      this.tabBtnProps.classList.add('active');
      this.tabBtnLayers.classList.remove('active');
      this.panelViewProps.classList.remove('hidden');
      this.panelViewLayers.classList.add('hidden');
    });

    this.tabBtnLayers.addEventListener('click', () => {
      this.tabBtnLayers.classList.add('active');
      this.tabBtnProps.classList.remove('active');
      this.panelViewLayers.classList.remove('hidden');
      this.panelViewProps.classList.add('hidden');
    });
  }

  updateStatusZoom() {
    this.statusZoom.textContent = `${Math.round(this.renderer.viewport.zoom * 100)}%`;
  }

  updatePropertiesPanel(area) {
    if (!area) {
      this.emptyPropsMsg.classList.remove('hidden');
      this.propsForm.classList.add('hidden');
      return;
    }

    this.emptyPropsMsg.classList.add('hidden');
    this.propsForm.classList.remove('hidden');

    this.propId.value = area.id;
    this.propName.value = area.name || '';
    this.propType.textContent = (area.type || '').toUpperCase();
    this.propCoords.value = Geometry.formatCoords(area);
    this.propHref.value = area.href || '';
    this.propAlt.value = area.alt || '';
    this.propTitle.value = area.title || '';
    this.propTarget.value = area.target || '_self';
    this.propVerified.checked = area.verified !== false;
    this.propLocked.checked = area.locked === true;

    // AI Candidate Review Box visibility
    if (area.verified === false) {
      this.aiCandidateBox?.classList.remove('hidden');
      if (this.aiConfBadge) {
        this.aiConfBadge.textContent = `${Math.round((area.confidence || 0.85) * 100)}%`;
      }
    } else {
      this.aiCandidateBox?.classList.add('hidden');
    }

    // Check for topology validation issues
    if (area.validationIssues && area.validationIssues.length > 0) {
      this.propIssueBox?.classList.remove('hidden');
      if (this.propIssueDesc) {
        this.propIssueDesc.textContent = area.validationIssues.map(iss => iss.message).join(' ');
      }
    } else {
      this.propIssueBox?.classList.add('hidden');
    }

    // Color pickers (extract hex or fallback)
    this.propFillColor.value = area.fillColor ? this.rgbaToHex(area.fillColor) : '#3b82f6';
    this.propStrokeColor.value = area.strokeColor ? this.rgbaToHex(area.strokeColor) : '#2563eb';

    // Calculate area in square pixels
    let areaPx = 0;
    if (area.type === 'poly' && area.points) {
      areaPx = Math.round(Geometry.calculatePolygonArea(area.points));
    } else if (area.type === 'rect' && area.rect) {
      const w = Math.abs(area.rect.x2 - area.rect.x1);
      const h = Math.abs(area.rect.y2 - area.rect.y1);
      areaPx = Math.round(w * h);
    } else if (area.type === 'circle' && area.circle) {
      areaPx = Math.round(Math.PI * area.circle.r * area.circle.r);
    }
    this.propAreaSize.textContent = `Area: ${areaPx.toLocaleString()} px²`;
  }

  bindPropertiesPanel() {
    this.project.on('area-selected', (area) => {
      this.updatePropertiesPanel(area);
    });

    const updateField = (field, value) => {
      if (this.project.selectedAreaId) {
        this.project.updateArea(this.project.selectedAreaId, { [field]: value });
      }
    };

    this.propName.addEventListener('input', (e) => {
      const newName = e.target.value;
      // Automatically synchronize Alt Text and Tooltip Title with the same name
      this.propAlt.value = newName;
      this.propTitle.value = newName;
      if (this.project.selectedAreaId) {
        this.project.updateArea(this.project.selectedAreaId, {
          name: newName,
          alt: newName,
          title: newName
        });
      }
    });

    this.propHref.addEventListener('input', (e) => updateField('href', e.target.value));
    this.propAlt.addEventListener('input', (e) => updateField('alt', e.target.value));
    this.propTitle.addEventListener('input', (e) => updateField('title', e.target.value));
    this.propTarget.addEventListener('change', (e) => updateField('target', e.target.value));
    this.propVerified.addEventListener('change', (e) => updateField('verified', e.target.checked));
    this.propLocked.addEventListener('change', (e) => updateField('locked', e.target.checked));

    this.propFillColor.addEventListener('input', (e) => {
      const hex = e.target.value;
      const rgba = this.hexToRgba(hex, 0.35);
      updateField('fillColor', rgba);
    });

    this.propStrokeColor.addEventListener('input', (e) => {
      updateField('strokeColor', e.target.value);
    });

    // Apply URL template
    this.btnApplyTemplate.addEventListener('click', () => {
      const template = this.templateInput.value.trim();
      if (!template) {
        alert('Please enter a URL template, e.g. https://example.com/{name}');
        return;
      }
      if (this.project.selectedAreaId) {
        const area = this.project.getSelectedArea();
        const url = ExportService.applyUrlTemplate(template, area);
        updateField('href', url);
        this.propHref.value = url;
      }
    });

    this.btnDeleteArea.addEventListener('click', () => {
      if (this.project.selectedAreaId) {
        this.project.deleteArea(this.project.selectedAreaId);
      }
    });
  }

  rgbaToHex(color) {
    if (!color) return '#3b82f6';
    if (color.startsWith('#')) return color.substring(0, 7);
    return '#3b82f6';
  }

  hexToRgba(hex, alpha = 0.3) {
    let c = hex.replace('#', '');
    if (c.length === 3) c = c.split('').map(x => x + x).join('');
    const num = parseInt(c, 16);
    return `rgba(${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}, ${alpha})`;
  }

  bindLayersPanel() {
    this.renderLayers();

    this.btnMergeSelected?.addEventListener('click', () => {
      const ids = Array.from(this.selectedAreaIds);
      if (ids.length < 2) return;
      let currentId = ids[0];
      for (let i = 1; i < ids.length; i++) {
        const merged = this.project.mergeAreas(currentId, ids[i]);
        if (merged) currentId = merged.id;
      }
      this.selectedAreaIds.clear();
      this.selectedAreaIds.add(currentId);
      if (this.btnMergeSelected) this.btnMergeSelected.disabled = true;
      this.renderLayers();
    });

    this.btnQcRunLayers?.addEventListener('click', () => {
      this.runQualityControl(true);
    });

    // Layer Search & Filter input
    this.layersSearchInput?.addEventListener('input', (e) => {
      this.layerSearchQuery = e.target.value.trim().toLowerCase();
      if (this.btnClearLayersSearch) {
        this.btnClearLayersSearch.classList.toggle('hidden', !this.layerSearchQuery);
      }
      this.renderLayers();
    });

    this.btnClearLayersSearch?.addEventListener('click', () => {
      if (this.layersSearchInput) this.layersSearchInput.value = '';
      this.layerSearchQuery = '';
      this.btnClearLayersSearch.classList.add('hidden');
      this.renderLayers();
      this.layersSearchInput?.focus();
    });
  }

  bindSidebarDrawer() {
    this.btnToggleSidebar = document.getElementById('btn-toggle-sidebar');
    this.btnCloseSidebar = document.getElementById('btn-close-sidebar');
    this.sidebarBackdrop = document.getElementById('sidebar-backdrop');
    this.propertiesPanel = document.getElementById('properties-panel');

    const toggle = (forceState) => {
      if (!this.propertiesPanel) return;
      const isOpen = this.propertiesPanel.classList.contains('drawer-open');
      const shouldOpen = typeof forceState === 'boolean' ? forceState : !isOpen;

      if (shouldOpen) {
        this.propertiesPanel.classList.add('drawer-open');
        this.sidebarBackdrop?.classList.add('active');
        this.btnToggleSidebar?.classList.add('active');
      } else {
        this.propertiesPanel.classList.remove('drawer-open');
        this.sidebarBackdrop?.classList.remove('active');
        this.btnToggleSidebar?.classList.remove('active');
      }

      // Notify renderer to adapt viewport
      setTimeout(() => {
        this.renderer?.requestRender();
      }, 300);
    };

    this.toggleSidebar = toggle;

    this.btnToggleSidebar?.addEventListener('click', () => toggle());
    this.btnCloseSidebar?.addEventListener('click', () => toggle(false));
    this.sidebarBackdrop?.addEventListener('click', () => toggle(false));

    // Keyboard shortcut 'P' toggles properties drawer on tablet/mobile
    window.addEventListener('keydown', (e) => {
      if ((e.key === 'p' || e.key === 'P') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const tag = document.activeElement?.tagName?.toLowerCase();
        if (tag !== 'input' && tag !== 'textarea') {
          if (window.innerWidth <= 991) {
            e.preventDefault();
            toggle();
          }
        }
      }
    });

    // On mobile devices, automatically slide drawer open when an area is selected
    this.project.on('area:select', (area) => {
      if (area && window.innerWidth <= 767) {
        // Switch to properties tab and open drawer
        this.tabBtnProps?.click();
        toggle(true);
      }
    });
  }


  renderLayers() {
    if (!this.layersList) return;
    const areas = this.project.areas || [];
    this.layersBadge.textContent = areas.length;

    if (areas.length === 0) {
      this.layersEmptyMsg.classList.remove('hidden');
      if (this.layersEmptyText) this.layersEmptyText.textContent = 'No regions defined yet.';
      this.layersList.innerHTML = '';
      if (this.layersCounterInfo) this.layersCounterInfo.textContent = 'Top = Front';
      return;
    }

    const query = this.layerSearchQuery ? this.layerSearchQuery.trim().toLowerCase() : '';
    const filteredIndexedAreas = [];
    for (let i = 0; i < areas.length; i++) {
      const area = areas[i];
      const name = (area.name || '').toLowerCase();
      if (!query || name.includes(query)) {
        filteredIndexedAreas.push({ area, originalIndex: i });
      }
    }

    if (this.layersCounterInfo) {
      if (query) {
        this.layersCounterInfo.textContent = `${filteredIndexedAreas.length} of ${areas.length}`;
      } else {
        this.layersCounterInfo.textContent = 'Top = Front';
      }
    }

    if (filteredIndexedAreas.length === 0) {
      this.layersEmptyMsg.classList.remove('hidden');
      if (this.layersEmptyText) this.layersEmptyText.textContent = `No regions match "${this.layerSearchQuery}".`;
      this.layersList.innerHTML = '';
      return;
    }

    this.layersEmptyMsg.classList.add('hidden');
    this.layersList.innerHTML = '';

    // Render in reverse order (index 0 is bottom, last is top)
    for (let k = filteredIndexedAreas.length - 1; k >= 0; k--) {
      const { area, originalIndex: i } = filteredIndexedAreas[k];
      const isSelected = area.id === this.project.selectedAreaId;
      const isMultiSelected = this.selectedAreaIds.has(area.id);
      const isHidden = area.visible === false;
      const isLocked = area.locked === true;
      const hasIssue = area.validationIssues && area.validationIssues.length > 0;

      const item = document.createElement('div');
      item.className = `layer-item ${isSelected ? 'active' : ''} ${isMultiSelected ? 'selected-multi' : ''} ${hasIssue ? 'has-issue' : ''} ${isHidden ? 'hidden-layer' : ''}`;

      const issueTitle = hasIssue ? area.validationIssues.map(iss => iss.message).join(' ') : '';

      // Highlighting logic for search query
      let displayNameHtml = ExportService.escapeHtml(area.name || 'Unnamed');
      if (query && area.name) {
        const idx = area.name.toLowerCase().indexOf(query);
        if (idx !== -1) {
          const before = ExportService.escapeHtml(area.name.substring(0, idx));
          const match = ExportService.escapeHtml(area.name.substring(idx, idx + query.length));
          const after = ExportService.escapeHtml(area.name.substring(idx + query.length));
          displayNameHtml = `${before}<mark>${match}</mark>${after}`;
        }
      }

      item.innerHTML = `
        <div class="layer-reorder-btns">
          <button class="layer-reorder-btn btn-up" title="Move Up" ${i === areas.length - 1 ? 'disabled' : ''}>▲</button>
          <button class="layer-reorder-btn btn-down" title="Move Down" ${i === 0 ? 'disabled' : ''}>▼</button>
        </div>
        <div class="layer-title-section">
          ${hasIssue ? `<span title="${ExportService.escapeHtml(issueTitle)}" style="font-size: 11px; cursor: help; margin-right: 2px;">⚠️</span>` : ''}
          <span class="layer-name">${displayNameHtml}</span>
          <span class="layer-type-badge">${area.type}</span>
        </div>
        <div class="layer-actions">
          <button class="layer-icon-btn btn-vis ${isHidden ? 'active-icon' : ''}" title="${isHidden ? 'Show' : 'Hide'}">${isHidden ? '👁️‍🗨️' : '👁️'}</button>
          <button class="layer-icon-btn btn-lock ${isLocked ? 'active-icon' : ''}" title="${isLocked ? 'Unlock' : 'Lock'}">${isLocked ? '🔒' : '🔓'}</button>
        </div>
      `;

      // Select area on click (supports Ctrl / Shift multi-select for Merge)
      item.addEventListener('click', (e) => {
        if (e.target.closest('button')) return;

        if (e.ctrlKey || e.metaKey || e.shiftKey) {
          if (this.selectedAreaIds.has(area.id)) {
            this.selectedAreaIds.delete(area.id);
          } else {
            this.selectedAreaIds.add(area.id);
          }
        } else {
          this.selectedAreaIds.clear();
          this.selectedAreaIds.add(area.id);
        }

        if (this.btnMergeSelected) {
          this.btnMergeSelected.disabled = this.selectedAreaIds.size < 2;
        }

        this.project.selectArea(area.id);
        this.renderLayers();
      });

      // Up / Down
      item.querySelector('.btn-up')?.addEventListener('click', (e) => {
        e.stopPropagation();
        this.project.moveAreaUp(area.id);
      });

      item.querySelector('.btn-down')?.addEventListener('click', (e) => {
        e.stopPropagation();
        this.project.moveAreaDown(area.id);
      });

      // Visibility toggle
      item.querySelector('.btn-vis')?.addEventListener('click', (e) => {
        e.stopPropagation();
        this.project.toggleAreaVisibility(area.id);
      });

      // Lock toggle
      item.querySelector('.btn-lock')?.addEventListener('click', (e) => {
        e.stopPropagation();
        this.project.toggleAreaLock(area.id);
      });

      this.layersList.appendChild(item);
    }
  }

  initExportModalEvents() {
    const modal = this.exportModal;
    const closeBtn = modal.querySelector('.modal-close');
    const tabs = modal.querySelectorAll('.tab-btn');
    const htmlCodeArea = document.getElementById('export-html-code');
    const svgCodeArea = document.getElementById('export-svg-code');
    const jsonCodeArea = document.getElementById('export-json-code');
    const verifiedOnlyCheck = document.getElementById('export-verified-only');
    const embedBase64Check = document.getElementById('export-embed-base64');
    const labelEmbedBase64 = document.getElementById('label-export-embed-base64');
    const copyBtn = document.getElementById('btn-copy-export');
    const downloadBtn = document.getElementById('btn-download-export');

    let currentTab = 'html';

    const updateExportContent = () => {
      const verifiedOnly = verifiedOnlyCheck.checked;
      const embedBase64 = embedBase64Check?.checked ?? false;
      const html = embedBase64
        ? ExportService.generateStandaloneHtml(this.project, { verifiedOnly, embedBase64: true })
        : ExportService.generateHtml(this.project, { verifiedOnly });
      const svg = ExportService.generateSvg(this.project, { verifiedOnly });
      const json = ExportService.generateJson(this.project);

      htmlCodeArea.value = html;
      svgCodeArea.value = svg;
      jsonCodeArea.value = json;
    };

    verifiedOnlyCheck.addEventListener('change', updateExportContent);
    embedBase64Check?.addEventListener('change', updateExportContent);

    tabs.forEach(tab => {
      tab.addEventListener('click', () => {
        tabs.forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        currentTab = tab.dataset.tab;

        htmlCodeArea.classList.add('hidden');
        svgCodeArea.classList.add('hidden');
        jsonCodeArea.classList.add('hidden');

        if (currentTab === 'html') {
          htmlCodeArea.classList.remove('hidden');
          labelEmbedBase64?.classList.remove('hidden');
        } else if (currentTab === 'svg') {
          svgCodeArea.classList.remove('hidden');
          labelEmbedBase64?.classList.add('hidden');
        } else {
          jsonCodeArea.classList.remove('hidden');
          labelEmbedBase64?.classList.add('hidden');
        }
      });
    });

    closeBtn.addEventListener('click', () => modal.classList.add('hidden'));
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.classList.add('hidden');
    });

    copyBtn.addEventListener('click', () => {
      let content = htmlCodeArea.value;
      if (currentTab === 'svg') content = svgCodeArea.value;
      if (currentTab === 'json') content = jsonCodeArea.value;

      navigator.clipboard.writeText(content).then(() => {
        const orig = copyBtn.textContent;
        copyBtn.textContent = 'Copied!';
        setTimeout(() => copyBtn.textContent = orig, 1800);
      });
    });

    downloadBtn.addEventListener('click', () => {
      let content = htmlCodeArea.value;
      let filename = `${this.project.name || 'map'}.html`;
      let mime = 'text/html';

      if (currentTab === 'svg') {
        content = svgCodeArea.value;
        filename = `${this.project.name || 'map'}.svg`;
        mime = 'image/svg+xml';
      } else if (currentTab === 'json') {
        content = jsonCodeArea.value;
        filename = `${this.project.name || 'map'}.json`;
        mime = 'application/json';
      }

      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    });

    this.showExportModal = () => {
      updateExportContent();
      modal.classList.remove('hidden');
    };
  }

  initImportModalEvents() {
    const modal = this.importModal;
    const closeBtn = modal.querySelector('.modal-close');
    const cancelBtn = document.getElementById('btn-cancel-import');
    const executeBtn = document.getElementById('btn-execute-import');
    const browseFileBtn = document.getElementById('btn-import-browse-file');
    const inputArea = document.getElementById('import-html-input');

    closeBtn.addEventListener('click', () => modal.classList.add('hidden'));
    cancelBtn.addEventListener('click', () => modal.classList.add('hidden'));
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.classList.add('hidden');
    });

    browseFileBtn.addEventListener('click', () => {
      this.htmlFileInput.click();
    });

    this.htmlFileInput.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (file) {
        const reader = new FileReader();
        reader.onload = (evt) => {
          inputArea.value = evt.target.result;
        };
        reader.readAsText(file);
      }
      this.htmlFileInput.value = '';
    });

    executeBtn.addEventListener('click', () => {
      const text = inputArea.value.trim();
      if (!text) {
        alert('Please paste HTML or choose a file to import.');
        return;
      }

      try {
        const result = ExportService.importHtml(text);
        this.project.importAreas(result.areas, result.mapName);
        modal.classList.add('hidden');
        inputArea.value = '';
        alert(`Successfully imported ${result.areas.length} regions from "${result.mapName}".`);
      } catch (err) {
        alert('Import failed: ' + err.message);
      }
    });
  }

  initAiFeatures() {
    const updateAiReviewBanner = () => {
      const unverified = (this.project.areas || []).filter(a => a.verified === false);
      const labeledCount = unverified.filter(a => a.name && a.name.trim()).length;
      if (unverified.length > 0) {
        this.aiReviewBanner?.classList.remove('hidden');
        if (this.aiBannerText) {
          this.aiBannerText.textContent = `${unverified.length} AI Region${unverified.length > 1 ? 's' : ''} Pending Review (${labeledCount} labeled)`;
        }
      } else {
        this.aiReviewBanner?.classList.add('hidden');
      }
    };

    this.updateAiReviewBanner = updateAiReviewBanner;

    // Auto-update banner whenever project areas change
    this.project.on('change', updateAiReviewBanner);
    this.project.on('image-loaded', updateAiReviewBanner);

    // AI Detect Sensitivity & Boundary Controls
    this.btnAiSettings = document.getElementById('btn-ai-settings');
    this.aiSettingsPopover = document.getElementById('ai-settings-popover');
    const optSensitivity = document.getElementById('ai-opt-sensitivity');
    const optDetail = document.getElementById('ai-opt-detail');
    const optMinSize = document.getElementById('ai-opt-min-size');
    const optConfidence = document.getElementById('ai-opt-confidence');
    const optFilterBg = document.getElementById('ai-opt-filter-bg');
    const optReplaceUnverified = document.getElementById('ai-opt-replace-unverified');
    const valSensitivity = document.getElementById('ai-val-sensitivity');
    const valDetail = document.getElementById('ai-val-detail');
    const valConfidence = document.getElementById('ai-val-confidence');

    const getAiDetectOptions = () => ({
      sensitivity: parseFloat(optSensitivity?.value || '0.50'),
      detailLevel: parseFloat(optDetail?.value || '0.50'),
      minAreaRatio: parseFloat(optMinSize?.value || '0.0008'),
      minConfidence: parseFloat(optConfidence?.value || '0.65'),
      filterBackground: optFilterBg ? optFilterBg.checked : true,
      replaceUnverified: optReplaceUnverified ? optReplaceUnverified.checked : true
    });

    const syncAiSettingLabels = () => {
      const s = parseFloat(optSensitivity?.value || '0.50');
      const d = parseFloat(optDetail?.value || '0.50');
      const c = parseFloat(optConfidence?.value || '0.65');
      if (valSensitivity) {
        const tag = s >= 0.75 ? 'High' : (s <= 0.30 ? 'Low' : 'Balanced');
        valSensitivity.textContent = `${tag} (${Math.round(s * 100)}%)`;
      }
      if (valDetail) {
        const tag = d >= 0.75 ? 'Detailed' : (d <= 0.25 ? 'Smooth' : 'Balanced');
        valDetail.textContent = `${tag} (${Math.round(d * 100)}%)`;
      }
      if (valConfidence) valConfidence.textContent = c.toFixed(2);
    };

    optSensitivity?.addEventListener('input', syncAiSettingLabels);
    optDetail?.addEventListener('input', syncAiSettingLabels);
    optConfidence?.addEventListener('input', syncAiSettingLabels);
    syncAiSettingLabels();

    this.btnAiSettings?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.aiSettingsPopover?.classList.toggle('hidden');
    });

    document.getElementById('btn-close-ai-settings')?.addEventListener('click', () => {
      this.aiSettingsPopover?.classList.add('hidden');
    });

    document.getElementById('btn-ai-reset-settings')?.addEventListener('click', () => {
      if (optSensitivity) optSensitivity.value = '0.50';
      if (optDetail) optDetail.value = '0.50';
      if (optMinSize) optMinSize.value = '0.0008';
      if (optConfidence) optConfidence.value = '0.65';
      if (optFilterBg) optFilterBg.checked = true;
      if (optReplaceUnverified) optReplaceUnverified.checked = true;
      syncAiSettingLabels();
    });

    document.getElementById('btn-ai-run-tuned')?.addEventListener('click', () => {
      this.aiSettingsPopover?.classList.add('hidden');
      this.btnAiDetect?.click();
    });

    // AI Automatic Region Detection
    this.btnAiDetect?.addEventListener('click', async () => {
      if (!this.project.image) {
        alert('Please load an image first before running AI detection.');
        return;
      }

      const originalHtml = this.btnAiDetect.innerHTML;
      this.btnAiDetect.disabled = true;
      this.btnAiDetect.innerHTML = `<span class="ai-pulse-dot" style="display:inline-block; margin-right:4px;"></span> Detecting...`;

      try {
        const opts = getAiDetectOptions();
        const b64 = this.project.getImageBase64();
        const res = await this.ai.detectRegions(
          this.project.imageFileName,
          b64,
          opts.minConfidence,
          this.project.imageWidth,
          this.project.imageHeight,
          opts
        );

        if (res && res.timedOut) {
          alert('⏱️ AI Detection Processing Timeout:\n\nThe map image is high-resolution and detection took longer than expected.\n\nTip: You can use the AI Magic Wand tool (W) to click individual districts instantly, or try running detection again.');
          return;
        }

        if (res && res.offline) {
          if (res.unconfigured) {
            const entered = prompt(
              '⚙️ Connect AI Backend URL:\n\nEnter your Render or Hugging Face backend URL (e.g. https://mapedit-ai-backend.onrender.com)\nor configure AI_API_URL inside js/config.js:'
            );
            if (entered && entered.trim().startsWith('http')) {
              this.ai.setBaseUrl(entered.trim());
              setTimeout(() => this.btnAiDetect?.click(), 50);
            }
            return;
          }
          const targetInfo = this.ai.baseUrl || 'http://127.0.0.1:8001';
          alert(`⚠️ AI Detection Service Offline:\nCould not connect to the AI service at ${targetInfo}.\n\n• If hosted on Render Free: sleeping services take ~30-50s to wake up on first request — wait a moment and try again.\n• If running locally: double-click "start_backend.bat" or run: python -m uvicorn backend.main:app --port 8001`);
          return;
        }

        const candidates = Array.isArray(res) ? res : (res?.areas || []);
        if (!candidates || candidates.length === 0) {
          alert('No regions detected with current settings. Try raising Edge Sensitivity (sliders icon next to AI Detect) or clicking a region with the AI Point Tool (W).');
        } else {
          if (opts.replaceUnverified) {
            const hasUnverifiedAi = (this.project.areas || []).some(a => a.verified === false && a.source === 'ai');
            if (hasUnverifiedAi) {
              this.project.pushSnapshot('Replace Unverified AI Regions');
              this.project.areas = this.project.areas.filter(a => !(a.verified === false && a.source === 'ai'));
            }
          }
          candidates.forEach(cand => {
            const area = {
              ...cand,
              source: 'ai',
              verified: false,
              fillColor: cand.fillColor || 'rgba(168, 85, 247, 0.22)',
              strokeColor: cand.strokeColor || '#a855f7'
            };
            this.project.addArea(area);
          });
          updateAiReviewBanner();
          if (candidates.length > 0) {
            this.project.selectArea(candidates[0].id);
          }
        }
      } catch (err) {
        console.error('AI detection error:', err);
        alert('AI detection failed: ' + err.message);
      } finally {
        this.btnAiDetect.disabled = false;
        this.btnAiDetect.innerHTML = originalHtml;
      }
    });

    // AI-Assisted Point Tool (Magic Wand)
    this.drawing.onAiPointClick = async (imgPt) => {
      if (!this.project.image) return;

      try {
        const opts = getAiDetectOptions();
        const b64 = this.project.getImageBase64();
        const cand = await this.ai.segmentPoint(this.project.imageFileName, b64, imgPt.x, imgPt.y, opts);
        if (cand) {
          const area = {
            ...cand,
            source: 'ai',
            verified: false,
            fillColor: cand.fillColor || 'rgba(168, 85, 247, 0.25)',
            strokeColor: cand.strokeColor || '#a855f7'
          };
          this.project.addArea(area);
          this.project.selectArea(area.id);
          updateAiReviewBanner();
        }
      } catch (err) {
        console.error('AI point segmentation error:', err);
      }
    };

    // Review Banner: Accept All
    this.btnAiAcceptAll?.addEventListener('click', () => {
      const unverified = (this.project.areas || []).filter(a => a.verified === false);
      unverified.forEach(a => {
        this.project.updateArea(a.id, {
          verified: true,
          fillColor: 'rgba(59, 130, 246, 0.25)',
          strokeColor: '#2563eb'
        });
      });
      updateAiReviewBanner();
      if (this.project.selectedAreaId) {
        const curr = this.project.getSelectedArea();
        if (curr && curr.verified) {
          this.aiCandidateBox?.classList.add('hidden');
          this.propVerified.checked = true;
        }
      }
    });

    // Review Banner: Reject All
    this.btnAiRejectAll?.addEventListener('click', () => {
      const unverified = (this.project.areas || []).filter(a => a.verified === false);
      if (unverified.length === 0) return;
      if (confirm(`Reject and delete all ${unverified.length} unverified AI proposals?`)) {
        unverified.forEach(a => this.project.deleteArea(a.id));
        updateAiReviewBanner();
      }
    });

    // Properties Panel: Accept Single Candidate
    this.btnAcceptArea?.addEventListener('click', () => {
      if (!this.project.selectedAreaId) return;
      this.project.updateArea(this.project.selectedAreaId, {
        verified: true,
        fillColor: 'rgba(59, 130, 246, 0.25)',
        strokeColor: '#2563eb'
      });
      this.aiCandidateBox?.classList.add('hidden');
      this.propVerified.checked = true;
      updateAiReviewBanner();
    });

    // Properties Panel: Reject Single Candidate
    this.btnRejectArea?.addEventListener('click', () => {
      if (!this.project.selectedAreaId) return;
      const id = this.project.selectedAreaId;
      this.project.deleteArea(id);
      updateAiReviewBanner();
    });
  }

  // ── Stage 4: Quality Control ──────────────────────────────────────────

  initQualityControl() {
    const modal = this.modalQc;
    if (!modal) return;

    // Top-bar QC button
    this.btnQc?.addEventListener('click', () => {
      this.runQualityControl(true);
    });

    // Modal close buttons
    document.getElementById('btn-close-qc')?.addEventListener('click', () => modal.classList.add('hidden'));
    document.getElementById('btn-dismiss-qc')?.addEventListener('click', () => modal.classList.add('hidden'));
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.classList.add('hidden'); });

    // Re-scan
    document.getElementById('btn-recheck-qc')?.addEventListener('click', () => this.runQualityControl(false));

    // Repair All
    document.getElementById('btn-auto-repair-all')?.addEventListener('click', () => {
      const crossingIssues = (this._lastQcIssues || []).filter(i => i.type === 'self-intersection');
      crossingIssues.forEach(issue => this.project.repairArea(issue.areaId));
      this.runQualityControl(false);
    });

    // Single-area auto-repair from properties panel
    this.btnAutoRepairSingle?.addEventListener('click', (e) => {
      e?.preventDefault?.();
      e?.stopPropagation?.();
      if (!this.project.selectedAreaId) return;
      const id = this.project.selectedAreaId;
      const success = this.project.repairArea(id);
      if (success) {
        this.propIssueBox?.classList.add('hidden');
        this.runQualityControl(false);
        this.renderLayers();
        this.drawing.render();

        // Show feedback toast
        const toast = document.createElement('div');
        toast.style.cssText = 'position:fixed;bottom:30px;right:30px;background:#22c55e;color:#052e16;font-weight:600;padding:10px 16px;border-radius:6px;box-shadow:0 10px 25px rgba(0,0,0,0.5);z-index:99999;font-size:12px;transition:opacity 0.3s ease;';
        toast.innerHTML = '⚡ Region topology auto-repaired and verified!';
        document.body.appendChild(toast);
        setTimeout(() => {
          toast.style.opacity = '0';
          setTimeout(() => toast.remove(), 300);
        }, 3000);
      }
    });

    // QC run from layers panel
    this.btnQcRunLayers?.addEventListener('click', () => {
      this.runQualityControl(true);
    });

    // Merge selected areas
    this.btnMergeSelected?.addEventListener('click', () => {
      const ids = Array.from(this.selectedAreaIds || []);
      if (ids.length < 2) return;
      let base = ids[0];
      for (let i = 1; i < ids.length; i++) {
        const merged = this.project.mergeAreas(base, ids[i]);
        if (merged) base = merged.id;
      }
      this.selectedAreaIds?.clear();
      this.renderLayers();
      this.runQualityControl(false);
    });
  }

  runQualityControl(openModal = true) {
    const result = this.project.validateAllAreas();
    this._lastQcIssues = result.issues;

    // Update QC badge in top bar
    if (this.qcBadge) {
      if (result.issues.length > 0) {
        this.qcBadge.textContent = result.issues.length;
        this.qcBadge.classList.remove('hidden');
      } else {
        this.qcBadge.classList.add('hidden');
      }
    }

    // Update layers to show warning icons
    this.renderLayers();

    // Refresh properties panel for selected area with latest validation state
    if (this.project.selectedArea) {
      this.updatePropertiesPanel(this.project.selectedArea);
    }

    if (!openModal && !this.modalQc?.classList.contains('hidden') === false) return;

    // Populate QC modal
    const statusText = document.getElementById('qc-status-text');
    const statusSub = document.getElementById('qc-status-sub');
    const issuesList = document.getElementById('qc-issues-list');
    const repairAllBtn = document.getElementById('btn-auto-repair-all');

    if (result.valid) {
      if (statusText) statusText.textContent = '✅ All Clear';
      if (statusSub) statusSub.textContent = `All ${this.project.areas.length} regions passed topology validation.`;
      repairAllBtn?.classList.add('hidden');
    } else {
      if (statusText) statusText.textContent = `⚠️ ${result.issues.length} Issue${result.issues.length > 1 ? 's' : ''} Found`;
      if (statusSub) statusSub.textContent = `Scanned ${this.project.areas.length} regions. Click an issue to jump to that area.`;
      const hasCrossing = result.issues.some(i => i.type === 'self-intersection');
      if (hasCrossing) {
        repairAllBtn?.classList.remove('hidden');
      } else {
        repairAllBtn?.classList.add('hidden');
      }
    }

    if (issuesList) {
      issuesList.innerHTML = '';
      if (result.issues.length === 0) {
        issuesList.innerHTML = '<div style="text-align:center;padding:20px;color:var(--text-muted);">No topology issues detected. All polygons are clean.</div>';
      } else {
        result.issues.forEach(issue => {
          const card = document.createElement('div');
          card.className = 'qc-issue-card';
          const pillClass = issue.type === 'self-intersection' ? 'self-intersection'
            : issue.type === 'sliver' ? 'sliver'
            : issue.type === 'overlap' ? 'overlap'
            : 'self-intersection';

          card.innerHTML = `
            <div style="flex: 1; min-width: 0;">
              <div style="font-weight: 600; font-size: 12px; margin-bottom: 2px;">${ExportService.escapeHtml(issue.areaName || 'Unknown')}</div>
              <div style="font-size: 11px; color: var(--text-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${ExportService.escapeHtml(issue.message)}</div>
            </div>
            <span class="qc-badge-pill ${pillClass}">${issue.type.replace('-', ' ')}</span>
          `;
          card.addEventListener('click', () => {
            if (issue.areaId) {
              this.project.selectArea(issue.areaId);
              this.tabBtnProps.click();
            }
          });
          issuesList.appendChild(card);
        });
      }
    }

    if (openModal) {
      this.modalQc?.classList.remove('hidden');
    }
  }

  // ── Stage 4: Batch Processing ─────────────────────────────────────────

  initBatchProcessing() {
    const modal = this.modalBatch;
    if (!modal) return;

    this._batchQueue = [];
    this._batchResults = [];

    // Top-bar Batch button
    this.btnBatch?.addEventListener('click', () => modal.classList.remove('hidden'));

    // Modal close buttons
    document.getElementById('btn-close-batch')?.addEventListener('click', () => modal.classList.add('hidden'));
    document.getElementById('btn-batch-close-bottom')?.addEventListener('click', () => modal.classList.add('hidden'));
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.classList.add('hidden'); });

    const batchFileInput = document.getElementById('batch-file-input');
    const batchRun = document.getElementById('btn-batch-run');
    const batchEmptyMsg = document.getElementById('batch-empty-msg');
    const batchTable = document.getElementById('batch-table');
    const batchTableBody = document.getElementById('batch-table-body');
    const footerInfo = document.getElementById('batch-footer-info');
    const downloadBtn = document.getElementById('btn-batch-download-combined');

    const updateBatchUI = () => {
      if (this._batchQueue.length === 0) {
        batchEmptyMsg?.classList.remove('hidden');
        batchTable?.classList.add('hidden');
        if (batchRun) batchRun.disabled = true;
      } else {
        batchEmptyMsg?.classList.add('hidden');
        batchTable?.classList.remove('hidden');
        if (batchRun) batchRun.disabled = false;
      }
      if (footerInfo) footerInfo.textContent = `Queue: ${this._batchQueue.length} maps`;

      if (batchTableBody) {
        batchTableBody.innerHTML = '';
        this._batchQueue.forEach((item, idx) => {
          const result = this._batchResults[idx];
          const row = document.createElement('tr');
          row.style.borderBottom = '1px solid var(--border-color)';
          const statusClass = !result ? 'pending' : (result.status === 'success' ? 'done' : 'error');
          const statusLabel = !result ? 'Pending' : (result.status === 'success' ? 'Done' : 'Error');
          const profile = result?.map_profile?.map_type || '—';
          const count = result?.count ?? '—';

          row.innerHTML = `
            <td style="padding: 8px 12px;">${ExportService.escapeHtml(item.name)}</td>
            <td style="padding: 8px 12px; font-size: 11px;">${ExportService.escapeHtml(profile)}</td>
            <td style="padding: 8px 12px; text-align: center;">${count}</td>
            <td style="padding: 8px 12px;"><span class="batch-status-pill ${statusClass}">${statusLabel}</span></td>
          `;
          batchTableBody.appendChild(row);
        });
      }
    };

    // Add files from disk
    document.getElementById('btn-batch-add-files')?.addEventListener('click', () => batchFileInput?.click());
    batchFileInput?.addEventListener('change', (e) => {
      const files = Array.from(e.target.files || []);
      files.forEach(file => {
        if (!file.type.startsWith('image/')) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
          this._batchQueue.push({ name: file.name, image_data: ev.target.result });
          updateBatchUI();
        };
        reader.readAsDataURL(file);
      });
      batchFileInput.value = '';
    });

    // Load all sample maps from Map/ folder
    document.getElementById('btn-batch-add-all-samples')?.addEventListener('click', async () => {
      const sampleMaps = [
        'Karnataka-Index-Map.jpg',
        'Maharashtra.png',
        'Rajasthan.png',
        'India-Map.jpg',
        'Unseen-District-Map.png'
      ];
      for (const mapName of sampleMaps) {
        try {
          const resp = await fetch(`Map/${mapName}`);
          if (!resp.ok) continue;
          const blob = await resp.blob();
          const dataUrl = await new Promise((resolve) => {
            const r = new FileReader();
            r.onload = () => resolve(r.result);
            r.readAsDataURL(blob);
          });
          this._batchQueue.push({ name: mapName, image_data: dataUrl });
        } catch (e) {
          console.warn(`Could not load sample map ${mapName}:`, e);
        }
      }
      updateBatchUI();
    });

    // Run batch AI detection
    batchRun?.addEventListener('click', async () => {
      if (this._batchQueue.length === 0) return;
      batchRun.disabled = true;
      batchRun.textContent = 'Processing...';
      this._batchResults = new Array(this._batchQueue.length).fill(null);
      downloadBtn?.classList.add('hidden');

      if (!this.ai.isOnline) {
        await this.ai.checkHealth();
      }
      if (!this.ai.baseUrl) {
        alert('⚙️ AI Backend URL not configured.\nSet AI_API_URL in js/config.js to your Hugging Face Space URL.');
        batchRun.disabled = false;
        batchRun.textContent = 'Start Batch AI Detection';
        return;
      }

      for (let i = 0; i < this._batchQueue.length; i++) {
        const item = this._batchQueue[i];
        try {
          const resp = await fetch(`${this.ai.baseUrl}/api/detect-regions`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ image_data: item.image_data, name: item.name })
          });
          const data = await resp.json();
          if (data && Array.isArray(data.areas)) {
            data.areas = data.areas.map(area => ({ ...area, href: '#' }));
          }
          this._batchResults[i] = data;
        } catch (err) {
          this._batchResults[i] = { status: 'error', error: err.message, count: 0, areas: [] };
        }
        updateBatchUI();
      }

      batchRun.disabled = false;
      batchRun.textContent = 'Start Batch AI Detection';
      downloadBtn?.classList.remove('hidden');
      updateBatchUI();
    });

    // Download combined export
    downloadBtn?.addEventListener('click', () => {
      const combined = {
        exported_at: new Date().toISOString(),
        maps: this._batchQueue.map((item, idx) => ({
          name: item.name,
          result: this._batchResults[idx] || null
        }))
      };
      const blob = new Blob([JSON.stringify(combined, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `batch_export_${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(url);
    });
  }

  // ── Stage 5: Version History & Checkpoints ────────────────────────────

  initVersionHistory() {
    const modal = this.modalHistory;
    if (!modal) return;

    this.btnHistory?.addEventListener('click', () => {
      this.renderHistoryModal();
      modal.classList.remove('hidden');
    });

    document.getElementById('btn-close-history')?.addEventListener('click', () => modal.classList.add('hidden'));
    document.getElementById('btn-close-history-bottom')?.addEventListener('click', () => modal.classList.add('hidden'));
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.classList.add('hidden'); });

    const nameInput = document.getElementById('input-checkpoint-name');
    const descInput = document.getElementById('input-checkpoint-desc');
    const saveBtn = document.getElementById('btn-save-checkpoint');
    const restoreBtn = document.getElementById('btn-restore-selected-checkpoint');

    saveBtn?.addEventListener('click', () => {
      const name = nameInput?.value.trim() || `Revision ${this.project.checkpoints.length + 1}`;
      const desc = descInput?.value.trim() || '';
      this.project.createCheckpoint(name, desc);
      if (nameInput) nameInput.value = '';
      if (descInput) descInput.value = '';
      this.renderHistoryModal();
      this.updateHistoryBadge();
    });

    restoreBtn?.addEventListener('click', () => {
      if (!this._selectedCheckpointId) return;
      const cp = this.project.checkpoints.find(c => c.id === this._selectedCheckpointId);
      if (!cp) return;
      if (confirm(`Restore workspace back to "${cp.name}" (${cp.version})? Current unsaved modifications will be pushed to undo history.`)) {
        this.project.restoreCheckpoint(this._selectedCheckpointId);
        this.renderHistoryModal();
        modal.classList.add('hidden');
      }
    });

    // Auto-create initial baseline checkpoint on image loaded
    this.project.on('image-loaded', () => {
      if (this.project.checkpoints.length === 0) {
        this.project.createCheckpoint('Initial Workspace Baseline', 'Loaded base map');
        this.updateHistoryBadge();
      }
    });

    // Update history badge on checkpoint creation/deletion
    this.project.on('checkpoint-created', () => this.updateHistoryBadge());
    this.project.on('checkpoint-deleted', () => this.updateHistoryBadge());
  }

  updateHistoryBadge() {
    if (!this.historyBadge) return;
    const count = this.project.checkpoints.length;
    if (count > 0) {
      this.historyBadge.textContent = count;
      this.historyBadge.classList.remove('hidden');
    } else {
      this.historyBadge.classList.add('hidden');
    }
  }

  renderHistoryModal() {
    const list = document.getElementById('history-timeline-list');
    const footer = document.getElementById('history-footer-info');
    const diffContent = document.getElementById('diff-content');
    const restoreBtn = document.getElementById('btn-restore-selected-checkpoint');
    if (!list) return;

    list.innerHTML = '';
    const cps = this.project.checkpoints || [];
    if (footer) footer.textContent = `${cps.length} checkpoint${cps.length === 1 ? '' : 's'} recorded`;

    if (cps.length === 0) {
      list.innerHTML = '<div style="text-align:center;padding:24px;color:var(--text-muted);font-size:12px;">No checkpoints saved yet.<br>Click "Save Version" above to record a revision milestone.</div>';
      if (diffContent) diffContent.innerHTML = '<span style="color:var(--text-muted);">No checkpoints to compare.</span>';
      restoreBtn?.classList.add('hidden');
      return;
    }

    // Render cards (newest first)
    for (let i = cps.length - 1; i >= 0; i--) {
      const cp = cps[i];
      const isSelected = this._selectedCheckpointId === cp.id || (!this._selectedCheckpointId && i === cps.length - 1);
      if (isSelected) this._selectedCheckpointId = cp.id;

      const card = document.createElement('div');
      card.className = `history-checkpoint-card ${isSelected ? 'selected' : ''}`;
      const timeStr = new Date(cp.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

      card.innerHTML = `
        <div class="history-card-header">
          <div class="history-card-title">
            <span class="history-version-badge">${ExportService.escapeHtml(cp.version)}</span>
            <span>${ExportService.escapeHtml(cp.name)}</span>
          </div>
          <span class="history-card-time">${timeStr}</span>
        </div>
        ${cp.description ? `<div class="history-card-desc">${ExportService.escapeHtml(cp.description)}</div>` : ''}
        <div class="history-card-meta">
          <span>${cp.areaCount} regions</span>
          <button class="btn-delete-cp" data-id="${cp.id}" style="background:transparent;border:none;color:var(--text-muted);cursor:pointer;font-size:10px;" title="Delete Checkpoint">✕</button>
        </div>
      `;

      card.addEventListener('click', (e) => {
        if (e.target.classList.contains('btn-delete-cp')) {
          e.stopPropagation();
          this.project.deleteCheckpoint(cp.id);
          if (this._selectedCheckpointId === cp.id) this._selectedCheckpointId = null;
          this.renderHistoryModal();
          this.updateHistoryBadge();
          return;
        }
        this._selectedCheckpointId = cp.id;
        this.renderHistoryModal();
      });

      list.appendChild(card);
    }

    // Render Diff for selected checkpoint
    if (this._selectedCheckpointId) {
      restoreBtn?.classList.remove('hidden');
      const diff = this.project.computeDiff(this._selectedCheckpointId);
      if (diffContent) {
        let diffHtml = `
          <div style="display:flex;gap:6px;margin-bottom:8px;font-size:11px;">
            <span class="diff-badge-added">+${diff.added.length} Added</span>
            <span class="diff-badge-modified">~${diff.modified.length} Modified</span>
            <span class="diff-badge-removed">-${diff.removed.length} Removed</span>
          </div>
        `;

        if (diff.added.length === 0 && diff.modified.length === 0 && diff.removed.length === 0) {
          diffHtml += '<div style="color:var(--text-muted);padding:8px 0;">Identical to current workspace. No modifications detected.</div>';
        } else {
          diff.added.forEach(a => {
            diffHtml += `<div class="diff-item" style="border-left:3px solid #4ade80;"><span class="diff-badge-added">ADD</span> <strong>${ExportService.escapeHtml(a.name || 'Region')}</strong> (${a.type})</div>`;
          });
          diff.modified.forEach(m => {
            const changes = [];
            if (m.changes.nameChanged) changes.push(`Name: "${m.base.name}" → "${m.current.name}"`);
            if (m.changes.hrefChanged) changes.push('URL modified');
            if (m.changes.ptsChanged) changes.push('Geometry modified');
            diffHtml += `<div class="diff-item" style="border-left:3px solid #60a5fa;"><span class="diff-badge-modified">MOD</span> <strong>${ExportService.escapeHtml(m.current.name || 'Region')}</strong> — ${changes.join(', ')}</div>`;
          });
          diff.removed.forEach(r => {
            diffHtml += `<div class="diff-item" style="border-left:3px solid #f87171;"><span class="diff-badge-removed">DEL</span> <strong>${ExportService.escapeHtml(r.name || 'Region')}</strong> (${r.type})</div>`;
          });
        }
        diffContent.innerHTML = diffHtml;
      }
    } else {
      restoreBtn?.classList.add('hidden');
      if (diffContent) diffContent.innerHTML = '<span style="color:var(--text-muted);">Select a checkpoint from the timeline to inspect changes against the current workspace.</span>';
    }
  }

  initBulkLinkModal() {
    this.modalBulkLink = document.getElementById('modal-bulk-link');
    this.textareaBulkLinks = document.getElementById('textarea-bulk-links');
    this.inputBulkLinkFile = document.getElementById('input-bulk-link-file');
    this.btnBulkLinkSample = document.getElementById('btn-bulk-link-sample');
    this.btnBulkLinkClear = document.getElementById('btn-bulk-link-clear-input');
    this.btnBulkLinkPreview = document.getElementById('btn-bulk-link-preview');
    this.btnApplyBulkLinks = document.getElementById('btn-apply-bulk-links');
    this.bulkLinkStats = document.getElementById('bulk-link-stats');
    this.bulkStatTotal = document.getElementById('bulk-stat-total');
    this.bulkStatMatched = document.getElementById('bulk-stat-matched');
    this.bulkStatUnmatched = document.getElementById('bulk-stat-unmatched');
    this.bulkStatDuplicates = document.getElementById('bulk-stat-duplicates');
    this.bulkLinkWarningsBox = document.getElementById('bulk-link-warnings-box');
    this.bulkLinkWarningsList = document.getElementById('bulk-link-warnings-list');
    this.bulkLinkPreviewContainer = document.getElementById('bulk-link-preview-container');
    this.bulkPreviewCountLabel = document.getElementById('bulk-preview-count-label');
    this.bulkPreviewTbody = document.getElementById('bulk-preview-tbody');
    this.btnCloseBulkLink = document.getElementById('btn-close-bulk-link');
    this.btnCloseBulkLinkBottom = document.getElementById('btn-close-bulk-link-bottom');

    this._currentBulkMatches = null;

    // Open modal button from Layers panel, Header actions, or Properties panel
    const openBulkLinkModal = () => {
      this.modalBulkLink?.classList.remove('hidden');
      if (this.textareaBulkLinks?.value.trim()) {
        this.generateBulkLinkPreview();
      }
    };
    this.btnBulkLink?.addEventListener('click', openBulkLinkModal);
    this.btnPropBulkLink?.addEventListener('click', openBulkLinkModal);
    this.btnQuickBulkLink?.addEventListener('click', openBulkLinkModal);

    // Close buttons
    const closeModal = () => {
      this.modalBulkLink?.classList.add('hidden');
    };
    this.btnCloseBulkLink?.addEventListener('click', closeModal);
    this.btnCloseBulkLinkBottom?.addEventListener('click', closeModal);

    // Insert sample button
    this.btnBulkLinkSample?.addEventListener('click', () => {
      const areas = this.project.areas || [];
      if (areas.length > 0) {
        // Generate real samples based on current loaded areas
        const sampleLines = areas.slice(0, 8).map(a => {
          const cleanName = (a.name || 'Region').trim();
          return `https://en.wikipedia.org/wiki/${encodeURIComponent(cleanName.replace(/\s+/g, '_'))}`;
        });
        if (this.textareaBulkLinks) this.textareaBulkLinks.value = sampleLines.join('\n');
      } else {
        if (this.textareaBulkLinks) {
          this.textareaBulkLinks.value = [
            'https://en.wikipedia.org/wiki/Gulbarga',
            'https://en.wikipedia.org/wiki/Bidar',
            'https://en.wikipedia.org/wiki/Mysore',
            'https://en.wikipedia.org/wiki/Bangalore_Urban',
            'https://en.wikipedia.org/wiki/Belgaum'
          ].join('\n');
        }
      }
      this.generateBulkLinkPreview();
    });

    // Clear button
    this.btnBulkLinkClear?.addEventListener('click', () => {
      if (this.textareaBulkLinks) this.textareaBulkLinks.value = '';
      this._currentBulkMatches = null;
      this.bulkLinkStats?.classList.add('hidden');
      this.bulkLinkWarningsBox?.classList.add('hidden');
      this.bulkLinkPreviewContainer?.classList.add('hidden');
      if (this.btnApplyBulkLinks) this.btnApplyBulkLinks.disabled = true;
    });

    // File upload handler
    this.inputBulkLinkFile?.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (file) {
        const reader = new FileReader();
        reader.onload = (evt) => {
          if (this.textareaBulkLinks) {
            this.textareaBulkLinks.value = evt.target.result;
            this.generateBulkLinkPreview();
          }
        };
        reader.readAsText(file);
      }
      e.target.value = '';
    });

    // Live preview on input with debounce
    let debounceTimer = null;
    this.textareaBulkLinks?.addEventListener('input', () => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        this.generateBulkLinkPreview();
      }, 350);
    });

    // Match & Preview button
    this.btnBulkLinkPreview?.addEventListener('click', () => {
      this.generateBulkLinkPreview();
    });

    // Apply button
    this.btnApplyBulkLinks?.addEventListener('click', () => {
      if (!this._currentBulkMatches || this._currentBulkMatches.length === 0) return;
      const count = BulkLinkService.applyLinks(this.project, this._currentBulkMatches);
      closeModal();
      this.renderLayers();
      if (this.project.selectedArea) {
        this.updatePropertiesPanel(this.project.selectedArea);
      }
      // Brief feedback alert/toast
      const feedback = document.createElement('div');
      feedback.style.cssText = 'position:fixed;bottom:30px;right:30px;background:#22c55e;color:#052e16;font-weight:600;padding:10px 16px;border-radius:6px;box-shadow:0 10px 25px rgba(0,0,0,0.5);z-index:99999;font-size:12px;transition:opacity 0.3s ease;';
      feedback.innerHTML = `✓ Successfully allocated ${count} URLs to regions! (Undo available with Ctrl+Z)`;
      document.body.appendChild(feedback);
      setTimeout(() => {
        feedback.style.opacity = '0';
        setTimeout(() => feedback.remove(), 300);
      }, 3500);
    });
  }

  generateBulkLinkPreview() {
    const rawText = this.textareaBulkLinks ? this.textareaBulkLinks.value : '';
    const parsed = BulkLinkService.parseInput(rawText);
    const areas = this.project.areas || [];

    if (parsed.length === 0) {
      if (this.bulkLinkStats) this.bulkLinkStats.classList.add('hidden');
      if (this.bulkLinkWarningsBox) this.bulkLinkWarningsBox.classList.add('hidden');
      if (this.bulkLinkPreviewContainer) this.bulkLinkPreviewContainer.classList.add('hidden');
      if (this.btnApplyBulkLinks) this.btnApplyBulkLinks.disabled = true;
      this._currentBulkMatches = null;
      return;
    }

    // If workspace has 0 regions defined, guide user to run AI Detect or draw regions first
    if (areas.length === 0) {
      if (this.bulkLinkStats) this.bulkLinkStats.classList.remove('hidden');
      if (this.bulkStatTotal) this.bulkStatTotal.textContent = parsed.length;
      if (this.bulkStatMatched) this.bulkStatMatched.textContent = '0';
      if (this.bulkStatUnmatched) this.bulkStatUnmatched.textContent = parsed.length;
      if (this.bulkStatDuplicates) this.bulkStatDuplicates.textContent = '0';

      if (this.bulkLinkWarningsBox && this.bulkLinkWarningsList) {
        this.bulkLinkWarningsBox.classList.remove('hidden');
        this.bulkLinkWarningsList.innerHTML = `
          <li style="color: #fca5a5;">
            <strong>⚠️ Workspace currently has 0 regions defined:</strong>
            Cannot allocate URLs because no polygon regions exist yet in this project.
            Please close this modal, load an image, and click <strong>"AI Detect"</strong> (or manually draw regions) first!
          </li>
        `;
      }

      if (this.bulkLinkPreviewContainer && this.bulkPreviewTbody) {
        this.bulkLinkPreviewContainer.classList.remove('hidden');
        if (this.bulkPreviewCountLabel) this.bulkPreviewCountLabel.textContent = '0 link(s) ready';
        this.bulkPreviewTbody.innerHTML = `
          <tr>
            <td colspan="4" style="padding: 24px 16px; text-align: center; color: var(--text-muted); font-size: 13px;">
              <div style="font-size: 26px; margin-bottom: 8px;">🗺️</div>
              <strong style="color: #f87171; display: block; font-size: 14px; margin-bottom: 6px;">No Regions Found in Workspace</strong>
              <span>Please click <strong>"AI Detect"</strong> in the top toolbar to automatically extract all region polygons from your map first, then return to Bulk Link.</span>
            </td>
          </tr>
        `;
      }

      if (this.btnApplyBulkLinks) this.btnApplyBulkLinks.disabled = true;
      this._currentBulkMatches = null;
      return;
    }

    const results = BulkLinkService.matchLinksToAreas(parsed, areas);
    this._currentBulkMatches = results.matches;

    // Update stats counters
    if (this.bulkLinkStats) this.bulkLinkStats.classList.remove('hidden');
    if (this.bulkStatTotal) this.bulkStatTotal.textContent = results.totalInput;
    if (this.bulkStatMatched) this.bulkStatMatched.textContent = results.matchedCount;
    if (this.bulkStatUnmatched) this.bulkStatUnmatched.textContent = results.unmatchedCount;
    if (this.bulkStatDuplicates) this.bulkStatDuplicates.textContent = results.duplicateCount;

    // Warnings list
    const warnings = [];
    if (results.unmatchedCount > 0) {
      const sampleUnmatched = results.unmatchedLinks.slice(0, 3).map(u => `<code>${ExportService.escapeHtml(u.entry.url)}</code>`).join(', ');
      warnings.push(`<strong>${results.unmatchedCount} links unmatched:</strong> No corresponding region name or slug found (${sampleUnmatched}${results.unmatchedCount > 3 ? '...' : ''}).`);
    }
    if (results.duplicateCount > 0) {
      results.duplicates.forEach(d => {
        warnings.push(`<strong>Duplicate destination:</strong> ${d.entries.length} links target the same region "<strong>${ExportService.escapeHtml(d.areaName)}</strong>".`);
      });
    }
    if (results.duplicateUrlCount > 0) {
      warnings.push(`<strong>${results.duplicateUrlCount} duplicate URLs:</strong> Identical URLs exist multiple times in input.`);
    }

    if (warnings.length > 0 && this.bulkLinkWarningsBox && this.bulkLinkWarningsList) {
      this.bulkLinkWarningsBox.classList.remove('hidden');
      this.bulkLinkWarningsList.innerHTML = warnings.map(w => `<li>${w}</li>`).join('');
    } else if (this.bulkLinkWarningsBox) {
      this.bulkLinkWarningsBox.classList.add('hidden');
    }

    // Preview table
    if (this.bulkLinkPreviewContainer && this.bulkPreviewTbody) {
      this.bulkLinkPreviewContainer.classList.remove('hidden');
      if (this.bulkPreviewCountLabel) {
        this.bulkPreviewCountLabel.textContent = `${results.matchedCount} link(s) ready to apply`;
      }

      if (results.matches.length === 0) {
        this.bulkPreviewTbody.innerHTML = `
          <tr>
            <td colspan="4" style="padding: 16px; text-align: center; color: var(--text-muted);">
              No regions matched the provided links. Check that district/region names or URL slugs match region names.
            </td>
          </tr>
        `;
      } else {
        this.bulkPreviewTbody.innerHTML = results.matches.map(m => {
          const matchBadge = `<span class="type-pill" style="font-size: 9px; padding: 2px 6px;">${m.matchType}</span>`;
          const statusBadge = m.isDuplicate
            ? `<span style="background: rgba(239, 68, 68, 0.2); color: #f87171; padding: 2px 6px; border-radius: 4px; font-weight: 600; font-size: 10px;">⚠️ Duplicate</span>`
            : `<span style="background: rgba(34, 197, 94, 0.2); color: #4ade80; padding: 2px 6px; border-radius: 4px; font-weight: 600; font-size: 10px;">✓ Ready</span>`;

          const oldUrlDisplay = m.oldHref
            ? `<span style="text-decoration: line-through; color: var(--text-muted); font-size: 10px; display: block;">${ExportService.escapeHtml(m.oldHref)}</span>`
            : `<span style="color: var(--text-muted); font-size: 10px; font-style: italic; display: block;">(none)</span>`;
          const newUrlDisplay = `<span style="color: #38bdf8; font-weight: 500;">${ExportService.escapeHtml(m.newHref)}</span>`;

          return `
            <tr style="border-bottom: 1px solid rgba(255,255,255,0.05);">
              <td style="padding: 6px 10px; font-weight: 600; color: var(--text-primary);">${ExportService.escapeHtml(m.areaName)}</td>
              <td style="padding: 6px 10px;">${matchBadge}</td>
              <td style="padding: 6px 10px; max-width: 300px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
                ${oldUrlDisplay}
                ${newUrlDisplay}
              </td>
              <td style="padding: 6px 10px;">${statusBadge}</td>
            </tr>
          `;
        }).join('');
      }
    }

    if (this.btnApplyBulkLinks) {
      this.btnApplyBulkLinks.disabled = results.matchedCount === 0;
    }
  }
}

// Launch application on DOM load
window.addEventListener('DOMContentLoaded', () => {
  window.app = new App();
});
