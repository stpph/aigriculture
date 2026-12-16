export function normalizeText(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function isMotorMachinery(tip) {
  return ['tractor', 'combina', 'generator'].includes(normalizeText(tip));
}

export function fmtRON(v) {
  return (parseFloat(v) || 0).toLocaleString('ro-RO', { maximumFractionDigits: 0 }) + ' RON';
}

export function fmtData(d) {
  return d ? new Date(d).toLocaleDateString('ro-RO') : '—';
}

export function sezonCurent() {
  const a = new Date();
  const s = a.getMonth() >= 9 ? a.getFullYear() : a.getFullYear() - 1;
  return s + '-' + (s + 1);
}

export function anAgricolDinData(dateStr) {
  if (!dateStr) return null;
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return null;
  const luna = d.getMonth();
  const an = d.getFullYear();
  return luna >= 9 ? `${an}-${an + 1}` : `${an - 1}-${an}`;
}

export function isoLocal(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

export function hashString(s) {
  return [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
}

export function hexToRgb(h) {
  return [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
}

export function culoareRampa(rampa, t) {
  const clamped = Math.max(0, Math.min(1, t));
  const x = clamped * (rampa.length - 1);
  const i = Math.min(Math.floor(x), rampa.length - 2);
  const f = x - i;
  const a = hexToRgb(rampa[i]);
  const b = hexToRgb(rampa[i + 1]);
  return a.map((v, k) => Math.round(v + (b[k] - v) * f));
}
