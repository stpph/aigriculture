import { sb } from '../config.js';
import { state } from '../state.js';
import { escapeHTML, showLoading, showToast, setLoading } from '../utils/dom.js';
import { fmtData, isMotorMachinery } from '../utils/format.js';
import { offlineLoad, offlineWrite, cacheTableData } from '../utils/offline.js';
import { updateDashboard } from './dashboard.js';
import { updateAllParcelaSelects } from './parcels.js';

export async function loadUtilaje() {
  if (!state.currentUser) return;
  const { data, error } = await offlineLoad('utilaje', state.currentUser.id, () =>
    sb
      .from('utilaje')
      .select('*')
      .eq('user_id', state.currentUser.id)
      .order('created_at', { ascending: false })
  );
  if (!error && data) {
    state.utilajeData = data;
    renderListaUtilaje();
    renderUtilajAlerte();
  }
}

export async function salveazaUtilaj() {
  const editId = document.getElementById('utilaj-id-edit').value;
  const pozaExistenta = document.getElementById('utilaj-poza')?.value || null;
  const payload = {
    user_id: state.currentUser.id,
    nume: document.getElementById('utilaj-nume').value.trim(),
    tip: document.getElementById('utilaj-tip').value,
    marca: document.getElementById('utilaj-marca').value.trim() || null,
    model: document.getElementById('utilaj-model').value.trim() || null,
    an_fabricatie: parseInt(document.getElementById('utilaj-an').value, 10) || null,
    numar_inmatriculare: document.getElementById('utilaj-nr').value.trim() || null,
    ore_motor: parseFloat(document.getElementById('utilaj-ore').value) || 0,
    ore_la_ultima_revizie: parseFloat(document.getElementById('utilaj-ore-revizie').value) || 0,
    interval_revizie_ore: parseFloat(document.getElementById('utilaj-interval').value) || 250,
    data_ultima_revizie: document.getElementById('utilaj-revizie').value || null,
    status: document.getElementById('utilaj-status').value,
    observatii: document.getElementById('utilaj-obs').value.trim() || null,
    poza_url: editId ? pozaExistenta : null
  };
  if (!payload.nume) { showToast('Introduceti denumirea utilajului.', 'error'); return; }

  setLoading('utilaj-btn', true, '', 'Se salvează...');
  const fileInput = document.getElementById('utilaj-poza-file');
  const file = fileInput?.files[0];
  if (file && navigator.onLine) {
    try {
      const fileName = 'utilaj-' + Date.now() + '.' + file.name.split('.').pop();
      const { error: uploadError } = await sb.storage.from('utilaje').upload(fileName, file, { upsert: true });
      if (!uploadError) {
        const { data: urlData } = sb.storage.from('utilaje').getPublicUrl(fileName);
        payload.poza_url = urlData.publicUrl;
      }
    } catch { }
  }

  const res = await offlineWrite({
    table: 'utilaje',
    op: editId ? 'update' : 'insert',
    payload,
    id: editId || null
  });
  setLoading('utilaj-btn', false, 'ti-plus', 'Salveaza utilaj');
  if (res.error) { showToast('Eroare: ' + res.error.message, 'error'); return; }

  inchideModalUtilaj();
  if (res.offline) {
    if (editId) {
      state.utilajeData = state.utilajeData.map(u => u.id === editId ? { ...u, ...payload, _offlinePending: true } : u);
    } else {
      state.utilajeData = [{ id: res.localId, ...payload, created_at: new Date().toISOString(), _offlinePending: true }, ...state.utilajeData];
    }
    await cacheTableData('utilaje', state.currentUser.id, state.utilajeData);
    renderListaUtilaje();
    renderUtilajAlerte();
    updateAllParcelaSelects();
    updateDashboard();
    showToast('Utilaj salvat offline! Se va sincroniza automat la revenirea internetului.', 'info', 5000);
    return;
  }

  showToast('Utilaj salvat!', 'success');
  await loadUtilaje();
  updateAllParcelaSelects();
  updateDashboard();
}

