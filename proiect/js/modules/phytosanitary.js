import { sb } from '../config.js';
import { state } from '../state.js';
import { escapeHTML, showLoading, showToast, setLoading, modalConfirmare } from '../utils/dom.js';
import { fmtData } from '../utils/format.js';
import { offlineLoad, offlineWrite, cacheTableData } from '../utils/offline.js';

export async function loadFitosanitar() {
  if (!state.currentUser) return;
  const { data, error } = await offlineLoad('fitosanitar', state.currentUser.id, () =>
    sb
      .from('fitosanitar')
      .select('*')
      .eq('user_id', state.currentUser.id)
      .order('data_aplicare', { ascending: false })
  );
  if (!error && data) {
    state.fitosanitarData = data;
    renderTabelFitosanitar();
    renderFitoPauzeActive();
  }
}

export function resetFormFitosanitar() {
  const editEl = document.getElementById('fito-id-edit');
  if (editEl) editEl.value = '';
  const titleEl = document.getElementById('fito-form-title');
  if (titleEl) titleEl.textContent = 'Înregistrează tratament';
  const cancelBtn = document.getElementById('fito-cancel-btn');
  if (cancelBtn) cancelBtn.style.display = 'none';
  const btn = document.getElementById('fito-btn');
  if (btn) btn.innerHTML = '<i class="ti ti-plus"></i> Salvează tratament';

  ['fito-produs', 'fito-substanta', 'fito-doza', 'fito-suprafata', 'fito-operator', 'fito-meteo', 'fito-pauza', 'fito-reintrare', 'fito-obs'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  const parcEl = document.getElementById('fito-parcela');
  if (parcEl) parcEl.value = '';
  const dataEl = document.getElementById('fito-data');
  if (dataEl) dataEl.value = new Date().toISOString().split('T')[0];
}

export function editeazaFitosanitar(id) {
  const f = state.fitosanitarData.find(x => String(x.id) === String(id));
  if (!f) return;

  const editEl = document.getElementById('fito-id-edit');
  if (editEl) editEl.value = f.id;
  const titleEl = document.getElementById('fito-form-title');
  if (titleEl) titleEl.textContent = 'Editează tratament: ' + (f.produs || '');
  const cancelBtn = document.getElementById('fito-cancel-btn');
  if (cancelBtn) cancelBtn.style.display = 'inline-flex';

  const parcEl = document.getElementById('fito-parcela');
  if (parcEl) parcEl.value = f.parcela_id || '';
  const cultEl = document.getElementById('fito-cultura');
  if (cultEl && f.cultura) cultEl.value = f.cultura;
  const dataEl = document.getElementById('fito-data');
  if (dataEl) dataEl.value = f.data_aplicare || '';
  const tipEl = document.getElementById('fito-tip');
  if (tipEl && f.tip_tratament) tipEl.value = f.tip_tratament;

  document.getElementById('fito-produs').value = f.produs || '';
  document.getElementById('fito-substanta').value = f.substanta_activa || '';
  document.getElementById('fito-doza').value = f.doza_ha || '';
  document.getElementById('fito-suprafata').value = f.suprafata_tratata_ha || '';
  document.getElementById('fito-operator').value = f.operator || '';
  document.getElementById('fito-meteo').value = f.conditii_meteo || '';
  document.getElementById('fito-pauza').value = f.perioada_pauza_zile || '';
  document.getElementById('fito-reintrare').value = f.data_reintrare || '';
  document.getElementById('fito-obs').value = f.observatii || '';

  const btn = document.getElementById('fito-btn');
  if (btn) {
    btn.innerHTML = '<i class="ti ti-device-floppy"></i> Actualizează tratamentul';
    btn.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  showToast('Tratament încărcat pentru editare.', 'info');
}

export async function salveazaFitosanitar() {
  const editId = document.getElementById('fito-id-edit')?.value;
  const produs = document.getElementById('fito-produs').value.trim();
  const dataApl = document.getElementById('fito-data').value;
  if (!produs || !dataApl) { showToast('Completați produsul și data.', 'error'); return; }

  const parcelaOpt = document.getElementById('fito-parcela');
  const parcelaNume = parcelaOpt.value ? (parcelaOpt.options[parcelaOpt.selectedIndex]?.text || '') : '';
  const pauza = parseInt(document.getElementById('fito-pauza').value, 10) || 0;
  let reintrare = document.getElementById('fito-reintrare').value;
  if (!reintrare && pauza > 0) {
    const d = new Date(dataApl);
    d.setDate(d.getDate() + pauza);
    reintrare = d.toISOString().split('T')[0];
    document.getElementById('fito-reintrare').value = reintrare;
  }

  const payload = {
    user_id: state.currentUser.id,
    parcela_id: parcelaOpt.value || null,
    parcela_nume: parcelaNume || null,
    cultura: document.getElementById('fito-cultura').value,
    data_aplicare: dataApl,
    tip_tratament: document.getElementById('fito-tip').value,
    produs,
    substanta_activa: document.getElementById('fito-substanta').value.trim() || null,
    doza_ha: document.getElementById('fito-doza').value.trim() || null,
    suprafata_tratata_ha: parseFloat(document.getElementById('fito-suprafata').value) || null,
    operator: document.getElementById('fito-operator').value.trim() || null,
    conditii_meteo: document.getElementById('fito-meteo').value.trim() || null,
    perioada_pauza_zile: pauza || null,
    data_reintrare: reintrare || null,
    observatii: document.getElementById('fito-obs').value.trim() || null
  };

  setLoading('fito-btn', true, '', 'Se salvează...');
  const res = await offlineWrite({
    table: 'fitosanitar',
    op: editId ? 'update' : 'insert',
    payload,
    id: editId || null
  });
  setLoading('fito-btn', false, 'ti-plus', 'Salvează tratament');
  if (res.error) { showToast('Eroare: ' + res.error.message, 'error'); return; }

  resetFormFitosanitar();

  if (res.offline) {
    if (editId) {
      state.fitosanitarData = state.fitosanitarData.map(f => String(f.id) === String(editId) ? { ...f, ...payload, _offlinePending: true } : f);
    } else {
      state.fitosanitarData = [{ id: res.localId, ...payload, _offlinePending: true }, ...state.fitosanitarData];
    }
    await cacheTableData('fitosanitar', state.currentUser.id, state.fitosanitarData);
    renderTabelFitosanitar();
    renderFitoPauzeActive();
    showToast('Tratament salvat offline! Se va sincroniza automat la revenirea internetului.', 'info', 5000);
    return;
  }

  showToast(editId ? 'Tratament actualizat!' : 'Tratament înregistrat!', 'success');
  await loadFitosanitar();
}

export async function stergeFitosanitar(id) {
  const confirmat = await modalConfirmare('Șterge tratament', 'Sigur ștergeți această înregistrare din registrul fitosanitar?');
  if (!confirmat) return;

  showLoading(true);
  const res = await offlineWrite({ table: 'fitosanitar', op: 'delete', id });
  showLoading(false);
  if (res.error) { showToast('Eroare: ' + res.error.message, 'error'); return; }

  if (res.offline) {
    state.fitosanitarData = state.fitosanitarData.filter(f => String(f.id) !== String(id));
    await cacheTableData('fitosanitar', state.currentUser.id, state.fitosanitarData);
    renderTabelFitosanitar();
    renderFitoPauzeActive();
    showToast('Tratament șters offline — se va sincroniza automat.', 'info');
    return;
  }

  showToast('Tratament șters.', 'info');
  await loadFitosanitar();
}

export function renderTabelFitosanitar() {
  const tbody = document.getElementById('tabel-fitosanitar');
  if (!tbody) return;
  if (!state.fitosanitarData.length) {
    tbody.innerHTML = '<tr><td colspan="9" style="text-align:center;padding:24px;color:var(--gray-400)">Nicio inregistrare.</td></tr>';
    return;
  }
  tbody.innerHTML = state.fitosanitarData.map(f => {
    const reintrareDepasita = f.data_reintrare && new Date(f.data_reintrare) < new Date();
    const id = String(f.id);
    return '<tr>'
      + '<td>' + fmtData(f.data_aplicare) + '</td>'
      + '<td>' + escapeHTML(f.parcela_nume || '-') + '</td>'
      + '<td>' + escapeHTML(f.cultura || '-') + '</td>'
      + '<td><b>' + escapeHTML(f.produs) + '</b><div style="font-size:11px;color:var(--gray-400)">' + escapeHTML(f.substanta_activa || '') + '</div></td>'
      + '<td><span class="badge badge-blue">' + escapeHTML(f.tip_tratament) + '</span></td>'
      + '<td>' + escapeHTML(f.doza_ha || '-') + '</td>'
      + '<td>' + (f.suprafata_tratata_ha ? f.suprafata_tratata_ha + ' ha' : '-') + '</td>'
      + '<td>' + (f.data_reintrare ? '<span style="color:' + (reintrareDepasita ? 'var(--ai-green)' : 'var(--danger)') + '">' + fmtData(f.data_reintrare) + '</span>' : '-') + '</td>'
      + '<td><div style="display:flex;gap:6px">'
      + '<button class="btn btn-ghost btn-sm" onclick="editeazaFitosanitar(this.dataset.id)" data-id="' + escapeHTML(id) + '" style="width:auto;padding:5px 10px" title="Editează"><i class="ti ti-edit"></i></button>'
      + '<button class="btn btn-danger btn-sm" onclick="stergeFitosanitar(this.dataset.id)" data-id="' + escapeHTML(id) + '" style="width:auto;padding:5px 10px" title="Șterge"><i class="ti ti-trash"></i></button>'
      + '</div></td>'
      + '</tr>';
  }).join('');
}

export function renderFitoPauzeActive() {
  const cont = document.getElementById('fito-pauze-active');
  if (!cont) return;
  const azi = new Date();
  azi.setHours(0, 0, 0, 0);
  const active = state.fitosanitarData.filter(f => f.data_reintrare && new Date(f.data_reintrare) >= azi);
  if (!active.length) {
    cont.innerHTML = '<div style="color:var(--ai-green);font-size:13px;text-align:center;padding:20px"><i class="ti ti-circle-check" style="font-size:20px;display:block;margin-bottom:6px"></i>Nicio restrictie activa</div>';
    return;
  }
  cont.innerHTML = active.map(f => {
    const zileRamase = Math.ceil((new Date(f.data_reintrare) - azi) / (1000 * 60 * 60 * 24));
    return '<div style="background:#fce8e8;border:1px solid #f0b0b0;border-radius:10px;padding:12px;margin-bottom:8px">'
      + '<div style="font-weight:700;font-size:13px;color:var(--danger)">' + escapeHTML(f.produs) + '</div>'
      + '<div style="font-size:12px;color:var(--gray-600);margin-top:2px">' + escapeHTML(f.parcela_nume || '-') + ' - Reintrare: ' + fmtData(f.data_reintrare) + '</div>'
      + '<div style="font-size:12px;font-weight:600;color:var(--danger);margin-top:4px">' + zileRamase + ' zile ramase</div>'
      + '</div>';
  }).join('');
}
