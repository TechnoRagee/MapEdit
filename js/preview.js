/**
 * preview.js — Interactive Preview Modal for testing generated HTML image maps
 */

import { ExportService } from './export.js';

export class PreviewModal {
  constructor(modalElement, projectState) {
    this.modal = modalElement;
    this.project = projectState;
    this.container = modalElement.querySelector('.preview-canvas-container');
    this.closeBtn = modalElement.querySelector('.modal-close');
    this.tooltip = modalElement.querySelector('.preview-tooltip');

    this.bindEvents();
  }

  bindEvents() {
    if (this.closeBtn) {
      this.closeBtn.addEventListener('click', () => this.hide());
    }

    this.modal.addEventListener('click', (e) => {
      if (e.target === this.modal) this.hide();
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.isVisible()) {
        this.hide();
      }
    });
  }

  isVisible() {
    return !this.modal.classList.contains('hidden');
  }

  show() {
    if (!this.project.image) {
      alert('Please upload or load an image first to preview.');
      return;
    }

    this.renderPreviewContent();
    this.modal.classList.remove('hidden');
  }

  hide() {
    this.modal.classList.add('hidden');
    if (this.container) {
      this.container.innerHTML = '';
    }
  }

  renderPreviewContent() {
    if (!this.container) return;
    this.container.innerHTML = '';

    const mapName = 'preview_map_' + Date.now();
    const mapHtml = ExportService.generateHtml(this.project, {
      mapName: mapName,
      imageSrc: this.project.imageData || 'image.png'
    });

    const wrapper = document.createElement('div');
    wrapper.className = 'preview-img-wrapper';
    wrapper.style.position = 'relative';
    wrapper.style.display = 'inline-block';
    wrapper.innerHTML = mapHtml;

    const img = wrapper.querySelector('img');
    img.style.display = 'block';
    img.style.maxWidth = '100%';
    img.style.height = 'auto';

    // Add interactive click listener for areas
    const areas = wrapper.querySelectorAll('area');
    areas.forEach(area => {
      area.addEventListener('mouseenter', (e) => {
        const title = area.getAttribute('title') || area.getAttribute('alt') || 'Region';
        const href = area.getAttribute('href');
        const target = area.getAttribute('target') || '_self';
        this.showTooltip(e, `<strong>${ExportService.escapeHtml(title)}</strong><br><span style="color: #94a3b8; font-size: 11px;">${ExportService.escapeHtml(href)} (${target})</span>`);
      });

      area.addEventListener('mousemove', (e) => {
        this.positionTooltip(e);
      });

      area.addEventListener('mouseleave', () => {
        this.hideTooltip();
      });

      area.addEventListener('click', (e) => {
        e.preventDefault();
        const href = area.getAttribute('href');
        const target = area.getAttribute('target') || '_self';
        const title = area.getAttribute('title') || 'Area';

        this.showActionNotification(`Clicked: "${title}" &rarr; Target: <code>${ExportService.escapeHtml(href)}</code> [${target}]`);
      });
    });

    this.container.appendChild(wrapper);
  }

  showTooltip(e, html) {
    if (!this.tooltip) return;
    this.tooltip.innerHTML = html;
    this.tooltip.style.display = 'block';
    this.positionTooltip(e);
  }

  positionTooltip(e) {
    if (!this.tooltip) return;
    const modalRect = this.modal.getBoundingClientRect();
    this.tooltip.style.left = `${e.clientX - modalRect.left + 15}px`;
    this.tooltip.style.top = `${e.clientY - modalRect.top + 15}px`;
  }

  hideTooltip() {
    if (this.tooltip) {
      this.tooltip.style.display = 'none';
    }
  }

  showActionNotification(msg) {
    let notifyEl = this.modal.querySelector('.preview-notification');
    if (!notifyEl) {
      notifyEl = document.createElement('div');
      notifyEl.className = 'preview-notification';
      this.modal.querySelector('.modal-content').appendChild(notifyEl);
    }
    notifyEl.innerHTML = msg;
    notifyEl.classList.add('visible');
    setTimeout(() => {
      notifyEl.classList.remove('visible');
    }, 2500);
  }
}
