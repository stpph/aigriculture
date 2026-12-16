import {
  getAuthHeaders,
  HARTA_INDICI_DEMO,
  HARTA_CONTUR_INDICI,
  CULORI_PARCELE,
  getCuloareCultura,
  INDICI
} from '../config.js';
import { state } from '../state.js';
import { escapeHTML, showToast } from '../utils/dom.js';
import { fmtData, sezonCurent, anAgricolDinData, isoLocal, hashString, culoareRampa } from '../utils/format.js';
import { getSatCache, setSatCache } from '../utils/offline.js';

const satMemoryCache = new Map();
const datesMemoryCache = new Map();

export function initMap() {
  if (state.leafletMap) return;
  const L = window.L;

  const map = L.map('map', {
    zoomControl: true,
    attributionControl: false,
    tap: true,
    tapTolerance: 15
  }).setView([45.9432, 24.9668], 7);
  state.leafletMap = map;

  L.tileLayer('https://mt1.google.com/vt/lyrs=s,h&x={x}&y={y}&z={z}&hl=ro&gl=RO', {
    maxZoom: 21
  }).addTo(map);

  const drawnItems = new L.FeatureGroup();
  state.drawnItems = drawnItems;
  map.addLayer(drawnItems);

  const drawControl = new L.Control.Draw({
    position: 'topleft',
    draw: {
      polygon: {
        allowIntersection: false,
        showArea: true,
        shapeOptions: { color: '#4a7c2f', fillColor: '#4a7c2f', fillOpacity: 0.35, weight: 2 },
        repeatMode: false,
        touchIcon: new L.DivIcon({
          iconSize: new L.Point(20, 20),
          className: 'leaflet-div-icon leaflet-editing-icon'
        })
      },
      polyline: false,
      circle: false,
      rectangle: false,
      marker: false,
      circlemarker: false
    },
    edit: {
      featureGroup: drawnItems,
      edit: { selectedPathOptions: { maintainColor: true, opacity: 0.8, fillOpacity: 0.25 } },
      remove: true
    }
  });
  map.addControl(drawControl);

  const SearchControl = L.Control.extend({
    options: { position: 'topleft' },
    onAdd() {
      const div = L.DomUtil.create('div', 'leaflet-bar leaflet-control');
      div.innerHTML = '<a href="#" title="Cauta localitate" style="font-size:16px;display:flex;align-items:center;justify-content:center;width:30px;height:30px;background:#fff;text-decoration:none;color:#333" id="map-search-toggle"><i class="ti ti-search"></i></a>'
        + '<div id="map-search-popup" style="display:none;position:absolute;left:36px;top:0;background:#fff;border-radius:8px;box-shadow:0 4px 16px rgba(0,0,0,0.2);padding:8px;gap:6px;min-width:260px;z-index:1000">'
        + '<input type="text" id="map-search-input" placeholder="Cauta localitate..." style="flex:1;padding:7px 10px;border:1.5px solid #e5e7eb;border-radius:6px;font-size:13px;outline:none;width:200px">'
        + '<button onclick="cautaLocatieHarta()" style="background:#16a34a;color:#fff;border:none;padding:7px 12px;border-radius:6px;cursor:pointer;font-size:13px"><i class="ti ti-search"></i></button>'
        + '</div>';
      L.DomEvent.disableClickPropagation(div);
      L.DomEvent.on(div.querySelector('#map-search-toggle'), 'click', e => {
        L.DomEvent.preventDefault(e);
        const popup = div.querySelector('#map-search-popup');
        popup.style.display = popup.style.display === 'none' ? 'flex' : 'none';
      });
      return div;
    }
  });
  map.addControl(new SearchControl());

  map.on(L.Draw.Event.CREATED, e => {
    drawnItems.clearLayers();
    const layer = e.layer;
    drawnItems.addLayer(layer);
    salveazaPoligon(layer.getLatLngs()[0]);
    showToast('Parcela conturata! Suprafata calculata automat.', 'success');
  });

  map.on(L.Draw.Event.EDITED, e => {
    e.layers.eachLayer(layer => {
      if (layer.getLatLngs && typeof layer.getLatLngs === 'function') {
        const latlngs = layer.getLatLngs();
        if (latlngs && latlngs.length) {
          salveazaPoligon(Array.isArray(latlngs[0]) ? latlngs[0] : latlngs);
        }
      }
    });
    showToast('Contur actualizat!', 'info');
  });

  map.on(L.Draw.Event.DELETED, () => {
    document.getElementById('p-ha').value = '';
    document.getElementById('p-coordonate').value = '';
    showToast('Contur sters.', 'info');
  });

  map.on('draw:drawvertex', e => {
    const layers = e.layers;
    if (layers) {
      layers.eachLayer(layer => {
        if (!layer.getLatLngs || typeof layer.getLatLngs !== 'function') return;
        const latlngs = layer.getLatLngs();
        const flatLatlngs = Array.isArray(latlngs[0]) ? latlngs[0] : latlngs;
        if (flatLatlngs && flatLatlngs.length > 2) {
          const area = L.GeometryUtil.geodesicArea(flatLatlngs);
          const ha = (area / 10000).toFixed(2);
          const haEl = document.getElementById('p-ha');
          if (haEl) haEl.value = ha;
        }
      });
    }
  });

  if (state.parceleData.length > 0) {
    const parcelaLoc = state.parceleData.find(p => p.localitate);
    if (parcelaLoc) {
      cautaLocatieSilent(parcelaLoc.localitate);
    } else {
      const coordParcela = state.parceleData.find(p => p.coordonate);
      if (coordParcela) {
        try {
          const coords = JSON.parse(coordParcela.coordonate);
          if (coords.length > 0) {
            map.setView([coords[0].lat || coords[0][0], coords[0].lng || coords[0][1]], 14);
          }
        } catch (e) { }
      }
    }
  }

  reincarcaParcelePeHarta();
  showToast('Apasa iconita polygon din stanga pentru a contura parcela.', 'info', 5000);
}

