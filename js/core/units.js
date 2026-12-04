// Formatting helpers. Plans are stored in feet; metric is a display option only.
export const FT_TO_M = 0.3048;
export const SF_TO_M2 = 0.09290304;

export function ftin(v) {
  const neg = v < 0; v = Math.abs(v);
  let f = Math.floor(v + 1e-9), i = Math.round((v - f) * 12);
  if (i === 12) { f++; i = 0; }
  return `${neg ? '-' : ''}${f}'-${i}"`;
}
export const fmtLen = (ft, units = 'imperial') => units === 'metric' ? `${(ft * FT_TO_M).toFixed(2)} m` : ftin(ft);
export const fmtArea = (sf, units = 'imperial') => units === 'metric' ? `${(sf * SF_TO_M2).toFixed(1)} m²` : `${Math.round(sf).toLocaleString('en-CA')} sq ft`;
export const fmtAreaShort = (sf, units = 'imperial') => units === 'metric' ? `${(sf * SF_TO_M2).toFixed(1)} m²` : `${Math.round(sf)} sf`;
export const fmtMoney = v => '$' + Math.round(v).toLocaleString('en-CA');
export const snap = (v, step = 0.5) => Math.round(v / step) * step;
export const round3 = v => +(+v).toFixed(3);
