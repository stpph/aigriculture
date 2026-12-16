import { sb } from '../config.js';
import { state } from '../state.js';
import { escapeHTML, showLoading, showToast, setLoading } from '../utils/dom.js';
import { fmtData } from '../utils/format.js';
import { offlineLoad, offlineWrite, cacheTableData } from '../utils/offline.js';
import { updateDashboard } from './dashboard.js';

export async function loadNote() {
  if (!state.currentUser) return;
  const { data, error } = await offlineLoad('note', state.currentUser.id, () =>
    sb
      .from('note')
      .select('*')
      .eq('user_id', state.currentUser.id)
      .order('created_at', { ascending: false })
  );
  if (!error && data) {
    state.noteData = data;
    renderListaNote();
    renderNoteUrgente();
  }
}

export async function salveazaNota() {
  const editId = document.getElementById('nota-id-edit').value;
  const titlu = document.getElementById('nota-titlu').value.trim();
  if (!titlu) { showToast('Introduceți titlul notei.', 'error'); return; }
  const payload = {
    user_id: state.currentUser.id,
    titlu,
    continut: document.getElementById('nota-continut').value.trim() || null,
    prioritate: document.getElementById('nota-prioritate').value,
    data_scadenta: document.getElementById('nota-scadenta').value || null
  };
  setLoading('nota-btn', true, '', 'Se salvează...');
  const res = await offlineWrite({
    table: 'note',
    op: editId ? 'update' : 'insert',
    payload,
    id: editId || null
  });
  setLoading('nota-btn', false, 'ti-plus', 'Salvează notă');
  if (res.error) { showToast('Eroare: ' + res.error.message, 'error'); return; }

  resetFormNota();
  if (res.offline) {
    if (editId) {
      state.noteData = state.noteData.map(n => String(n.id) === String(editId) ? { ...n, ...payload, _offlinePending: true } : n);
    } else {
      state.noteData = [{ id: res.localId, ...payload, completat: false, created_at: new Date().toISOString(), _offlinePending: true }, ...state.noteData];
    }
    await cacheTableData('note', state.currentUser.id, state.noteData);
    renderListaNote();
    renderNoteUrgente();
    updateDashboard();
    showToast('Notă salvată offline! Se va sincroniza automat la revenirea internetului.', 'info', 5000);
    return;
  }

  showToast('Notă salvată!', 'success');
  await loadNote();
  updateDashboard();
}