function latlngsParcela(p) {
  return JSON.parse(p.coordonate).map(c => [c.lat || c[0], c.lng || c[1]]);
}

function sezonActiv() {
  return (document.getElementById('harta-filter-an') || {}).value || sezonCurent();
}

export function populeazaSezoaneHarta() {
  const sel = document.getElementById('harta-filter-an');
  if (!sel || sel.options.length > 1) return;
  sel.innerHTML = '<option value="">Cultura curentă</option>';
  const start = parseInt(sezonCurent(), 10);
  for (let a = start; a >= start - 5; a--) sel.add(new Option(a + '-' + (a + 1), a + '-' + (a + 1)));
}

function sceneDemo(p, indice, data) {
  const I = INDICI[indice];
  const ll = latlngsParcela(p);
  if (ll.length < 3) return null;
  const lats = ll.map(c => c[0]);
  const lngs = ll.map(c => c[1]);
  const s = Math.min(...lats), n = Math.max(...lats), w = Math.min(...lngs), e = Math.max(...lngs);
  const W = 192, H = 192, seed = hashString(p.id) % 100;
  const d = new Date(data + 'T12:00');
  const doy = Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 864e5);
  const baza = 0.1 + 0.7 * Math.exp(-Math.pow((doy - 150) / 55, 2));
  const tmp = document.createElement('canvas');
  tmp.width = W;
  tmp.height = H;
  const tc = tmp.getContext('2d');
  const img = tc.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const u = x / W, v = y / H;
      const nz = 0.5 * Math.sin(u * 6 + seed) * Math.cos(v * 5 + seed * 0.7)
        + 0.3 * Math.sin((u + v) * 11 + seed * 1.3)
        + 0.2 * Math.sin(u * 19 - v * 13 + seed);
      const c = culoareRampa(I.rampa, baza + 0.14 * nz);
      const k = (y * W + x) * 4;
      img.data[k] = c[0];
      img.data[k + 1] = c[1];
      img.data[k + 2] = c[2];
      img.data[k + 3] = 255;
    }
  }
  tc.putImageData(img, 0, 0);
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d');
  ctx.beginPath();
  ll.forEach(([la, lo], i) => {
    const x = (lo - w) / ((e - w) || 1) * W;
    const y = (n - la) / ((n - s) || 1) * H;
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  });
  ctx.closePath();
  ctx.clip();
  ctx.drawImage(tmp, 0, 0);
  return { url: cv.toDataURL('image/png'), bounds: window.L.latLngBounds([[s, w], [n, e]]) };
}

function dateDemo(sezon) {
  const [a, b] = sezon.split('-').map(Number);
  const azi = new Date();
  const out = [];
  for (let d = new Date(a, 9, 1); d <= new Date(b, 8, 30) && d <= azi; d.setDate(d.getDate() + 5)) {
    out.push(isoLocal(d));
  }
  return out.reverse();
}

function getCombinedParcelsBbox() {
  const lats = [];
  const lngs = [];
  state.parceleData.forEach(p => {
    if (!p.coordonate) return;
    try {
      latlngsParcela(p).forEach(([lat, lng]) => {
        if (Number.isFinite(lat) && Number.isFinite(lng)) {
          lats.push(lat);
          lngs.push(lng);
        }
      });
    } catch { }
  });
  if (!lats.length) return null;
  return `${Math.min(...lngs)},${Math.min(...lats)},${Math.max(...lngs)},${Math.max(...lats)}`;
}

async function listaDateIndici(sezon) {
  if (HARTA_INDICI_DEMO || !navigator.onLine) {
    return dateDemo(sezon).map(d => ({ data: d, cloudCover: null, demo: HARTA_INDICI_DEMO }));
  }
  const bboxStr = getCombinedParcelsBbox();
  if (!bboxStr) {
    return dateDemo(sezon).map(d => ({ data: d, cloudCover: null, demo: false }));
  }

  const [a, b] = sezon.split('-').map(Number);
  const azi = isoLocal(new Date());
  const fromStr = `${a}-10-01`;
  const rawTo = `${b}-09-30`;
  const toStr = rawTo < azi ? rawTo : azi;
  if (fromStr > toStr) return [];

  const cacheKey = `${sezon}:${bboxStr}`;
  const cached = datesMemoryCache.get(cacheKey);
  if (cached && Date.now() - cached.savedAt < 15 * 60 * 1000) {
    return cached.dates;
  }

  try {
    const headers = await getAuthHeaders();
    const res = await fetch(`/api/copernicus?mode=dates&bbox=${encodeURIComponent(bboxStr)}&from=${fromStr}&to=${toStr}&maxCloud=40`, { headers });
    if (res.ok) {
      const list = await res.json();
      if (Array.isArray(list)) {
        datesMemoryCache.set(cacheKey, { dates: list, savedAt: Date.now() });
        return list;
      }
    }
  } catch (e) {
    console.warn('Nu s-au putut prelua datele Sentinel-2 fără nori:', e);
  }

  return dateDemo(sezon).map(d => ({ data: d, cloudCover: null, fallback: true }));
}