export function resetFormUtilaj() {
  document.getElementById('utilaj-id-edit').value = '';
  document.getElementById('utilaj-form-title').textContent = 'Adauga utilaj';
  ['utilaj-nume', 'utilaj-marca', 'utilaj-model', 'utilaj-an', 'utilaj-nr', 'utilaj-ore', 'utilaj-ore-revizie', 'utilaj-interval', 'utilaj-revizie', 'utilaj-obs'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  document.getElementById('utilaj-btn').innerHTML = '<i class="ti ti-plus"></i> Salveaza utilaj';
  const fileInput = document.getElementById('utilaj-poza-file');
  if (fileInput) fileInput.value = '';
  const preview = document.getElementById('utilaj-poza-preview');
  if (preview) preview.style.display = 'none';
  const pozaEl = document.getElementById('utilaj-poza');
  if (pozaEl) pozaEl.value = '';
}

export function previewPozaUtilaj(input) {
  const file = input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = e => {
    const preview = document.getElementById('utilaj-poza-preview');
    const img = document.getElementById('utilaj-poza-img');
    if (preview && img) {
      img.src = e.target.result;
      preview.style.display = 'block';
    }
  };
  reader.readAsDataURL(file);
}

export function editeazaUtilaj(id) {
  const u = state.utilajeData.find(x => x.id === id);
  if (!u) return;
  document.getElementById('utilaj-id-edit').value = u.id;
  document.getElementById('utilaj-form-title').textContent = 'Editare: ' + u.nume;
  document.getElementById('utilaj-btn').innerHTML = '<i class="ti ti-device-floppy"></i> Salveaza Modificarile';
  document.getElementById('utilaj-nume').value = u.nume;
  document.getElementById('utilaj-tip').value = u.tip;
  document.getElementById('utilaj-marca').value = u.marca || '';
  document.getElementById('utilaj-model').value = u.model || '';
  document.getElementById('utilaj-an').value = u.an_fabricatie || '';
  document.getElementById('utilaj-nr').value = u.numar_inmatriculare || '';
  document.getElementById('utilaj-ore').value = u.ore_motor || '';
  document.getElementById('utilaj-interval').value = u.interval_revizie_ore || 250;
  document.getElementById('utilaj-revizie').value = u.data_ultima_revizie || '';
  document.getElementById('utilaj-status').value = u.status || 'functional';
  document.getElementById('utilaj-obs').value = u.observatii || '';
  document.getElementById('utilaj-ore-revizie').value = u.ore_la_ultima_revizie || '';
  const pozaEl = document.getElementById('utilaj-poza');
  if (pozaEl) pozaEl.value = u.poza_url || '';
  deschideModalUtilaj();
}

export async function stergeUtilaj(id) {
  if (!confirm('Sigur ștergeți acest utilaj?')) return;
  showLoading(true);
  const res = await offlineWrite({ table: 'utilaje', op: 'delete', id });
  showLoading(false);
  if (res.error) { showToast('Eroare: ' + res.error.message, 'error'); return; }
  if (res.offline) {
    state.utilajeData = state.utilajeData.filter(u => u.id !== id);
    await cacheTableData('utilaje', state.currentUser.id, state.utilajeData);
    renderListaUtilaje();
    renderUtilajAlerte();
    updateAllParcelaSelects();
    updateDashboard();
    showToast('Utilaj șters offline — se va sincroniza automat.', 'info');
    return;
  }
  showToast('Utilaj șters.', 'info');
  await loadUtilaje();
  updateAllParcelaSelects();
  updateDashboard();
}

export function renderListaUtilaje() {
  const cont = document.getElementById('lista-utilaje');
  if (!cont) return;
  const statusColors = { functional: 'badge-green', revizie: 'badge-wheat', defect: 'badge-red', vandut: 'badge-blue' };
  const statusLabels = { functional: 'Functional', revizie: 'La revizie', defect: 'Defect', vandut: 'Vandut' };

  const areAlerte = state.utilajeData.some(u => {
    if (u.status === 'defect') return true;
    if (u.ore_motor && u.interval_revizie_ore) {
      const oreDeAtunci = u.ore_motor - (u.ore_la_ultima_revizie || 0);
      return oreDeAtunci / u.interval_revizie_ore * 100 >= 90;
    }
    return false;
  });

  let html = '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;flex-wrap:wrap;gap:10px">'
    + '<div style="font-weight:700;font-size:15px">Parcul de utilaje</div>'
    + '<div style="display:flex;gap:8px">'
    + (areAlerte ? '<button class="btn btn-wheat btn-sm" onclick="deschideModalAlerteUtilaj()" style="width:auto"><i class="ti ti-alert-triangle"></i> Alerte mentenanta</button>' : '')
    + '<button class="btn btn-primary btn-sm" onclick="resetFormUtilaj();deschideModalUtilaj()" style="width:auto"><i class="ti ti-plus"></i> Adauga utilaj</button>'
    + '</div></div>';

  if (!state.utilajeData.length) {
    html += '<div style="color:var(--gray-400);font-size:13px;text-align:center;padding:24px">Niciun utilaj inregistrat.</div>';
    cont.innerHTML = html;
    return;
  }

  html += '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px">';
  html += state.utilajeData.map(u => {
    const needsService = u.ore_motor && u.interval_revizie_ore && (u.ore_motor - (u.ore_la_ultima_revizie || 0)) / u.interval_revizie_ore * 100 >= 90;
    const bgStyle = u.poza_url
      ? 'background:linear-gradient(rgba(0,0,0,0.55),rgba(0,0,0,0.75)),url(' + u.poza_url + ') center/cover no-repeat;'
      : '';
    const textColor = u.poza_url ? 'color:#fff' : 'color:var(--soil)';
    const textMuted = u.poza_url ? 'color:rgba(255,255,255,0.7)' : 'color:var(--gray-600)';
    const btnStyle = u.poza_url ? 'background:rgba(255,255,255,0.15);color:#fff;border-color:rgba(255,255,255,0.3)' : '';

    return '<div style="padding:0;margin-bottom:0;overflow:hidden;border-radius:14px;background:var(--white);border:1px solid var(--gray-200);box-shadow:var(--shadow-xs);' + bgStyle + '">'
      + (needsService ? '<div style="background:rgba(217,119,6,0.9);padding:5px 12px;font-size:11px;font-weight:700;color:#fff"><i class="ti ti-alert-triangle"></i> Revizie apropiata!</div>' : '')
      + '<div style="padding:16px">'
      + '<div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:10px">'
      + '<div><div style="font-weight:700;font-size:15px;' + textColor + '">' + escapeHTML(u.nume) + '</div>'
      + '<div style="font-size:12px;margin-top:2px;' + textMuted + '">' + escapeHTML(u.marca || '') + ' ' + escapeHTML(u.model || '') + ' · ' + (u.an_fabricatie || '—') + '</div></div>'
      + '<span class="badge ' + (statusColors[u.status] || 'badge-wheat') + '">' + (statusLabels[u.status] || u.status) + '</span>'
      + '</div>'
      + '<div style="font-size:12px;margin-bottom:6px;' + textMuted + '"><i class="ti ti-activity"></i> ' + (u.ore_motor || 0) + ' h ' + (isMotorMachinery(u.tip) ? 'motor · Revizie la ' + (u.interval_revizie_ore || 250) + ' h' : '') + '</div>'
      + (u.data_ultima_revizie ? '<div style="font-size:12px;margin-bottom:10px;' + textMuted + '"><i class="ti ti-calendar-check"></i> Ultima revizie: ' + fmtData(u.data_ultima_revizie) + (u.ore_la_ultima_revizie ? ' la ' + u.ore_la_ultima_revizie + ' h' : '') + '</div>' : '<div style="margin-bottom:10px"></div>')
      + '<div style="display:flex;gap:6px">'
      + '<button class="btn btn-ghost btn-sm" onclick="editeazaUtilaj(\'' + u.id + '\')" style="flex:1;' + btnStyle + '"><i class="ti ti-edit"></i> Editeaza</button>'
      + '<button class="btn btn-danger btn-sm" onclick="stergeUtilaj(\'' + u.id + '\')" style="width:auto;padding:6px 10px"><i class="ti ti-trash"></i></button>'
      + '</div></div></div>';
  }).join('');

  html += '</div>';
  cont.innerHTML = html;
}

export function renderUtilajAlerte() {
  const cont = document.getElementById('utilaje-alerte');
  if (!cont) return;
  const alerte = state.utilajeData.filter(u => {
    if (u.status === 'defect') return true;
    if (u.ore_motor && u.interval_revizie_ore) {
      const oreDeAtunci = u.ore_motor - (u.ore_la_ultima_revizie || 0);
      const procent = oreDeAtunci / u.interval_revizie_ore * 100;
      return procent >= 90;
    }
    return false;
  });
  if (!alerte.length) {
    cont.innerHTML = '<div style="color:var(--ai-green);font-size:13px;text-align:center;padding:20px"><i class="ti ti-circle-check" style="font-size:20px;display:block;margin-bottom:6px"></i>Toate utilajele sunt in ordine!</div>';
    return;
  }
  cont.innerHTML = alerte.map(u => {
    const isDefect = u.status === 'defect';
    const oreDeAtunci = u.ore_motor - (u.ore_la_ultima_revizie || 0);
    const oreRamase = u.interval_revizie_ore - oreDeAtunci;
    const mesaj = isDefect
      ? 'Utilaj marcat ca defect - necesita interventie'
      : 'Revizie necesara in ' + oreRamase.toFixed(0) + ' h (' + oreDeAtunci.toFixed(0) + ' h de la ultima revizie, interval ' + u.interval_revizie_ore + ' h)';
    const culoare = isDefect ? 'var(--danger)' : 'var(--wheat)';
    const icon = isDefect ? 'ti-tool' : 'ti-alert-triangle';
    const bgStyle = isDefect ? 'border-color:#f0b0b0;background:#fce8e8' : 'border-color:#f0d58a;background:#fffbf0';
    const btnRevizie = !isDefect
      ? '<button class="btn btn-primary btn-sm" onclick="marcheazaRevizie(\'' + u.id + '\')" style="width:auto;margin-top:8px;padding:6px 14px"><i class="ti ti-check"></i> Revizie efectuata</button>'
      : '';
    return '<div class="alert-box" style="' + bgStyle + '">'
      + '<i class="ti ' + icon + '" style="color:' + culoare + '"></i>'
      + '<div style="flex:1">'
      + '<b style="font-size:13px">' + escapeHTML(u.nume) + '</b>'
      + '<div style="font-size:12px;color:var(--gray-600);margin-top:2px">' + mesaj + '</div>'
      + btnRevizie
      + '</div></div>';
  }).join('');
}

export async function marcheazaRevizie(id) {
  const u = state.utilajeData.find(x => x.id === id);
  if (!u) return;
  const today = new Date().toISOString().split('T')[0];
  const payload = {
    data_ultima_revizie: today,
    ore_la_ultima_revizie: u.ore_motor,
    status: 'functional'
  };
  showLoading(true);
  const res = await offlineWrite({ table: 'utilaje', op: 'update', payload, id });
  showLoading(false);
  if (res.error) { showToast('Eroare: ' + res.error.message, 'error'); return; }
  if (res.offline) {
    state.utilajeData = state.utilajeData.map(x => x.id === id ? { ...x, ...payload, _offlinePending: true } : x);
    await cacheTableData('utilaje', state.currentUser.id, state.utilajeData);
    renderListaUtilaje();
    renderUtilajAlerte();
    showToast('Revizie salvată offline — se va sincroniza automat.', 'info');
    return;
  }
  showToast('Revizie inregistrata la ' + u.ore_motor + ' h!', 'success');
  await loadUtilaje();
}

export function deschideModalUtilaj() {
  const modal = document.getElementById('modal-utilaj');
  if (modal) modal.style.display = 'flex';
}

export function inchideModalUtilaj() {
  const modal = document.getElementById('modal-utilaj');
  if (modal) modal.style.display = 'none';
  resetFormUtilaj();
}

export function deschideModalAlerteUtilaj() {
  const modal = document.getElementById('modal-alerte-utilaj');
  if (modal) modal.style.display = 'flex';
  renderUtilajAlerte();
}
