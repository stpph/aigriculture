import { state } from '../state.js';
import { escapeHTML } from '../utils/dom.js';
import { fmtData } from '../utils/format.js';

export function updateDashboard() {
  const totalHa = state.parceleData.reduce((s, p) => s + (parseFloat(p.suprafata_ha) || 0), 0);
  const totalChelt = state.cheltuieliData.filter(c => c.tip === 'cheltuiala').reduce((s, c) => s + parseFloat(c.suma || 0), 0);
  const totalVenit = state.cheltuieliData.filter(c => c.tip === 'venit').reduce((s, c) => s + parseFloat(c.suma || 0), 0);
  const totalTone = state.recolteData.reduce((s, r) => s + parseFloat(r.cantitate_tone || 0), 0);

  const setText = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };

  setText('d-ha', totalHa.toFixed(1));
  setText('d-parcele', state.parceleData.length);
  setText('d-chelt', totalChelt.toLocaleString('ro-RO'));
  setText('d-recolte', totalTone.toFixed(1));
  setText('d-lucrari', state.lucrariData.length);
  setText('d-utilaje', state.utilajeData.filter(u => u.status === 'functional').length);

  const profit = totalVenit - totalChelt;
  const profEl = document.getElementById('d-profit');
  if (profEl) {
    profEl.textContent = (profit >= 0 ? '+' : '') + profit.toLocaleString('ro-RO');
    profEl.style.color = profit >= 0 ? 'var(--ai-green)' : 'var(--danger)';
  }

  const setupBanner = document.getElementById('setup-banner');
  if (setupBanner) setupBanner.style.display = state.parceleData.length === 0 ? 'block' : 'none';

  const cultCont = document.getElementById('d-culturi');
  if (cultCont) {
    cultCont.innerHTML = state.parceleData.length
      ? state.parceleData.slice(0, 3).map(p =>
          `<div class="field-item"><div><div class="field-name">${escapeHTML(p.nume)}</div><div class="field-meta">${escapeHTML(p.cultura)} · ${p.suprafata_ha} ha</div></div><span class="badge badge-green">Activă</span></div>`
        ).join('')
      : '<div style="color:var(--gray-400);font-size:13px;text-align:center;padding:24px">Nicio parcelă.</div>';
  }

  const lucCont = document.getElementById('d-ult-lucrari');
  if (lucCont) {
    lucCont.innerHTML = state.lucrariData.length
      ? state.lucrariData.slice(0, 3).map(l =>
          `<div class="field-item" style="border-left-color:var(--ai-blue)"><div><div class="field-name">${escapeHTML(l.tip_lucrare)}</div><div class="field-meta">${escapeHTML(l.parcela_nume || '—')} · ${fmtData(l.data_lucrare)}</div></div><span class="badge badge-blue">${escapeHTML(l.status)}</span></div>`
        ).join('')
      : '<div style="color:var(--gray-400);font-size:13px;text-align:center;padding:20px">Nicio lucrare.</div>';
  }

  const noteCont = document.getElementById('d-note-urgente');
  if (noteCont) {
    const urgente = state.noteData.filter(n => n.prioritate === 'urgent' && !n.completat).slice(0, 3);
    if (urgente.length) {
      noteCont.innerHTML = urgente.map(n => {
        const sc = n.data_scadenta ? '<div class="field-meta"><i class="ti ti-calendar-event"></i> Scadent: ' + fmtData(n.data_scadenta) + '</div>' : '';
        const nId = String(n.id);
        return '<div class="field-item" style="border-left-color:var(--danger)"><div><div class="field-name">' + escapeHTML(n.titlu) + '</div>' + sc + '</div>'
          + '<button class="btn btn-ghost btn-sm" onclick="marcheazaNota(\'' + nId + '\')" style="width:auto;padding:5px 10px"><i class="ti ti-check"></i></button></div>';
      }).join('');
    } else {
      noteCont.innerHTML = '<div style="color:var(--gray-400);font-size:13px;text-align:center;padding:20px">Nicio nota urgenta.</div>';
    }
  }
}
