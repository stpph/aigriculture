import { sb, CULORI_PARCELE, getCuloareCultura } from '../config.js';
import { state } from '../state.js';
import { escapeHTML, showLoading, showToast, setLoading } from '../utils/dom.js';
import { fmtData, isMotorMachinery } from '../utils/format.js';
import { offlineLoad, offlineWrite, cacheTableData } from '../utils/offline.js';
import { switchTab } from './sidebar.js';
import { initMap, salveazaPoligon, reincarcaParcelePeHarta, reincarcaParcelePeHartaFull, deschideModalHarta, vizualizeazaParcela } from './parcelMap.js';
import { loadRotatie, renderRotatieAlerte, renderRotatieTabel } from './rotation.js';
import { autocompletezaSuprafataRecolta } from './harvests.js';
import { updateDashboard } from './dashboard.js';

export async function loadParcele() {
  if (!state.currentUser) return;
  const { data, error } = await offlineLoad('parcele', state.currentUser.id, () =>
    sb
      .from('parcele')
      .select('*,created_at')
      .eq('user_id', state.currentUser.id)
      .order('created_at', { ascending: false })
  );
  if (!error && data) {
    state.parceleData = data;
    renderListaParcele();
    renderCulturaBars();
    updateAllParcelaSelects();
    reincarcaParcelePeHarta();
  }
  reincarcaParcelePeHartaFull();
}

export async function adaugaParcela() {
  const n = document.getElementById('p-nume').value.trim();
  const ha = parseFloat(document.getElementById('p-ha').value) || 0;
  const c = document.getElementById('p-cultura')?.value || null;
  const l = document.getElementById('p-loc').value.trim();
  const d = document.getElementById('p-data').value;
  const note = document.getElementById('p-note').value.trim();
  const coord = document.getElementById('p-coordonate').value;
  const editId = document.getElementById('p-id-edit').value;

  if (!n || !ha) { showToast('Completați numele și suprafața.', 'error'); return; }
  setLoading('p-btn', true, '', 'Se salvează...');
  const payload = {
    user_id: state.currentUser.id,
    nume: n,
    suprafata_ha: ha,
    cultura: c,
    localitate: l || null,
    data_semanat: d || null,
    note: note || null,
    coordonate: coord || null
  };
  const res = await offlineWrite({
    table: 'parcele',
    op: editId ? 'update' : 'insert',
    payload,
    id: editId || null
  });

  setLoading('p-btn', false, 'ti-plus', 'Adaugă parcelă');
  if (res.error) { showToast('Eroare: ' + res.error.message, 'error'); return; }

  resetFormParcela();
  if (res.offline) {
    if (editId) {
      state.parceleData = state.parceleData.map(p => p.id === editId ? { ...p, ...payload, _offlinePending: true } : p);
    } else {
      state.parceleData = [{ id: res.localId, ...payload, created_at: new Date().toISOString(), _offlinePending: true }, ...state.parceleData];
    }
    await cacheTableData('parcele', state.currentUser.id, state.parceleData);
    renderListaParcele();
    renderCulturaBars();
    updateAllParcelaSelects();
    reincarcaParcelePeHarta();
    reincarcaParcelePeHartaFull();
    renderRotatieTabel();
    renderRotatieAlerte();
    updateDashboard();
    showToast('Parcelă salvată offline! Se va sincroniza automat la revenirea internetului.', 'info', 5000);
    return;
  }

  showToast(editId ? 'Parcelă actualizată!' : 'Parcelă adăugată cu succes!', 'success');
  await loadParcele();
  await loadRotatie();
  updateDashboard();
}

