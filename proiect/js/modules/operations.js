import { sb, LUCRARI_PER_PAGINA } from '../config.js';
import { state } from '../state.js';
import { escapeHTML, showLoading, showToast, setLoading } from '../utils/dom.js';
import { fmtData } from '../utils/format.js';
import { offlineLoad, offlineWrite, cacheTableData } from '../utils/offline.js';
import { renderPagination } from '../utils/pagination.js';
import { loadUtilaje, renderListaUtilaje, renderUtilajAlerte } from './machinery.js';
import { updateDashboard } from './dashboard.js';

export async function loadLucrari() {
  if (!state.currentUser) return;
  const { data, error } = await offlineLoad('lucrari', state.currentUser.id, () =>
    sb
      .from('lucrari')
      .select('*')
      .eq('user_id', state.currentUser.id)
      .order('data_lucrare', { ascending: false })
  );
  if (!error && data) {
    state.lucrariData = data;
    renderTabelLucrari();
    renderLucrariStats();
  }
}

export async function salveazaLucrare() {
  const editId = document.getElementById('luc-id-edit').value;
  const parcelaOpt = document.getElementById('luc-parcela');
  const parcelaId = parcelaOpt.value;
  const parcelaNume = parcelaOpt.options[parcelaOpt.selectedIndex]?.text || '';
  const payload = {
    user_id: state.currentUser.id,
    tip_lucrare: document.getElementById('luc-tip').value,
    parcela_id: parcelaId || null,
    parcela_nume: parcelaNume || null,
    data_lucrare: document.getElementById('luc-data').value,
    status: document.getElementById('luc-status').value,
    utilaj: document.getElementById('luc-utilaj').value || null,
    implement: document.getElementById('luc-implement').value || null,
    operator: document.getElementById('luc-operator').value.trim() || null,
    durata_ore: parseFloat(document.getElementById('luc-durata').value) || null,
    observatii: document.getElementById('luc-obs').value.trim() || null
  };
  if (!payload.data_lucrare) { showToast('Selectați data lucrării.', 'error'); return; }

  setLoading('luc-btn', true, '', 'Se salvează...');
  const res = await offlineWrite({
    table: 'lucrari',
    op: editId ? 'update' : 'insert',
    payload,
    id: editId || null
  });
  setLoading('luc-btn', false, 'ti-plus', 'Salvează lucrare');
  if (res.error) { showToast('Eroare: ' + res.error.message, 'error'); return; }

  const utilajNume = document.getElementById('luc-utilaj').value;
  const implementNume = document.getElementById('luc-implement').value;
  const durata = parseFloat(document.getElementById('luc-durata').value) || 0;
  let utilajActualizatOffline = false;
  if (durata > 0 && !editId) {
    const utilajeDeActualizat = [utilajNume, implementNume].filter(Boolean);
    for (const nume of utilajeDeActualizat) {
      const utilaj = state.utilajeData.find(u => u.nume === nume);
      if (utilaj) {
        const oreNoi = (parseFloat(utilaj.ore_motor) || 0) + durata;
        const uRes = await offlineWrite({ table: 'utilaje', op: 'update', payload: { ore_motor: oreNoi }, id: utilaj.id });
        if (uRes.offline) {
          utilajActualizatOffline = true;
          state.utilajeData = state.utilajeData.map(u => u.id === utilaj.id ? { ...u, ore_motor: oreNoi } : u);
        }
      }
    }
    if (utilajeDeActualizat.length > 0) {
      if (utilajActualizatOffline) {
        await cacheTableData('utilaje', state.currentUser.id, state.utilajeData);
        renderListaUtilaje();
        renderUtilajAlerte();
      } else {
        await loadUtilaje();
      }
    }
  }

  resetFormLucrare();
  if (res.offline) {
    if (editId) {
      state.lucrariData = state.lucrariData.map(l => l.id === editId ? { ...l, ...payload, _offlinePending: true } : l);
    } else {
      state.lucrariData = [{ id: res.localId, ...payload, _offlinePending: true }, ...state.lucrariData];
    }
    await cacheTableData('lucrari', state.currentUser.id, state.lucrariData);
    renderTabelLucrari();
    renderLucrariStats();
    updateDashboard();
    showToast('Lucrare salvată offline! Se va sincroniza automat la revenirea internetului.', 'info', 5000);
    return;
  }

  showToast('Lucrare salvata!', 'success');
  await loadLucrari();
  updateDashboard();
}