async function incarcaScene(p, indice, data) {
  if (HARTA_INDICI_DEMO) return sceneDemo(p, indice, data);
  const ll = latlngsParcela(p);
  if (ll.length < 3) return null;

  const indiceCode = String(indice).toLowerCase();
  const coordHash = hashString(p.coordonate || '');
  const cacheKey = `scene:${p.id}:${indiceCode}:${data}:${coordHash}`;

  if (satMemoryCache.has(cacheKey)) {
    const mem = satMemoryCache.get(cacheKey);
    return { url: mem.url, bounds: window.L.latLngBounds(mem.bounds), fromCache: true };
  }

  const idbHit = await getSatCache(cacheKey);
  if (idbHit && idbHit.url && idbHit.bounds) {
    satMemoryCache.set(cacheKey, { url: idbHit.url, bounds: idbHit.bounds });
    return { url: idbHit.url, bounds: window.L.latLngBounds(idbHit.bounds), fromCache: true };
  }

  if (!navigator.onLine) return null;

  const lats = ll.map(c => c[0]);
  const lngs = ll.map(c => c[1]);
  const s = Math.min(...lats), n = Math.max(...lats), w = Math.min(...lngs), e = Math.max(...lngs);
  const bboxStr = `${w},${s},${e},${n}`;

  const geojsonPolygon = {
    type: 'Polygon',
    coordinates: [[...ll.map(c => [c[1], c[0]]), [ll[0][1], ll[0][0]]]]
  };

  const headers = await getAuthHeaders();
  const r = await fetch(`/api/copernicus?bbox=${encodeURIComponent(bboxStr)}&indice=${indiceCode}&data=${data}&geometry=${encodeURIComponent(JSON.stringify(geojsonPolygon))}`, { headers });
  if (!r.ok) return null;
  const j = await r.json();
  if (j && j.url && j.bounds) {
    satMemoryCache.set(cacheKey, { url: j.url, bounds: j.bounds });
    setSatCache(cacheKey, { url: j.url, bounds: j.bounds });
    return { url: j.url, bounds: window.L.latLngBounds(j.bounds), fromCache: false };
  }
  return null;
}

export function initMapFull() {
  const L = window.L;
  if (state.leafletMapFull) { state.leafletMapFull.invalidateSize(); return; }
  populeazaSezoaneHarta();
  const mapFull = L.map('map-full', { zoomControl: true, attributionControl: false, tap: true, tapTolerance: 15 }).setView([45.9432, 24.9668], 7);
  state.leafletMapFull = mapFull;
  state.hartaAttr = L.control.attribution({ prefix: false }).addTo(mapFull);
  const baze = {
    'Satelit': L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      maxNativeZoom: 18, maxZoom: 20, attribution: 'Imagini © Esri, Maxar, Earthstar Geographics'
    }),
    'Hartă stradală': L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxNativeZoom: 19, maxZoom: 20, attribution: '© OpenStreetMap'
    })
  };
  baze['Satelit'].addTo(mapFull);
  L.control.layers(baze, null, { position: 'topright' }).addTo(mapFull);
  mapFull.createPane('indici').style.zIndex = 350;
  reincarcaParcelePeHartaFull();
}

export function reincarcaParcelePeHartaFull(anFiltru) {
  const mapFull = state.leafletMapFull;
  if (!mapFull) return;
  const L = window.L;
  state.hartaAn = anFiltru || null;
  (mapFull._customLayers || []).forEach(l => mapFull.removeLayer(l));
  mapFull._customLayers = [];
  state.hartaCulturiLegenda = {};
  const modIndici = state.hartaStrat !== 'culturi';
  const bounds = [];

  state.parceleData.forEach((p, index) => {
    if (!p.coordonate) return;
    try {
      const coords = JSON.parse(p.coordonate);
      if (!coords.length) return;
      const latlngs = coords.map(c => [c.lat || c[0], c.lng || c[1]]);
      let cultura = p.cultura;
      if (anFiltru) {
        const parti = anFiltru.split('-');
        const anStart = new Date(parseInt(parti[0], 10), 9, 1);
        const anEnd = new Date(parseInt(parti[1], 10), 8, 30);
        const anInfo = state.aniAgricoliData.find(a => a.parcela_id === p.id && a.an_agricol === anFiltru);
        const recolta = state.recolteData.find(r => r.parcela_id === p.id && new Date(r.data_recolta) >= anStart && new Date(r.data_recolta) <= anEnd);
        if (anInfo) cultura = anInfo.cultura;
        else if (recolta) cultura = recolta.cultura;
        else if (p.data_semanat && new Date(p.data_semanat) >= anStart && new Date(p.data_semanat) <= anEnd) cultura = p.cultura;
        else cultura = null;
      }
      const culoare = cultura ? getCuloareCultura(cultura, CULORI_PARCELE[index % CULORI_PARCELE.length]) : '#94a3b8';
      if (cultura) state.hartaCulturiLegenda[cultura] = culoare;

      const poly = L.polygon(latlngs, {
        stroke: !modIndici || HARTA_CONTUR_INDICI,
        color: modIndici ? '#ffffff' : culoare,
        weight: modIndici ? 1.5 : 2.5,
        fillColor: culoare,
        fillOpacity: modIndici ? 0 : 0.35
      }).addTo(mapFull);
      poly.on('click', () => arataDetaliiParcelaHarta(p.id));
      poly.bindTooltip('<b>' + escapeHTML(p.nume) + '</b><br>' + escapeHTML(cultura || 'Necultivat') + ' · ' + p.suprafata_ha + ' ha', { sticky: true, className: 'parcela-tooltip' });
      mapFull._customLayers.push(poly);
      bounds.push(...latlngs);
    } catch (e) {
      console.error('Eroare parcela', p.nume, e);
    }
  });

  if (bounds.length && !mapFull._fitFacut) {
    mapFull.fitBounds(bounds, { padding: [30, 30] });
    mapFull._fitFacut = true;
  }

  deseneazaLegenda();
}