export function resetFormParcela() {
  document.getElementById('p-id-edit').value = '';
  document.getElementById('p-coordonate').value = '';
  document.getElementById('form-parcela-titlu').innerHTML = '<i class="ti ti-plus" style="color:var(--ai-green)"></i> Adaugă parcelă nouă';
  document.getElementById('p-btn').innerHTML = '<i class="ti ti-plus"></i> Adaugă parcelă';
  ['p-nume', 'p-ha', 'p-loc', 'p-note'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  const pCultEl = document.getElementById('p-cultura');
  if (pCultEl) pCultEl.value = '';
  if (state.drawnItems) state.drawnItems.clearLayers();
}

export function selecteazaSiIncarcaParcela(id) {
  const p = state.parceleData.find(x => x.id === id);
  if (!p) return;
  document.getElementById('p-id-edit').value = p.id;
  document.getElementById('form-parcela-titlu').innerHTML = '<i class="ti ti-edit" style="color:var(--wheat)"></i> Editare: ' + escapeHTML(p.nume);
  document.getElementById('p-btn').innerHTML = '<i class="ti ti-device-floppy"></i> Salvează Modificările';
  document.getElementById('p-nume').value = p.nume;
  document.getElementById('p-ha').value = p.suprafata_ha;
  const pCultEl2 = document.getElementById('p-cultura');
  if (pCultEl2) pCultEl2.value = p.cultura || '';
  document.getElementById('p-loc').value = p.localitate || '';
  if (p.data_semanat) document.getElementById('p-data').value = p.data_semanat;
  document.getElementById('p-note').value = p.note || '';
  document.getElementById('p-coordonate').value = p.coordonate || '';

  if (p.coordonate && state.drawnItems && state.leafletMap) {
    try {
      state.drawnItems.clearLayers();
      const ll = JSON.parse(p.coordonate);
      window.L.polygon(ll, { color: '#4a7c2f', fillColor: '#4a7c2f', fillOpacity: 0.4 }).addTo(state.drawnItems);
      state.leafletMap.fitBounds(state.drawnItems.getBounds());
    } catch (e) { }
  }

  showToast('Parcelă încărcată în formular.', 'info');
  document.getElementById('p-nume').focus();
  switchTab('parcele', document.querySelectorAll('.nav-btn')[1]);
}

export async function stergeParcela(id, nume) {
  if (!confirm('Sigur ștergeți parcela "' + nume + '"?')) return;
  showLoading(true);
  const res = await offlineWrite({ table: 'parcele', op: 'delete', id });
  showLoading(false);
  if (res.error) { showToast('Eroare: ' + res.error.message, 'error'); return; }
  if (res.offline) {
    state.parceleData = state.parceleData.filter(p => p.id !== id);
    await cacheTableData('parcele', state.currentUser.id, state.parceleData);
    renderListaParcele();
    renderCulturaBars();
    updateAllParcelaSelects();
    reincarcaParcelePeHarta();
    reincarcaParcelePeHartaFull();
    renderRotatieTabel();
    renderRotatieAlerte();
    updateDashboard();
    showToast('Parcela ștearsă offline — se va sincroniza automat.', 'info');
    return;
  }
  showToast('Parcela a fost ștearsă.', 'info');
  await loadParcele();
  await loadRotatie();
  updateDashboard();
}

export function renderListaParcele() {
  const cont = document.getElementById('lista-parcele');
  if (!cont) return;

  const total = state.parceleData.reduce((s, p) => s + (parseFloat(p.suprafata_ha) || 0), 0);
  const totalNumEl = document.getElementById('p-total-num');
  const totalHaEl = document.getElementById('p-total-ha');
  if (totalNumEl) totalNumEl.textContent = state.parceleData.length + ' parcele';
  if (totalHaEl) totalHaEl.textContent = total.toFixed(1) + ' ha';

  if (!state.parceleData.length) {
    cont.innerHTML = '<div style="color:var(--gray-400);font-size:13px;text-align:center;padding:20px">Nicio parcela adaugata.</div>';
    return;
  }

  const cols = ['var(--ai-green)', 'var(--wheat)', 'var(--ai-blue)', 'var(--bark)', '#8e44ad'];
  const maxVizibile = state.parcelExtins ? state.parceleData.length : 5;
  const parceleFiltrate = state.parceleData.slice(0, maxVizibile);

  cont.innerHTML = parceleFiltrate.map((p, i) => {
    const areCoord = p.coordonate ? '<span style="color:var(--ai-green);font-size:11px;margin-left:6px"><i class="ti ti-map-pin"></i></span>' : '';
    return '<div class="field-item" style="border-left-color:' + cols[i % cols.length] + ';cursor:pointer" onclick="arataNoteparcela(\'' + p.id + '\')">'
      + '<div style="flex-grow:1">'
      + '<div class="field-name">' + escapeHTML(p.nume) + areCoord + '</div>'
      + '<div class="field-meta">' + escapeHTML(p.cultura) + ' · ' + p.suprafata_ha + ' ha · ' + escapeHTML(p.localitate || '-') + ' · ' + fmtData(p.data_semanat) + '</div>'
      + '</div>'
      + '<div style="display:flex;gap:6px;align-items:center" onclick="event.stopPropagation()">'
      + '<span class="badge badge-green">' + escapeHTML(p.cultura) + '</span>'
      + '<button class="btn btn-ghost btn-sm" onclick="vizualizeazaParcela(\'' + p.id + '\')" style="width:auto;padding:5px 10px" title="Vezi pe harta"><i class="ti ti-map-pin"></i></button>'
      + '<button class="btn btn-secondary btn-sm" onclick="selecteazaSiIncarcaParcela(\'' + p.id + '\')" style="width:auto;padding:5px 10px" title="Editeaza"><i class="ti ti-edit"></i></button>'
      + '<button class="btn btn-danger btn-sm" onclick="stergeParcela(\'' + p.id + '\',\'' + escapeHTML(p.nume).replace(/'/g, "\\'") + '\')" style="width:auto;padding:5px 10px" title="Sterge"><i class="ti ti-trash"></i></button>'
      + '</div></div>';
  }).join('');

  if (state.parceleData.length > 5) {
    cont.innerHTML += '<div style="text-align:center;margin-top:12px">'
      + '<button class="btn btn-ghost" id="btn-toggle-parcele-extins" style="width:auto;padding:8px 20px">'
      + (state.parcelExtins
        ? '<i class="ti ti-chevron-up"></i> Restrânge'
        : '<i class="ti ti-chevron-down"></i> Vezi toate parcelele (' + state.parceleData.length + ')')
      + '</button></div>';
    document.getElementById('btn-toggle-parcele-extins')?.addEventListener('click', () => {
      state.parcelExtins = !state.parcelExtins;
      renderListaParcele();
    });
  }
}

export function arataNoteparcela(id) {
  const p = state.parceleData.find(x => x.id === id);
  if (!p) return;
  const note = p.note || 'Nicio notă adăugată pentru această parcelă.';
  const modal = document.createElement('div');
  modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.6);backdrop-filter:blur(4px);z-index:9999;display:flex;align-items:center;justify-content:center;padding:20px';
  modal.innerHTML = `
    <div style="background:var(--white);border-radius:16px;padding:28px;max-width:480px;width:100%;box-shadow:0 24px 64px rgba(0,0,0,0.3)">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px">
        <div>
          <div style="font-family:'Playfair Display',serif;font-size:18px;font-weight:600;color:var(--soil)">${escapeHTML(p.nume)}</div>
          <div style="font-size:13px;color:var(--gray-600);margin-top:2px">${escapeHTML(p.cultura)} · ${p.suprafata_ha} ha · ${escapeHTML(p.localitate || '—')}</div>
        </div>
        <button onclick="this.closest('[style*=fixed]').remove()" style="background:none;border:none;font-size:24px;cursor:pointer;color:var(--gray-400);padding:4px 8px">×</button>
      </div>
      <div style="background:var(--mist);border-radius:10px;padding:16px;font-size:14px;line-height:1.7;color:var(--soil)">
        <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px;color:var(--gray-400);margin-bottom:8px"><i class="ti ti-notes"></i> Note & Observații</div>
        ${escapeHTML(note)}
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:16px">
        <div style="background:var(--ai-green-light);border-radius:8px;padding:10px;text-align:center">
          <div style="font-size:11px;color:var(--ai-green-dark);font-weight:600;text-transform:uppercase">Semănat</div>
          <div style="font-weight:700;color:var(--ai-green-dark)">${p.data_semanat ? fmtData(p.data_semanat) : '—'}</div>
        </div>
        <div style="background:var(--ai-blue-light);border-radius:8px;padding:10px;text-align:center">
          <div style="font-size:11px;color:var(--ai-blue-dark);font-weight:600;text-transform:uppercase">Suprafață</div>
          <div style="font-weight:700;color:var(--ai-blue-dark)">${p.suprafata_ha} ha</div>
        </div>
      </div>
      <div style="display:flex;gap:8px;margin-top:14px">
        <button onclick="vizualizeazaParcela('${p.id}');this.closest('[style*=fixed]').remove()" class="btn btn-primary btn-sm" style="flex:1"><i class="ti ti-map-pin"></i> Vezi pe hartă</button>
        <button onclick="selecteazaSiIncarcaParcela('${p.id}');this.closest('[style*=fixed]').remove()" class="btn btn-ghost btn-sm" style="flex:1"><i class="ti ti-edit"></i> Editează</button>
      </div>
    </div>`;
  document.body.appendChild(modal);
  modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });
}

