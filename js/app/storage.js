// Browser-only persistence. Everything stays in this browser's localStorage; nothing is sent anywhere.
import { normalizePlan } from '../core/plan.js';
import { TEMPLATES } from '../core/templates.js';

export const KEY = 'everhall.plan.v1';
export const UNITS_KEY = 'everhall.units';

export function loadAutosave() {
  try { const s = localStorage.getItem(KEY); return s ? normalizePlan(JSON.parse(s)) : null; } catch (e) { return null; }
}
// Returns true, 'no-image' (saved without the ground image because storage is full) or false.
export function saveAutosave(plan) {
  try { localStorage.setItem(KEY, JSON.stringify(plan)); return true; } catch (e) { /* quota or blocked */ }
  const g = plan.site && plan.site.ground;
  if (g && g.src) {
    try { const slim = { ...plan, site: { ...plan.site, ground: { ...g, src: '', omitted: true } } }; localStorage.setItem(KEY, JSON.stringify(slim)); return 'no-image'; } catch (e) { /* still too big */ }
  }
  return false;
}
export function getUnits() { try { return localStorage.getItem(UNITS_KEY) === 'metric' ? 'metric' : 'imperial'; } catch (e) { return 'imperial'; } }
export function setUnits(u) { try { localStorage.setItem(UNITS_KEY, u); } catch (e) { /* storage unavailable */ } }

// Plan requested by the page URL (?template=key), else the autosave.
export function planFromUrl() {
  const q = new URLSearchParams(location.search), t = q.get('template');
  if (t && TEMPLATES[t]) return { plan: TEMPLATES[t].make(), source: 'template', key: t };
  return { plan: loadAutosave(), source: 'autosave' };
}

export function download(name, data, type) {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
export const fileSafe = s => (String(s || 'plan').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'plan');