export function resetFormLucrare() {
  document.getElementById('luc-id-edit').value = '';
  ['luc-utilaj', 'luc-implement', 'luc-operator', 'luc-obs', 'luc-durata'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  document.getElementById('luc-btn').innerHTML = '<i class="ti ti-plus"></i> Salvează lucrare';
}

export function editeazaLucrare(id) {
  const l = state.lucrariData.find(x => x.id === id);
  if (!l) return;
  document.getElementById('luc-id-edit').value = l.id;
  document.getElementById('luc-tip').value = l.tip_lucrare || '';
  document.getElementById('luc-parcela').value = l.parcela_id || '';
  document.getElementById('luc-data').value = l.data_lucrare || '';
  document.getElementById('luc-status').value = l.status || 'finalizat';
  document.getElementById('luc-utilaj').value = l.utilaj || '';
  const implementEl = document.getElementById('luc-implement');
  if (implementEl) implementEl.value = l.implement || '';
  document.getElementById('luc-operator').value = l.operator || '';
  document.getElementById('luc-durata').value = l.durata_ore || '';
  document.getElementById('luc-obs').value = l.observatii || '';

  const btn = document.getElementById('luc-btn');
  btn.innerHTML = '<i class="ti ti-device-floppy"></i> Actualizeaza lucrarea';
  btn.scrollIntoView({ behavior: 'smooth', block: 'center' });
  showToast('Lucrare incarcata pentru editare.', 'info');
}

export async function stergeLucrare(id) {
  if (!confirm('Sigur ștergeți această lucrare?')) return;
  showLoading(true);
  const res = await offlineWrite({ table: 'lucrari', op: 'delete', id });
  showLoading(false);
  if (res.error) { showToast('Eroare: ' + res.error.message, 'error'); return; }
  if (res.offline) {
    state.lucrariData = state.lucrariData.filter(l => l.id !== id);
    await cacheTableData('lucrari', state.currentUser.id, state.lucrariData);
    renderTabelLucrari();
    renderLucrariStats();
    updateDashboard();
    showToast('Lucrare ștearsă offline — se va sincroniza automat.', 'info');
    return;
  }
  showToast('Lucrare ștearsă.', 'info');
  await loadLucrari();
  updateDashboard();
}

export function renderTabelLucrari() {
  const tbody = document.getElementById('tabel-lucrari');
  if (!tbody) return;
  let list = state.lucrariData;
  const fp = document.getElementById('luc-filter-parcela')?.value;
  const ft = document.getElementById('luc-filter-tip')?.value;
  if (fp) list = list.filter(l => l.parcela_id === fp || l.parcela_nume === fp);
  if (ft) list = list.filter(l => l.tip_lucrare === ft);
  state.lucrariListaCurenta = list;

  const totalPagini = Math.ceil(list.length / LUCRARI_PER_PAGINA);
  if (state.lucrariPaginaCurenta > totalPagini) state.lucrariPaginaCurenta = 1;
  const start = (state.lucrariPaginaCurenta - 1) * LUCRARI_PER_PAGINA;
  const pagina = list.slice(start, start + LUCRARI_PER_PAGINA);

  if (!list.length) {
    tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;padding:24px;color:var(--gray-400)">Nicio lucrare.</td></tr>';
    renderPaginariLucrari(0);
    return;
  }

  const statusColors = { finalizat: 'badge-green', in_progres: 'badge-blue', planificat: 'badge-wheat' };
  const statusLabels = { finalizat: 'Finalizat', in_progres: 'In progres', planificat: 'Planificat' };
  tbody.innerHTML = pagina.map(l => (
    '<tr>'
    + '<td>' + fmtData(l.data_lucrare) + '</td>'
    + '<td>' + escapeHTML(l.tip_lucrare) + '</td>'
    + '<td>' + escapeHTML(l.parcela_nume || '-') + '</td>'
    + '<td>' + escapeHTML(l.utilaj || '-') + '</td>'
    + '<td>' + escapeHTML(l.operator || '-') + '</td>'
    + '<td>' + (l.durata_ore ? l.durata_ore + ' h' : '-') + '</td>'
    + '<td><span class="badge ' + (statusColors[l.status] || 'badge-wheat') + '">' + (statusLabels[l.status] || l.status) + '</span></td>'
    + '<td><div style="display:flex;gap:6px">'
    + '<button class="btn btn-ghost btn-sm" onclick="editeazaLucrare(\'' + l.id + '\')" style="width:auto;padding:5px 10px"><i class="ti ti-edit"></i></button>'
    + '<button class="btn btn-danger btn-sm" onclick="stergeLucrare(\'' + l.id + '\')" style="width:auto;padding:5px 10px"><i class="ti ti-trash"></i></button>'
    + '</div></td>'
    + '</tr>'
  )).join('');

  renderPaginariLucrari(totalPagini);
}

function renderPaginariLucrari(totalPagini) {
  renderPagination({
    containerId: 'lucrari-paginare',
    tableBodyId: 'tabel-lucrari',
    currentPage: state.lucrariPaginaCurenta,
    totalPages: totalPagini,
    onPageChange: schimbaPaginaLucrari
  });
}

export function schimbaPaginaLucrari(pagina) {
  state.lucrariPaginaCurenta = pagina;
  renderTabelLucrari();
}

export function filtreazaLucrari() {
  state.lucrariPaginaCurenta = 1;
  renderTabelLucrari();
}

export function renderLucrariStats() {
  const cont = document.getElementById('lucrari-stats');
  if (!cont) return;
  if (!state.lucrariData.length) {
    cont.innerHTML = '<div style="color:var(--gray-400);font-size:13px;text-align:center;padding:20px">Nicio lucrare.</div>';
    return;
  }
  const tipMap = {};
  state.lucrariData.forEach(l => { tipMap[l.tip_lucrare] = (tipMap[l.tip_lucrare] || 0) + 1; });
  const total = state.lucrariData.length;
  const totalOre = state.lucrariData.reduce((s, l) => s + (l.durata_ore || 0), 0);
  cont.innerHTML = `<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:14px">
    <div style="background:var(--ai-green-light);padding:12px;border-radius:10px;text-align:center"><div style="font-size:22px;font-weight:700;color:var(--ai-green)">${total}</div><div style="font-size:11px;color:var(--ai-green-dark);text-transform:uppercase;font-weight:600">Lucrări total</div></div>
    <div style="background:var(--ai-blue-light);padding:12px;border-radius:10px;text-align:center"><div style="font-size:22px;font-weight:700;color:var(--ai-blue)">${totalOre.toFixed(1)}</div><div style="font-size:11px;color:var(--ai-blue-dark);text-transform:uppercase;font-weight:600">Ore totale</div></div>
  </div>` + Object.entries(tipMap)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([tip, cnt]) => `<div style="margin-bottom:8px"><div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:3px"><span>${escapeHTML(tip)}</span><b>${cnt}x</b></div><div class="progress-bar"><div class="progress-fill" style="width:${Math.round(cnt / total * 100)}%"></div></div></div>`)
    .join('');
}
