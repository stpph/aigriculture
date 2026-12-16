import { sb, getCuloareCultura } from '../config.js';
import { state } from '../state.js';
import { escapeHTML, showLoading, showToast } from '../utils/dom.js';
import { normalizeText, anAgricolDinData, sezonCurent } from '../utils/format.js';
import { offlineLoad, offlineWrite, cacheTableData } from '../utils/offline.js';

export async function loadRotatie() {
  if (!state.currentUser) return;
  const { data, error } = await offlineLoad('rotatie_culturi', state.currentUser.id, () =>
    sb
      .from('rotatie_culturi')
      .select('*')
      .eq('user_id', state.currentUser.id)
      .order('sezon', { ascending: false })
  );
  if (!error && data) {
    state.rotatieData = data;
    renderRotatieTabel();
    renderRotatieAlerte();
  }
}

export async function salveazaRotatie() {
  const parcelaOpt = document.getElementById('rot-parcela');
  const parcelaId = parcelaOpt.value;
  const parcelaNume = parcelaOpt.options[parcelaOpt.selectedIndex]?.text || '';
  const sezon = document.getElementById('rot-sezon').value.trim();
  const cultura = document.getElementById('rot-cultura').value;
  if (!parcelaId || !sezon) {
    showToast('Selectați parcela și introduceți sezonul.', 'error');
    return;
  }
  const payload = {
    user_id: state.currentUser.id,
    parcela_id: parcelaId,
    parcela_nume: parcelaNume,
    sezon,
    cultura
  };
  const res = await offlineWrite({ table: 'rotatie_culturi', op: 'insert', payload });
  if (res.error) { showToast('Eroare: ' + res.error.message, 'error'); return; }
  document.getElementById('rot-sezon').value = '';
  if (res.offline) {
    state.rotatieData = [{ id: res.localId, ...payload, _offlinePending: true }, ...state.rotatieData];
    await cacheTableData('rotatie_culturi', state.currentUser.id, state.rotatieData);
    renderRotatieTabel();
    renderRotatieAlerte();
    showToast('Rotație salvată offline — se va sincroniza automat.', 'info');
    return;
  }
  showToast('Rotație salvată!', 'success');
  await loadRotatie();
}

export async function stergeRotatie(id) {
  showLoading(true);
  const res = await offlineWrite({ table: 'rotatie_culturi', op: 'delete', id });
  showLoading(false);
  if (res.error) { showToast('Eroare: ' + res.error.message, 'error'); return; }
  if (res.offline) {
    state.rotatieData = state.rotatieData.filter(r => String(r.id) !== String(id));
    await cacheTableData('rotatie_culturi', state.currentUser.id, state.rotatieData);
    renderRotatieTabel();
    renderRotatieAlerte();
    showToast('Înregistrare ștearsă offline — se va sincroniza automat.', 'info');
    return;
  }
  showToast('Înregistrare ștearsă din rotație.', 'info');
  await loadRotatie();
}

function getCombinedRotationByParcel() {
  const parcelaMap = new Map();

  const ensureParcel = (parcelaId, parcelaNume) => {
    const matched = parcelaId
      ? state.parceleData.find(p => p.id === parcelaId)
      : state.parceleData.find(p => p.nume === parcelaNume);
    const key = matched ? String(matched.id) : (parcelaNume || String(parcelaId || 'Necunoscut'));
    const nume = matched ? matched.nume : (parcelaNume || 'Parcelă');
    if (!parcelaMap.has(key)) {
      parcelaMap.set(key, { key, nume, seasons: new Map() });
    }
    return parcelaMap.get(key);
  };

  const addRecord = (parcelaId, parcelaNume, sezon, cultura, source, manualId = null) => {
    if (!sezon || !cultura) return;
    const entry = ensureParcel(parcelaId, parcelaNume);
    const sezonNorm = String(sezon).trim();
    // Prioritate: manual (rotatie_culturi) > ani_agricoli > recolte > parcela curenta
    if (!entry.seasons.has(sezonNorm) || source === 'manual') {
      entry.seasons.set(sezonNorm, { sezon: sezonNorm, cultura, source, manualId });
    }
  };

  // 1. Din rotatie_culturi (manual)
  state.rotatieData.forEach(r => {
    addRecord(r.parcela_id, r.parcela_nume, r.sezon, r.cultura, 'manual', r.id);
  });

  // 2. Din ani_agricoli
  state.aniAgricoliData.forEach(a => {
    addRecord(a.parcela_id, a.parcela_nume, a.an_agricol, a.cultura, 'ani_agricoli');
  });

  // 3. Din recolte
  state.recolteData.forEach(r => {
    const sez = anAgricolDinData(r.data_recolta) || r.sezon;
    addRecord(r.parcela_id, r.parcela_nume, sez, r.cultura, 'recolte');
  });

  // 4. Din parcela curenta (daca are cultura)
  state.parceleData.forEach(p => {
    if (!p.cultura) return;
    const sez = anAgricolDinData(p.data_semanat) || sezonCurent();
    addRecord(p.id, p.nume, sez, p.cultura, 'parcela');
  });

  return [...parcelaMap.values()].map(entry => ({
    ...entry,
    records: [...entry.seasons.values()].sort((a, b) => a.sezon.localeCompare(b.sezon))
  }));
}