export function renderCulturaBars() {
  const cont = document.getElementById('cultura-bars');
  if (!cont) return;
  const anFiltru = document.getElementById('cultura-filter-an')?.value;
  const counts = {};

  if (anFiltru) {
    state.aniAgricoliData
      .filter(a => a.an_agricol && (a.an_agricol.startsWith(anFiltru + '-') || a.an_agricol.endsWith('-' + anFiltru)))
      .forEach(a => {
        if (a.cultura) counts[a.cultura] = (counts[a.cultura] || 0) + (parseFloat(a.suprafata_ha) || 0);
      });

    const dataStart = new Date(parseInt(anFiltru, 10), 9, 1);
    const dataEnd = new Date(parseInt(anFiltru, 10) + 1, 8, 30);
    state.recolteData
      .filter(r => r.data_recolta && new Date(r.data_recolta) >= dataStart && new Date(r.data_recolta) <= dataEnd)
      .forEach(r => {
        if (r.cultura) counts[r.cultura] = (counts[r.cultura] || 0) + (parseFloat(r.suprafata_ha) || 0);
      });

    state.parceleData
      .filter(p => p.data_semanat && new Date(p.data_semanat).getFullYear() === parseInt(anFiltru, 10))
      .forEach(p => {
        if (p.cultura) counts[p.cultura] = (counts[p.cultura] || 0) + (parseFloat(p.suprafata_ha) || 0);
      });
  } else {
    state.parceleData.forEach(p => {
      if (p.cultura) counts[p.cultura] = (counts[p.cultura] || 0) + (p.suprafata_ha || 0);
    });
  }

  if (!Object.keys(counts).length) {
    cont.innerHTML = '<div style="color:var(--gray-400);font-size:13px;text-align:center;padding:16px">Nicio distributie pentru acest an.</div>';
    return;
  }

  const totalHa = Object.values(counts).reduce((s, v) => s + v, 0);
  const entries = Object.entries(counts).filter(([, v]) => v > 0);
  const labels = entries.map(e => e[0]);
  const valori = entries.map(e => e[1]);
  const culori = labels.map((l, i) => getCuloareCultura(l, CULORI_PARCELE[i % CULORI_PARCELE.length]));

  cont.innerHTML = '<canvas id="cultura-pie-chart" style="max-height:260px"></canvas>';
  if (state.culturaChart) {
    state.culturaChart.destroy();
    state.culturaChart = null;
  }

  const ctx = document.getElementById('cultura-pie-chart').getContext('2d');
  state.culturaChart = new window.Chart(ctx, {
    type: 'doughnut',
    data: {
      labels,
      datasets: [{ data: valori, backgroundColor: culori, borderColor: 'rgba(255,255,255,0.5)', borderWidth: 1, hoverOffset: 20 }]
    },
    options: {
      responsive: true,
      plugins: {
        legend: { position: 'bottom', labels: { font: { family: 'Plus Jakarta Sans', size: 12 }, padding: 14, usePointStyle: true } },
        tooltip: {
          callbacks: {
            label(ctxItem) {
              const pct = Math.round(ctxItem.parsed / totalHa * 100);
              return ' ' + ctxItem.label + ': ' + ctxItem.parsed.toFixed(1) + ' ha (' + pct + '%)';
            }
          }
        }
      },
      cutout: '60%'
    }
  });
}