export function inchideModalGrafic() {
  const modal = document.getElementById('modal-grafic');
  if (modal) modal.style.display = 'none';
}

async function populeazaDateHarta() {
  const sel = document.getElementById('harta-data');
  if (!sel) return;
  sel.innerHTML = '<option value="">Se caută date fără nori...</option>';
  const date = await listaDateIndici(sezonActiv());
  sel.innerHTML = date.length
    ? date.map(item => {
      const d = typeof item === 'string' ? item : item.data;
      const cc = typeof item === 'object' && typeof item.cloudCover === 'number'
        ? ` (${Math.round(item.cloudCover)}% nori)`
        : '';
      const label = new Date(d + 'T12:00').toLocaleDateString('ro-RO', { day: 'numeric', month: 'short', year: 'numeric' }) + cc;
      return '<option value="' + d + '">' + label + '</option>';
    }).join('')
    : '<option value="">Nicio imagine fără nori disponibilă</option>';
}

export async function filtreazaHartaAn() {
  const an = document.getElementById('harta-filter-an')?.value;
  reincarcaParcelePeHartaFull(an || null);
  if (state.hartaStrat !== 'culturi') {
    await populeazaDateHarta();
    await afiseazaStratIndice();
  }
}

export async function schimbaStratHarta() {
  state.hartaStrat = document.getElementById('harta-strat').value;
  const ind = state.hartaStrat !== 'culturi';
  document.getElementById('harta-data-wrap').style.display = ind ? '' : 'none';
  if (ind) await populeazaDateHarta();
  reincarcaParcelePeHartaFull(state.hartaAn);
  await afiseazaStratIndice();
}

export function schimbaDataHarta() {
  afiseazaStratIndice();
}

function stilParceleIndici() {
  if (state.hartaStrat === 'culturi' || !state.leafletMapFull) return;
  (state.leafletMapFull._customLayers || []).forEach(l => l.setStyle && l.setStyle({ stroke: HARTA_CONTUR_INDICI, color: '#ffffff', weight: 1.5, fillOpacity: 0 }));
}

export async function afiseazaStratIndice() {
  const mapFull = state.leafletMapFull;
  if (!mapFull) return;
  const token = ++state.hartaTokenIndici;
  const info = document.getElementById('harta-info');
  state.hartaOverlays.forEach(l => mapFull.removeLayer(l));
  state.hartaOverlays = [];
  stilParceleIndici();
  if (state.hartaAttr) state.hartaAttr.removeAttribution('Contains modified Copernicus Sentinel data');
  if (state.hartaStrat === 'culturi') { if (info) info.textContent = ''; return; }
  const data = document.getElementById('harta-data')?.value;
  if (!data) { if (info) info.textContent = 'Nu există imagini disponibile pentru acest sezon.'; return; }
  if (info) info.textContent = 'Se încarcă imaginile…';

  const rez = await Promise.all(state.parceleData.filter(p => p.coordonate).map(p => incarcaScene(p, state.hartaStrat, data).catch(() => null)));
  if (token !== state.hartaTokenIndici) return;

  let dinCache = 0;
  rez.forEach(sc => {
    if (sc) {
      if (sc.fromCache) dinCache++;
      state.hartaOverlays.push(window.L.imageOverlay(sc.url, sc.bounds, { pane: 'indici', interactive: false }).addTo(mapFull));
    }
  });
  if (!state.hartaOverlays.length) {
    if (info) info.textContent = navigator.onLine ? 'Nu s-au putut încărca imaginile.' : 'Offline — această dată nu este salvată în cache.';
    return;
  }
  if (!HARTA_INDICI_DEMO && state.hartaAttr) state.hartaAttr.addAttribution('Contains modified Copernicus Sentinel data');
  const dataTxt = new Date(data + 'T12:00').toLocaleDateString('ro-RO', { day: 'numeric', month: 'long', year: 'numeric' });
  const cacheTxt = dinCache === state.hartaOverlays.length && !HARTA_INDICI_DEMO ? ' · cache local' : '';
  if (info) {
    info.innerHTML = INDICI[state.hartaStrat].nume + ' · imagine din ' + dataTxt + cacheTxt +
      (HARTA_INDICI_DEMO ? ' · <span style="color:var(--danger);font-weight:800">DATE SIMULATE, doar pentru test</span>' : '');
  }
}

