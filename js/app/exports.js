// File exports. All generated in the browser and handed to the user as downloads.
import { computeModel } from '../core/model.js';
import { planSvg } from '../core/svg.js';
import { planDxf, scheduleCsv } from '../core/dxf.js';
import { siteSvg } from '../core/sitesvg.js';
import { download, fileSafe, saveAutosave } from './storage.js';

const today = () => new Date().toISOString().slice(0, 10);

export function exportPlan(kind, plan, units) {
  const model = computeModel(plan), base = fileSafe(plan.meta.title);
  if (kind === 'site-svg') return download(`${base}-site-plan.svg`, siteSvg(plan, model, { units, date: today() }), 'image/svg+xml');
  if (kind === 'site-png') return exportPng(plan, model, units, base, true);
  if (kind === 'svg') return download(`${base}-floor-plan.svg`, planSvg(plan, model, { units, date: today() }), 'image/svg+xml');
  if (kind === 'dxf') return download(`${base}-floor-plan.dxf`, planDxf(plan, model), 'application/dxf');
  if (kind === 'csv') return download(`${base}-room-schedule.csv`, '﻿' + scheduleCsv(plan, model), 'text/csv');
  if (kind === 'json') return download(`${base}.everhall.json`, JSON.stringify(plan, null, 1), 'application/json');
  if (kind === 'png') return exportPng(plan, model, units, base);
  if (kind === 'print') { saveAutosave(plan); window.open('print.html', '_blank', 'noopener'); return Promise.resolve(); }
}

export function exportPng(plan, model, units, base, site = false) {
  return new Promise((resolve, reject) => {
    const svg = site ? siteSvg(plan, model, { units, date: today(), px: 8 }) : planSvg(plan, model, { units, date: today(), px: 12 });
    const m = svg.match(/width="(\d+)" height="(\d+)"/), w = +m[1], h = +m[2];
    const scale = Math.min(2, 8000 / Math.max(w, h));
    const img = new Image();
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = Math.round(w * scale); c.height = Math.round(h * scale);
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob(b => { if (!b) return reject(new Error('Could not create the image.')); download(`${base}-${site ? 'site' : 'floor'}-plan.png`, b); resolve(); }, 'image/png');
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not render the plan image.')); };
    img.src = url;
  });
}
