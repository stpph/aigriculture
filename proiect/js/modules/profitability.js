import { state } from '../state.js';
import { escapeHTML } from '../utils/dom.js';
import { fmtRON } from '../utils/format.js';

export function calculeazaProfitabilitate() {
  const totalVenit = state.cheltuieliData.filter(c => c.tip === 'venit').reduce((s, c) => s + parseFloat(c.suma || 0), 0);
  const totalChelt = state.cheltuieliData.filter(c => c.tip === 'cheltuiala').reduce((s, c) => s + parseFloat(c.suma || 0), 0);
  const profit = totalVenit - totalChelt;
  const marja = totalVenit > 0 ? Math.round(profit / totalVenit * 100) : 0;

  document.getElementById('prof-venit-total').textContent = fmtRON(totalVenit);
  document.getElementById('prof-chelt-total').textContent = fmtRON(totalChelt);
  const marjaEl = document.getElementById('prof-marja');
  if (marjaEl) {
    marjaEl.textContent = marja + '%';
    marjaEl.style.color = marja >= 0 ? 'var(--ai-green)' : 'var(--danger)';
  }
  const dProfit = document.getElementById('d-profit');
  if (dProfit) dProfit.textContent = profit.toLocaleString('ro-RO');

  const cultVenit = {};
  state.recolteData.forEach(r => {
    cultVenit[r.cultura] = (cultVenit[r.cultura] || 0) + parseFloat(r.venit_total || 0);
  });
  const cultCont = document.getElementById('prof-per-cultura');
  if (cultCont) {
    if (!Object.keys(cultVenit).length) {
      cultCont.innerHTML = '<div style="color:var(--gray-400);font-size:13px;text-align:center;padding:24px">Necesită date de recolte.</div>';
    } else {
      cultCont.innerHTML = Object.entries(cultVenit)
        .map(([c, v]) => `<div style="margin-bottom:12px;padding:12px;background:var(--mist);border-radius:10px"><div style="font-weight:700;font-size:14px;margin-bottom:4px">${escapeHTML(c)}</div><div style="font-size:13px;color:var(--ai-green)">Venit: <b>${fmtRON(v)}</b></div></div>`)
        .join('');
    }
  }

  const parcelaVenit = {};
  state.recolteData.forEach(r => {
    if (r.parcela_nume) parcelaVenit[r.parcela_nume] = (parcelaVenit[r.parcela_nume] || 0) + parseFloat(r.venit_total || 0);
  });
  const parcCont = document.getElementById('prof-per-parcela');
  if (parcCont) {
    if (!Object.keys(parcelaVenit).length) {
      parcCont.innerHTML = '<div style="color:var(--gray-400);font-size:13px;text-align:center;padding:24px">Necesită date de recolte.</div>';
    } else {
      parcCont.innerHTML = Object.entries(parcelaVenit)
        .map(([p, v]) => `<div style="margin-bottom:12px;padding:12px;background:var(--mist);border-radius:10px"><div style="font-weight:700;font-size:14px;margin-bottom:4px"><i class="ti ti-map-2" style="color:var(--ai-green)"></i> ${escapeHTML(p)}</div><div style="font-size:13px;color:var(--ai-green)">Venit: <b>${fmtRON(v)}</b></div></div>`)
        .join('');
    }
  }

  const costTonaCont = document.getElementById('prof-cost-tona');
  if (costTonaCont) {
    const cultTone = {};
    state.recolteData.forEach(r => {
      cultTone[r.cultura] = (cultTone[r.cultura] || 0) + parseFloat(r.cantitate_tone || 0);
    });
    if (!Object.keys(cultTone).length) {
      costTonaCont.innerHTML = '<div style="color:var(--gray-400);font-size:13px;text-align:center;padding:24px">Necesită date de recolte.</div>';
      return;
    }
    const totalCheltGlobal = totalChelt / Math.max(Object.keys(cultTone).length, 1);
    costTonaCont.innerHTML = Object.entries(cultTone).map(([c, t]) => {
      const costTona = t > 0 ? totalCheltGlobal / t : 0;
      const pretMed = state.recolteData
        .filter(r => r.cultura === c && r.pret_vanzare_ron_tona)
        .reduce((s, r, _, a) => s + parseFloat(r.pret_vanzare_ron_tona) / a.length, 0);
      const profitTona = pretMed - costTona;
      const profCuloare = profitTona >= 0 ? 'var(--ai-green)' : 'var(--danger)';
      const profSemn = profitTona >= 0 ? '+' : '';
      const pretBlock = pretMed > 0
        ? '<div style="text-align:center"><div style="font-size:11px;color:var(--gray-400);text-transform:uppercase">Pret vanzare/t</div><div style="font-weight:700;font-size:16px;color:var(--ai-blue)">' + fmtRON(pretMed) + '</div></div>'
          + '<div style="text-align:center"><div style="font-size:11px;color:var(--gray-400);text-transform:uppercase">Profit/t</div><div style="font-weight:700;font-size:16px;color:' + profCuloare + '">' + profSemn + fmtRON(profitTona) + '</div></div>'
        : '';
      return '<div style="padding:14px;background:var(--mist);border-radius:10px;margin-bottom:10px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">'
        + '<div><div style="font-weight:700;font-size:14px">' + escapeHTML(c) + '</div>'
        + '<div style="font-size:12px;color:var(--gray-600)">' + t.toFixed(2) + ' tone recoltate</div></div>'
        + '<div style="display:flex;gap:12px;flex-wrap:wrap">'
        + '<div style="text-align:center"><div style="font-size:11px;color:var(--gray-400);text-transform:uppercase">Cost/t</div>'
        + '<div style="font-weight:700;font-size:16px;color:var(--danger)">' + fmtRON(costTona) + '</div></div>'
        + pretBlock
        + '</div></div>';
    }).join('');
  }
}