export function deseneazaLegenda() {
  const el = document.getElementById('harta-legenda');
  if (!el) return;
  let h = '';
  if (state.hartaStrat === 'culturi') {
    const k = Object.keys(state.hartaCulturiLegenda);
    if (!k.length) { el.style.display = 'none'; return; }
    h = '<div style="font-weight:800;margin-bottom:6px">Culturi</div>' + k.map(c =>
      '<div style="display:flex;align-items:center;gap:8px;margin:4px 0"><span style="width:14px;height:14px;border-radius:4px;flex:none;background:' + state.hartaCulturiLegenda[c] + '"></span>' + escapeHTML(c) + '</div>'
    ).join('');
  } else if (state.hartaStrat === 'rgb') {
    el.style.display = 'none';
    return;
  } else {
    const I = INDICI[state.hartaStrat];
    h = '<div style="font-weight:800">' + I.nume + '</div><div style="font-size:12.5px;color:var(--gray-500);margin-bottom:8px">' + I.sub + '</div>'
      + '<div style="height:12px;border-radius:6px;background:linear-gradient(90deg,' + I.rampa.join(',') + ')"></div>'
      + '<div style="display:flex;justify-content:space-between;font-size:12.5px;font-weight:700;margin-top:4px"><span>' + I.min + '</span><span>' + I.max + '</span></div>'
      + (HARTA_INDICI_DEMO ? '<div style="margin-top:8px;font-size:12px;font-weight:800;color:var(--danger)">DATE SIMULATE</div>' : '');
  }
  el.innerHTML = h;
  el.style.display = 'block';
}

export async function cautaLocatieSilent(localitate) {
  try {
    const res = await fetch('https://geocoding-api.open-meteo.com/v1/search?name=' + encodeURIComponent(localitate) + '&count=1&language=ro&format=json');
    const data = await res.json();
    if (data.results && data.results.length && state.leafletMap) {
      state.leafletMap.setView([data.results[0].latitude, data.results[0].longitude], 13);
    }
  } catch (e) { }
}

export function salveazaPoligon(latlngs) {
  const ha = (window.L.GeometryUtil.geodesicArea(latlngs) / 10000).toFixed(2);
  document.getElementById('p-ha').value = ha;
  document.getElementById('p-coordonate').value = JSON.stringify(latlngs.map(p => ({ lat: p.lat, lng: p.lng })));
  showToast(`Suprafață calculată: ${ha} ha`, 'info');
}

export function reincarcaParcelePeHarta() {
  if (!state.leafletMap) return;
  const L = window.L;
  state.leafletMap.eachLayer(l => { if (l._isParcelaFundal) state.leafletMap.removeLayer(l); });
  const cols = ['#4a7c2f', '#c8902a', '#2e6fa3', '#6b3d1e', '#8e44ad'];
  state.parceleData.forEach((p, i) => {
    if (!p.coordonate) return;
    try {
      const ll = JSON.parse(p.coordonate);
      const poly = L.polygon(ll, { color: cols[i % cols.length], fillColor: cols[i % cols.length], fillOpacity: 0.2, weight: 2 });
      poly._isParcelaFundal = true;
      poly.bindTooltip(escapeHTML(p.nume) + ' (' + p.suprafata_ha + ' ha)', { permanent: false });
      poly.addTo(state.leafletMap);
    } catch (e) { }
  });
}

export function deschideModalHarta() {
  document.getElementById('map-modal').style.display = 'flex';
  if (!state.leafletMap) setTimeout(() => { initMap(); }, 100);
  else setTimeout(() => { state.leafletMap.invalidateSize(); }, 50);
  const coord = document.getElementById('p-coordonate').value;
  if (coord && state.drawnItems && state.leafletMap) {
    try {
      const ll = JSON.parse(coord);
      if (ll.length > 0) state.leafletMap.setView([ll[0].lat || ll[0][0], ll[0].lng || ll[0][1]], 14);
    } catch (e) { }
  }
}

export function inchideModalHarta() {
  document.getElementById('map-modal').style.display = 'none';
}