export function resetFormNota() {
  document.getElementById('nota-id-edit').value = '';
  ['nota-titlu', 'nota-continut', 'nota-scadenta'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  document.getElementById('nota-prioritate').value = 'normal';
  document.getElementById('nota-btn').innerHTML = '<i class="ti ti-plus"></i> Salvează notă';
}

export function editeazaNota(id) {
  const n = state.noteData.find(x => String(x.id) === String(id));
  if (!n) return;
  document.getElementById('nota-id-edit').value = n.id;
  document.getElementById('nota-titlu').value = n.titlu || '';
  document.getElementById('nota-continut').value = n.continut || '';
  document.getElementById('nota-prioritate').value = n.prioritate || 'normal';
  document.getElementById('nota-scadenta').value = n.data_scadenta || '';
  const btn = document.getElementById('nota-btn');
  btn.innerHTML = '<i class="ti ti-device-floppy"></i> Actualizează nota';
  btn.scrollIntoView({ behavior: 'smooth', block: 'center' });
  showToast('Notă încărcată pentru editare.', 'info');
}

export async function marcheazaNota(id) {
  const res = await offlineWrite({ table: 'note', op: 'update', payload: { completat: true }, id });
  if (res.offline) {
    state.noteData = state.noteData.map(n => String(n.id) === String(id) ? { ...n, completat: true, _offlinePending: true } : n);
    await cacheTableData('note', state.currentUser.id, state.noteData);
    renderListaNote();
    renderNoteUrgente();
    updateDashboard();
    showToast('Notă marcată offline — se va sincroniza automat.', 'info');
    return;
  }
  await loadNote();
  updateDashboard();
  showToast('Notă marcată ca rezolvată!', 'success');
}

export async function stergeNota(id) {
  showLoading(true);
  const res = await offlineWrite({ table: 'note', op: 'delete', id });
  showLoading(false);
  if (res.offline) {
    state.noteData = state.noteData.filter(n => String(n.id) !== String(id));
    await cacheTableData('note', state.currentUser.id, state.noteData);
    renderListaNote();
    renderNoteUrgente();
    updateDashboard();
    showToast('Notă ștearsă offline — se va sincroniza automat.', 'info');
    return;
  }
  await loadNote();
  updateDashboard();
}

export function renderListaNote(filter) {
  const cont = document.getElementById('lista-note');
  if (!cont) return;
  const list = filter ? state.noteData.filter(n => n.prioritate === filter) : state.noteData;
  if (!list.length) {
    cont.innerHTML = '<div style="color:var(--gray-400);font-size:13px;text-align:center;padding:24px">Nicio nota adaugata.</div>';
    return;
  }
  const prColors = { urgent: 'var(--danger)', normal: 'var(--ai-blue)', scazut: 'var(--gray-400)' };
  const prLabels = { urgent: 'Urgent', normal: 'Normal', scazut: 'Prioritate scazuta' };
  cont.innerHTML = list.map(n => {
    const scadentAzi = n.data_scadenta && new Date(n.data_scadenta) < new Date();
    const borderColor = prColors[n.prioritate] || 'var(--gray-400)';
    const opacitate = n.completat ? 'opacity:0.5;' : '';
    const bgColor = scadentAzi && !n.completat ? 'background:linear-gradient(to right,#fce8e8,#fff);' : '';
    const textDec = n.completat ? 'text-decoration:line-through' : '';
    const badgeColor = n.prioritate === 'urgent' ? 'red' : n.prioritate === 'normal' ? 'blue' : 'wheat';
    const continutBlock = n.continut ? '<div class="field-meta">' + escapeHTML(n.continut.slice(0, 80)) + (n.continut.length > 80 ? '...' : '') + '</div>' : '';
    const scadentColor = scadentAzi && !n.completat ? 'var(--danger)' : 'var(--gray-400)';
    const scadentBlock = n.data_scadenta ? '<span style="font-size:11px;color:' + scadentColor + '"><i class="ti ti-calendar"></i> ' + fmtData(n.data_scadenta) + '</span>' : '';
    const id = String(n.id);
    const checkBtn = !n.completat ? '<button class="btn btn-ghost btn-sm" onclick="marcheazaNota(this.dataset.id)" data-id="' + id + '" style="width:auto;padding:5px 10px"><i class="ti ti-check"></i></button>' : '';
    return '<div class="field-item" style="border-left-color:' + borderColor + ';' + opacitate + bgColor + '">'
      + '<div style="flex-grow:1">'
      + '<div class="field-name" style="' + textDec + '">' + escapeHTML(n.titlu) + '</div>'
      + continutBlock
      + '<div style="display:flex;gap:8px;margin-top:4px;align-items:center">'
      + '<span class="badge badge-' + badgeColor + '">' + (prLabels[n.prioritate] || escapeHTML(n.prioritate)) + '</span>'
      + scadentBlock
      + '</div></div>'
      + '<div style="display:flex;gap:6px;align-items:center">'
      + checkBtn
      + '<button class="btn btn-ghost btn-sm" onclick="editeazaNota(this.dataset.id)" data-id="' + id + '" style="width:auto;padding:5px 10px" title="Editează"><i class="ti ti-edit"></i></button>'
      + '<button class="btn btn-danger btn-sm" onclick="stergeNota(this.dataset.id)" data-id="' + id + '" style="width:auto;padding:5px 10px" title="Șterge"><i class="ti ti-trash"></i></button>'
      + '</div></div>';
  }).join('');
}

export function renderNoteUrgente() {
  const cont = document.getElementById('note-urgente-list');
  if (!cont) return;
  const urgente = state.noteData.filter(n => n.prioritate === 'urgent' && !n.completat);
  if (!urgente.length) {
    cont.innerHTML = '<div style="color:var(--ai-green);font-size:13px;text-align:center;padding:20px"><i class="ti ti-circle-check" style="font-size:20px;display:block;margin-bottom:6px"></i>Nicio sarcina urgenta!</div>';
    return;
  }
  cont.innerHTML = urgente.map(n => {
    const id = String(n.id);
    const scadentBlock = n.data_scadenta ? '<div style="font-size:12px;color:var(--gray-600);margin-top:2px">Scadent: ' + fmtData(n.data_scadenta) + '</div>' : '';
    return '<div style="background:#fce8e8;border:1px solid #f0b0b0;border-radius:10px;padding:12px;margin-bottom:8px">'
      + '<div style="font-weight:700;font-size:13px;color:var(--danger)">' + escapeHTML(n.titlu) + '</div>'
      + scadentBlock
      + '<button class="btn btn-ghost btn-sm" onclick="marcheazaNota(this.dataset.id)" data-id="' + id + '" style="width:auto;margin-top:8px;padding:5px 12px"><i class="ti ti-check"></i> Rezolvat</button>'
      + '</div>';
  }).join('');
}

export function filtreazaNote() {
  const f = document.getElementById('nota-filter').value;
  renderListaNote(f || null);
}