export function updateAllParcelaSelects() {
  const selIds = ['luc-parcela', 'luc-filter-parcela', 'c-parcela', 'calc-parcela', 'cal-filter-parcela', 'filter-parcela-chelt'];
  selIds.forEach(selId => {
    const sel = document.getElementById(selId);
    if (!sel) return;
    const val = sel.value;
    sel.innerHTML = '<option value="">Toate parcelele</option>';
    state.parceleData.forEach(p => {
      const o = document.createElement('option');
      o.value = p.id || p.nume;
      o.textContent = p.nume;
      sel.appendChild(o);
    });
    if (val) sel.value = val;
  });

  const rotSel = document.getElementById('rot-parcela');
  if (rotSel) {
    const val = rotSel.value;
    rotSel.innerHTML = '<option value="">Selectează...</option>';
    state.parceleData.forEach(p => {
      const o = document.createElement('option');
      o.value = p.id;
      o.textContent = p.nume;
      rotSel.appendChild(o);
    });
    if (val) rotSel.value = val;
  }

  const recSel = document.getElementById('rec-parcela');
  if (recSel) {
    recSel.innerHTML = '<option value="">Selectează parcela</option>';
    state.parceleData.forEach(p => {
      const o = document.createElement('option');
      o.value = p.id;
      o.textContent = p.nume;
      recSel.appendChild(o);
    });
    recSel.onchange = autocompletezaSuprafataRecolta;
  }

  const fitoSel = document.getElementById('fito-parcela');
  if (fitoSel) {
    fitoSel.innerHTML = '<option value="">Selectează...</option>';
    state.parceleData.forEach(p => {
      const o = document.createElement('option');
      o.value = p.id;
      o.textContent = p.nume;
      fitoSel.appendChild(o);
    });
    fitoSel.onchange = function () {
      const parcela = state.parceleData.find(x => x.id === this.value);
      if (!parcela) return;
      document.getElementById('fito-suprafata').value = parcela.suprafata_ha;
      document.getElementById('fito-cultura').value = parcela.cultura;
    };
  }

  const calSel = document.getElementById('cal-parcela');
  if (calSel) {
    calSel.innerHTML = '<option value="">Selectează...</option>';
    state.parceleData.forEach(p => {
      const o = document.createElement('option');
      o.value = p.id;
      o.textContent = p.nume;
      calSel.appendChild(o);
    });
  }

  const utilajeTractoare = state.utilajeData.filter(u => isMotorMachinery(u.tip) && u.status === 'functional');
  const utilajeImplemente = state.utilajeData.filter(u => !isMotorMachinery(u.tip) && u.status === 'functional');

  const lucUtilajSel = document.getElementById('luc-utilaj');
  if (lucUtilajSel) {
    const valCurenta = lucUtilajSel.value;
    lucUtilajSel.innerHTML = '<option value="">Selectează utilaj...</option>';
    if (utilajeTractoare.length) {
      utilajeTractoare.forEach(u => {
        const o = document.createElement('option');
        o.value = u.nume;
        o.textContent = u.nume + (u.marca ? ' · ' + u.marca : '') + (u.model ? ' ' + u.model : '');
        lucUtilajSel.appendChild(o);
      });
    } else {
      const o = document.createElement('option');
      o.value = '';
      o.textContent = '— Niciun utilaj înregistrat —';
      o.disabled = true;
      lucUtilajSel.appendChild(o);
    }
    if (valCurenta) lucUtilajSel.value = valCurenta;
  }

  const lucImplementSel = document.getElementById('luc-implement');
  if (lucImplementSel) {
    const valCurenta = lucImplementSel.value;
    lucImplementSel.innerHTML = '<option value="">Selectează implement...</option>';
    if (utilajeImplemente.length) {
      utilajeImplemente.forEach(u => {
        const o = document.createElement('option');
        o.value = u.nume;
        o.textContent = u.nume + ' · ' + u.tip;
        lucImplementSel.appendChild(o);
      });
    } else {
      const o = document.createElement('option');
      o.value = '';
      o.textContent = '— Niciun implement înregistrat —';
      o.disabled = true;
      lucImplementSel.appendChild(o);
    }
    if (valCurenta) lucImplementSel.value = valCurenta;
  }
}