export function renderRotatieTabel() {
  const cont = document.getElementById('rot-tabel');
  if (!cont) return;

  const parcels = getCombinedRotationByParcel().filter(p => p.records.length > 0);
  if (!parcels.length) {
    cont.innerHTML = '<div style="color:var(--gray-400);font-size:13px;text-align:center;padding:12px">Nicio înregistrare de rotație.</div>';
    return;
  }

  cont.innerHTML = parcels.map(parcel => {
    const chipsHTML = parcel.records.map(r => {
      const bg = getCuloareCultura(r.cultura, '#666');
      const delBtn = r.source === 'manual' && r.manualId
        ? `<button type="button" onclick="stergeRotatie('${r.manualId}')" title="Șterge" style="background:rgba(255,255,255,0.22);border:none;color:#fff;width:18px;height:18px;border-radius:50%;cursor:pointer;font-size:12px;line-height:1;display:inline-flex;align-items:center;justify-content:center;margin-left:4px">×</button>`
        : '';
      return '<div style="display:inline-flex;align-items:center;background:' + bg + ';color:#fff;padding:6px 12px;border-radius:8px;font-size:12px;font-weight:600">'
        + escapeHTML(r.sezon) + ': ' + escapeHTML(r.cultura)
        + delBtn
        + '</div>';
    }).join('');
    return '<div style="margin-bottom:14px">'
      + '<div style="font-weight:700;font-size:13px;color:var(--soil);margin-bottom:8px"><i class="ti ti-map-2" style="color:var(--ai-green)"></i> ' + escapeHTML(parcel.nume) + '</div>'
      + '<div style="display:flex;gap:6px;flex-wrap:wrap">' + chipsHTML + '</div>'
      + '</div>';
  }).join('');
}

export function renderRotatieAlerte() {
  const cont = document.getElementById('cal-rotatii-alerte');
  if (!cont) return;

  const parcels = getCombinedRotationByParcel().filter(p => p.records.length > 0);
  if (!parcels.length) {
    cont.innerHTML = '<div style="color:var(--gray-400);font-size:13px;text-align:center;padding:12px">Adaugă parcele sau istoric de culturi pentru recomandări de rotație.</div>';
    return;
  }

  const alerte = [];
  const recomandari = [];
  const recomandariCulturi = {
    'grau': ['Floarea-soarelui', 'Rapiță', 'Soia'],
    'porumb': ['Grâu', 'Rapiță', 'Soia'],
    'floarea-soarelui': ['Grâu', 'Porumb', 'Orz'],
    'rapita': ['Grâu', 'Porumb', 'Orz'],
    'soia': ['Grâu', 'Porumb', 'Floarea-soarelui'],
    'orz': ['Floarea-soarelui', 'Rapiță', 'Soia']
  };

  parcels.forEach(parcel => {
    const desc = [...parcel.records].sort((a, b) => b.sezon.localeCompare(a.sezon));
    if (!desc.length) return;

    const consecutive = [];
    let i = 0;
    while (i < desc.length && normalizeText(desc[i].cultura) === normalizeText(desc[0].cultura)) {
      consecutive.push(desc[i]);
      i++;
    }

    if (consecutive.length >= 2) {
      alerte.push({
        parcela: parcel.nume,
        cultura: desc[0].cultura,
        ani: consecutive.length
      });
      return;
    }

    const ultimaCultura = desc[0].cultura;
    const rec = recomandariCulturi[normalizeText(ultimaCultura)];
    if (rec) {
      recomandari.push({
        parcela: parcel.nume,
        ultimaCultura,
        recomandate: rec
      });
    }
  });

  if (!alerte.length && !recomandari.length) {
    cont.innerHTML = '<div style="color:var(--ai-green);font-size:13px;text-align:center;padding:16px"><i class="ti ti-circle-check" style="font-size:20px;display:block;margin-bottom:6px"></i>Rotatia culturilor este optima!</div>';
    return;
  }

  cont.innerHTML =
    alerte.map(a =>
      '<div class="alert-box" style="border-color:#f0b0b0;background:#fce8e8;margin-bottom:8px">'
      + '<i class="ti ti-alert-triangle" style="color:var(--danger);font-size:18px"></i>'
      + '<div><b style="color:var(--danger)">Atenție: Monocultură ' + a.ani + ' ani — ' + escapeHTML(a.parcela) + '</b>'
      + '<div style="font-size:12px;color:var(--gray-600);margin-top:2px">' + escapeHTML(a.cultura) + ' cultivat ' + a.ani + ' sezoane consecutiv. Schimbați cultura pentru sezonul următor!</div>'
      + '</div></div>'
    ).join('')
    + recomandari.map(r =>
      '<div class="alert-box" style="margin-bottom:8px">'
      + '<i class="ti ti-bulb" style="color:var(--wheat);font-size:18px"></i>'
      + '<div><b>Recomandare rotație — ' + escapeHTML(r.parcela) + '</b>'
      + '<div style="font-size:12px;color:var(--gray-600);margin-top:2px">După ' + escapeHTML(r.ultimaCultura) + ', recomandăm: <b>' + r.recomandate.join(', ') + '</b></div>'
      + '</div></div>'
    ).join('');
}