export async function cautaLocatieHarta() {
  const query = document.getElementById('map-search-input').value.trim();
  if (!query) return;
  const btn = document.querySelector('#map-search-popup button');
  const orig = btn?.innerHTML;
  if (btn) btn.innerHTML = '<i class="ti ti-loader"></i>...';
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&countrycodes=ro&limit=1`, {
      headers: { 'Accept-Language': 'ro' }
    });
    const d = await r.json();
    if (d && d.length > 0) {
      state.leafletMap.setView([parseFloat(d[0].lat), parseFloat(d[0].lon)], 14);
      showToast(`Mutat la: ${d[0].display_name.split(',')[0]}`, 'info');
    } else {
      showToast('Locație negăsită.', 'error');
    }
  } catch (e) {
    showToast('Eroare căutare.', 'error');
  } finally {
    if (btn) btn.innerHTML = orig;
  }
}

export function vizualizeazaParcela(id) {
  const p = state.parceleData.find(x => x.id === id);
  if (!p) return;
  deschideModalHarta();
  setTimeout(() => {
    if (!p.coordonate) {
      showToast('Parcela nu are coordonate salvate. Desenati conturul pe harta.', 'info');
      return;
    }
    try {
      if (state.drawnItems) state.drawnItems.clearLayers();
      const latlngs = JSON.parse(p.coordonate);
      const polygon = window.L.polygon(latlngs, {
        color: '#4a7c2f',
        fillColor: '#4a7c2f',
        fillOpacity: 0.4
      }).addTo(state.drawnItems);
      state.leafletMap.fitBounds(polygon.getBounds());
      polygon.bindTooltip('<b>' + escapeHTML(p.nume) + '</b><br>' + escapeHTML(p.cultura || 'Necultivat') + ' · ' + p.suprafata_ha + ' ha', { sticky: true, className: 'parcela-tooltip' });

      polygon.on('click', e => {
        window.L.DomEvent.stopPropagation(e);
        window.parcelaSelectata = p;
        arataDetaliiParcelaHarta(p.id);
        genereazaGraficSezon(p).catch(err => console.error('Eroare la generarea graficului NDVI:', err));
      });
    } catch (err) {
      console.error('Eroare la randarea parcelei:', err);
    }
  }, 300);
}

export function deschideGraficDupaId(id) {
  const p = state.parceleData.find(x => x.id === id);
  if (!p) { showToast('Parcela nu a fost găsită!', 'error'); return; }
  genereazaGraficSezon(p).catch(err => {
    console.error('Eroare la generarea graficului NDVI:', err);
    showToast('Nu s-a putut genera graficul sezonului.', 'error');
  });
}

export async function genereazaGraficSezon(parcela) {
  if (!parcela || !parcela.coordonate) {
    showToast('Parcela nu are coordonate salvate pentru analiza sezonului.', 'info');
    return;
  }

  let ll;
  try {
    ll = latlngsParcela(parcela);
  } catch (e) {
    showToast('Coordonatele parcelei sunt invalide.', 'error');
    return;
  }
  if (!ll || ll.length < 3) {
    showToast('Parcela nu are un poligon valid.', 'error');
    return;
  }

  const modal = document.getElementById('modal-grafic');
  const titleEl = document.getElementById('grafic-ndvi-title');
  const statusEl = document.getElementById('grafic-ndvi-status');
  if (titleEl) {
    titleEl.textContent = `Evoluție NDVI & Precipitații — ${parcela.nume}${parcela.cultura ? ' (' + parcela.cultura + ')' : ''}`;
  }
  if (statusEl) statusEl.textContent = 'Se încarcă precipitațiile și datele satelitare Sentinel-2...';
  if (modal) modal.style.display = 'flex';

  const lats = ll.map(c => c[0]);
  const lngs = ll.map(c => c[1]);
  const latMediu = lats.reduce((sum, v) => sum + v, 0) / lats.length;
  const lngMediu = lngs.reduce((sum, v) => sum + v, 0) / lngs.length;
  const s = Math.min(...lats), n = Math.max(...lats), w = Math.min(...lngs), e = Math.max(...lngs);
  const bboxStr = `${w},${s},${e},${n}`;
  const geojsonPolygon = {
    type: 'Polygon',
    coordinates: [[...ll.map(c => [c[1], c[0]]), [ll[0][1], ll[0][0]]]]
  };

  // Interval: începutul sezonului agricol curent (1 Oct) sau 1 Feb dacă suntem după Ianuarie și înainte de Oct
  const acum = new Date();
  const anStart = acum.getMonth() >= 9 ? acum.getFullYear() : acum.getFullYear();
  const startDate = acum.getMonth() >= 9 ? `${anStart}-10-01` : `${anStart}-02-01`;
  const ieri = new Date(acum);
  ieri.setDate(ieri.getDate() - 1);
  const endDate = isoLocal(ieri) >= startDate ? isoLocal(ieri) : startDate;

  const statsCacheKey = `stats:${parcela.id}:${startDate}:${endDate}:${hashString(parcela.coordonate || '')}`;
  const cachedStats = await getSatCache(statsCacheKey);
  const statsValid = cachedStats && Array.isArray(cachedStats.series) && (Date.now() - (cachedStats.savedAt || 0) < 6 * 60 * 60 * 1000 || !navigator.onLine);

  const headers = await getAuthHeaders();
  const [meteoRes, ndviRes] = await Promise.allSettled([
    navigator.onLine
      ? fetch(`/api/meteo?lat=${latMediu}&lng=${lngMediu}&startDate=${startDate}&endDate=${endDate}`).then(r => r.ok ? r.json() : [])
      : Promise.resolve([]),
    statsValid
      ? Promise.resolve(cachedStats.series)
      : fetch(`/api/copernicus?mode=stats&bbox=${encodeURIComponent(bboxStr)}&from=${startDate}&to=${endDate}&geometry=${encodeURIComponent(JSON.stringify(geojsonPolygon))}`, { headers })
          .then(async r => {
            if (!r.ok) return [];
            const arr = await r.json();
            if (Array.isArray(arr) && arr.length) setSatCache(statsCacheKey, { series: arr });
            return arr;
          })
  ]);

  const dateMeteo = meteoRes.status === 'fulfilled' && Array.isArray(meteoRes.value) ? meteoRes.value : [];
  const dateNDVI = ndviRes.status === 'fulfilled' && Array.isArray(ndviRes.value) ? ndviRes.value : [];

  // Construim axa X (toate zilele din interval; fallback dacă Open-Meteo Archive nu a răspuns)
  let eticheteZile = dateMeteo.map(m => m.data);
  if (!eticheteZile.length) {
    eticheteZile = [];
    for (let d = new Date(startDate + 'T12:00'); d <= new Date(endDate + 'T12:00'); d.setDate(d.getDate() + 1)) {
      eticheteZile.push(isoLocal(d));
    }
  }

  const precipMap = new Map(dateMeteo.map(m => [m.data, m.precipitatii || 0]));
  const precipitatiiAliniate = eticheteZile.map(d => precipMap.get(d) || 0);

  // Aliniem datele NDVI la cea mai apropiată zi din axa X
  const ndviMap = new Map(dateNDVI.map(i => [i.data, i.ndvi]));
  const dateNDVIAliniate = eticheteZile.map(d => (ndviMap.has(d) ? ndviMap.get(d) : null));

  // Colectăm intervențiile reale ale parcelei din DB
  const interventii = [];
  if (parcela.data_semanat && parcela.data_semanat >= startDate && parcela.data_semanat <= endDate) {
    interventii.push({ data: parcela.data_semanat, titlu: 'Semănat', culoare: '#16a34a' });
  }
  state.lucrariData
    .filter(l => (l.parcela_id === parcela.id || l.parcela_nume === parcela.nume) && l.data_lucrare >= startDate && l.data_lucrare <= endDate)
    .forEach(l => interventii.push({ data: l.data_lucrare, titlu: l.tip_lucrare, culoare: '#dc2626' }));
  state.fitosanitarData
    .filter(f => (f.parcela_id === parcela.id || f.parcela_nume === parcela.nume) && f.data_aplicare >= startDate && f.data_aplicare <= endDate)
    .forEach(f => interventii.push({ data: f.data_aplicare, titlu: f.produs, culoare: '#d97706' }));
  state.recolteData
    .filter(r => (r.parcela_id === parcela.id || r.parcela_nume === parcela.nume) && r.data_recolta >= startDate && r.data_recolta <= endDate)
    .forEach(r => interventii.push({ data: r.data_recolta, titlu: 'Recoltat', culoare: '#2563eb' }));

  const adnotariLucrari = {};
  interventii.forEach((ev, index) => {
    if (!eticheteZile.includes(ev.data)) return;
    adnotariLucrari[`line${index}`] = {
      type: 'line',
      xMin: ev.data,
      xMax: ev.data,
      borderColor: ev.culoare,
      borderWidth: 2,
      borderDash: [4, 4],
      label: {
        display: true,
        content: ev.titlu,
        position: 'start',
        backgroundColor: ev.culoare,
        color: '#fff',
        font: { size: 10 }
      }
    };
  });

  if (statusEl) {
    const totalPloaie = precipitatiiAliniate.reduce((sum, v) => sum + v, 0).toFixed(1);
    const ndviInfo = dateNDVI.length
      ? `${dateNDVI.length} observații Sentinel-2`
      : 'NDVI satelitar indisponibil momentan pentru acest interval';
    statusEl.textContent = `${startDate} → ${endDate} · Precipitații totale: ${totalPloaie} mm · ${interventii.length} lucrări/tratamente · ${ndviInfo}`;
  }

  const canvas = document.getElementById('chartNDVI');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (state.ndviChart) {
    state.ndviChart.destroy();
    state.ndviChart = null;
  }

  state.ndviChart = new window.Chart(ctx, {
    type: 'bar',
    data: {
      labels: eticheteZile,
      datasets: [
        {
          type: 'line',
          label: 'Evoluție NDVI (Sentinel-2)',
          data: dateNDVIAliniate,
          borderColor: '#16a34a',
          backgroundColor: 'rgba(22, 163, 74, 0.12)',
          borderWidth: 3,
          pointRadius: 4,
          spanGaps: true,
          yAxisID: 'yNDVI',
          tension: 0.3
        },
        {
          type: 'bar',
          label: 'Precipitații (mm)',
          data: precipitatiiAliniate,
          backgroundColor: 'rgba(37, 99, 235, 0.45)',
          yAxisID: 'yMeteo'
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      scales: {
        x: { grid: { display: false }, ticks: { maxTicksLimit: 10 } },
        yNDVI: {
          type: 'linear',
          position: 'left',
          min: 0,
          max: 1,
          title: { display: true, text: 'Indice NDVI' }
        },
        yMeteo: {
          type: 'linear',
          position: 'right',
          min: 0,
          suggestedMax: 30,
          grid: { drawOnChartArea: false },
          title: { display: true, text: 'Precipitații (mm)' }
        }
      },
      plugins: {
        annotation: { annotations: adnotariLucrari }
      }
    }
  });
}

export function arataDetaliiParcelaHarta(parcelaId) {
  const p = state.parceleData.find(x => x.id === parcelaId);
  if (!p) return;

  document.getElementById('harta-detalii-panel')?.remove();

  const panel = document.createElement('div');
  panel.id = 'harta-detalii-panel';
  panel.style.cssText = 'position:fixed;top:80px;right:20px;width:320px;max-height:calc(100vh - 100px);overflow-y:auto;background:var(--white);border-radius:16px;box-shadow:0 8px 32px rgba(0,0,0,0.2);z-index:1000;animation:fadeInUp 0.3s ease';

  const recolteParc = state.recolteData.filter(r => r.parcela_id === parcelaId);
  const lucrariParc = state.lucrariData.filter(l => l.parcela_id === parcelaId);
  const aniSet = new Set();

  recolteParc.forEach(r => { const a = anAgricolDinData(r.data_recolta); if (a) aniSet.add(a); });
  lucrariParc.forEach(l => { const a = anAgricolDinData(l.data_lucrare); if (a) aniSet.add(a); });
  state.aniAgricoliData.filter(a => a.parcela_id === parcelaId).forEach(a => aniSet.add(a.an_agricol));
  const semAn = anAgricolDinData(p.data_semanat);
  if (semAn) aniSet.add(semAn);

  const ani = [...aniSet].sort((a, b) => b.localeCompare(a));

  let aniHTML = ani.map(an => {
    const parti = an.split('-');
    const dataStart = new Date(parseInt(parti[0], 10), 9, 1);
    const dataEnd = new Date(parseInt(parti[1], 10), 8, 30);

    const rec = recolteParc.filter(r => r.data_recolta && new Date(r.data_recolta) >= dataStart && new Date(r.data_recolta) <= dataEnd);
    const luc = lucrariParc.filter(l => l.data_lucrare && new Date(l.data_lucrare) >= dataStart && new Date(l.data_lucrare) <= dataEnd);
    const anInfo = state.aniAgricoliData.find(a => a.parcela_id === parcelaId && a.an_agricol === an);

    const cultura = anInfo?.cultura || rec[0]?.cultura || p.cultura || '—';
    const totalTone = rec.reduce((s, r) => s + parseFloat(r.cantitate_tone || 0), 0);
    const totalHa = rec.reduce((s, r) => s + parseFloat(r.suprafata_ha || 0), 0);
    const randament = totalHa > 0 ? (totalTone / totalHa).toFixed(2) : '—';

    return '<div style="background:var(--gray-50);border-radius:10px;padding:12px;margin-bottom:10px;border-left:3px solid var(--ai-green)">'
      + '<div style="font-weight:700;font-size:13px;color:var(--soil);margin-bottom:8px">' + an + ' — <span style="color:var(--ai-green)">' + escapeHTML(cultura) + '</span></div>'
      + (p.data_semanat && new Date(p.data_semanat) >= dataStart && new Date(p.data_semanat) <= dataEnd ? '<div style="font-size:12px;color:var(--gray-500);margin-bottom:4px"><i class="ti ti-plant"></i> Semanat: ' + fmtData(p.data_semanat) + '</div>' : '')
      + (luc.length > 0 ? '<div style="font-size:12px;color:var(--gray-500);margin-bottom:4px"><i class="ti ti-tractor"></i> ' + luc.length + ' lucrari agricole</div>' : '')
      + (rec.length > 0 ? '<div style="font-size:12px;color:var(--gray-500);margin-bottom:4px"><i class="ti ti-grain"></i> Recoltat: ' + totalTone.toFixed(1) + ' t · ' + randament + ' t/ha</div>' : '')
      + (luc.length === 0 && rec.length === 0 ? '<div style="font-size:12px;color:var(--gray-400)">Nicio activitate inregistrata</div>' : '')
      + '</div>';
  }).join('');

  if (!aniHTML) aniHTML = '<div style="font-size:13px;color:var(--gray-400);text-align:center;padding:16px">Nicio activitate inregistrata.</div>';

  panel.innerHTML = '<div style="padding:16px 20px;border-bottom:1px solid var(--gray-200);display:flex;justify-content:space-between;align-items:center">'
    + '<div><div style="font-weight:700;font-size:15px;color:var(--soil)">' + escapeHTML(p.nume) + '</div>'
    + '<div style="font-size:12px;color:var(--gray-500)">' + escapeHTML(p.cultura || '—') + ' · ' + (p.suprafata_ha || 0) + ' ha · ' + escapeHTML(p.localitate || '') + '</div></div>'
    + '<button onclick="document.getElementById(\'harta-detalii-panel\').remove()" style="background:none;border:none;font-size:20px;cursor:pointer;color:var(--gray-400)">×</button>'
    + '</div>'
    + '<div style="padding:16px 20px">'
    + (p.coordonate ? '<button class="btn btn-secondary btn-sm" onclick="deschideGraficDupaId(\'' + p.id + '\')" style="width:100%;margin-bottom:14px"><i class="ti ti-chart-line"></i> Grafic sezon (NDVI &amp; Meteo)</button>' : '')
    + '<div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.7px;color:var(--gray-400);margin-bottom:12px">Istoric pe ani agricoli</div>'
    + aniHTML
    + '</div>';

  document.body.appendChild(panel);
}