function parseazaKmlLaFeatures(kmlText) {
  const doc = new DOMParser().parseFromString(kmlText, 'text/xml');
  if (doc.querySelector('parsererror')) throw new Error('KML invalid');
  const placemarks = [...doc.querySelectorAll('Placemark')];
  const features = [];
  const extrageInel = (coordText) => coordText.trim().split(/\s+/).map(p => {
    const [lng, lat] = p.split(',').map(Number);
    return (isFinite(lng) && isFinite(lat)) ? [lng, lat] : null;
  }).filter(Boolean);

  (placemarks.length ? placemarks : [doc]).forEach((pm, idx) => {
    const nameEl = pm.querySelector('name');
    const nume = nameEl ? nameEl.textContent.trim() : null;
    pm.querySelectorAll('Polygon').forEach(poly => {
      const coordNode = poly.querySelector('outerBoundaryIs coordinates') || poly.querySelector('coordinates');
      if (!coordNode) return;
      const ring = extrageInel(coordNode.textContent || '');
      if (ring.length >= 3) {
        features.push({
          type: 'Feature',
          geometry: { type: 'Polygon', coordinates: [ring] },
          properties: { name: nume || ('Parcela KML ' + (idx + 1)) }
        });
      }
    });
  });
  return features;
}

export function importaFisierApia(event) {
  const file = event.target.files[0];
  if (!file) return;
  const isKml = file.name.toLowerCase().endsWith('.kml');
  const reader = new FileReader();
  reader.onload = async function (e) {
    try {
      let features = [];
      if (isKml) {
        features = parseazaKmlLaFeatures(e.target.result);
      } else {
        const geojson = JSON.parse(e.target.result);
        if (geojson.type === 'FeatureCollection') features = geojson.features;
        else if (geojson.type === 'Feature') features = [geojson];
        else if (geojson.type === 'Polygon') features = [{ type: 'Feature', geometry: geojson, properties: {} }];
      }
      if (!features.length) { showToast('Nicio parcelă găsită în fișier.', 'error'); return; }

      if (features.length === 1) {
        const coords = features[0].geometry.coordinates[0];
        const latlngs = coords.map(c => window.L.latLng(c[1], c[0]));
        if (!state.leafletMap) initMap();
        state.drawnItems.clearLayers();
        const poly = window.L.polygon(latlngs, { color: '#4a7c2f' }).addTo(state.drawnItems);
        state.leafletMap.fitBounds(poly.getBounds());
        salveazaPoligon(latlngs);
        showToast('Parcela importata! Suprafata: ' + document.getElementById('p-ha').value + ' ha', 'success');
        return;
      }

      if (!confirm('Fișierul conține ' + features.length + ' parcele. Se vor importa automat cu nume generic. Continui?')) return;
      showLoading(true);
      let importate = 0;
      for (let i = 0; i < features.length; i++) {
        const f = features[i];
        try {
          const coords = f.geometry.coordinates[0];
          const latlngs = coords.map(c => window.L.latLng(c[1], c[0]));
          const suprafataMp = window.L.GeometryUtil.geodesicArea(latlngs);
          const suprafataHa = (suprafataMp / 10000).toFixed(2);
          const numeProp = f.properties?.name || f.properties?.Name || f.properties?.NUME || null;
          const nume = numeProp || ('Parcela import ' + (i + 1));
          const coordonate = JSON.stringify(latlngs.map(p => ({ lat: p.lat, lng: p.lng })));
          const payloadImp = {
            user_id: state.currentUser.id,
            nume,
            suprafata_ha: parseFloat(suprafataHa),
            cultura: 'Altele',
            localitate: null,
            data_semanat: null,
            note: 'Importat din fisier ' + (isKml ? 'KML' : 'GeoJSON') + '. Editati detaliile.',
            coordonate
          };
          const resImp = await offlineWrite({ table: 'parcele', op: 'insert', payload: payloadImp });
          if (!resImp.error) {
            importate++;
            if (resImp.offline) {
              state.parceleData = [{ id: resImp.localId, ...payloadImp, created_at: new Date().toISOString(), _offlinePending: true }, ...state.parceleData];
            }
          }
        } catch (err) {
          console.warn('Eroare la parcela ' + i, err);
        }
      }
      showLoading(false);
      if (navigator.onLine) {
        await loadParcele();
      } else {
        await cacheTableData('parcele', state.currentUser.id, state.parceleData);
        renderListaParcele();
        renderCulturaBars();
        updateAllParcelaSelects();
        reincarcaParcelePeHarta();
        reincarcaParcelePeHartaFull();
      }
      updateDashboard();
      showToast(importate + ' parcele importate din ' + features.length + '! Editati detaliile fiecareia.', 'success', 6000);
      deschideModalHarta();
    } catch (err) {
      showLoading(false);
      showToast(isKml ? 'Format KML invalid.' : 'Format GeoJSON invalid.', 'error');
    }
  };
  reader.readAsText(file);
  event.target.value = '';
}
