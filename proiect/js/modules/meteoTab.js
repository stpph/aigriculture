import { METEO_CACHE_MIN, PRAG_SEMANAT, STROP, STROP_CULORI, STROP_HASURI } from '../config.js';
import { state } from '../state.js';
import { escapeHTML, showLoading, showToast } from '../utils/dom.js';
import { normalizeText } from '../utils/format.js';

function numeParcela(p) {
  return p.nume || p.name || p.denumire || ('Parcela ' + (p.id != null ? p.id : ''));
}

function meteoInfoCod(code) {
  if (code === 0) return { icon: 'ti-sun', color: 'var(--wheat)', desc: 'Cer senin' };
  if (code <= 2) return { icon: 'ti-cloud-sun', color: 'var(--wheat)', desc: 'Parțial noros' };
  if (code <= 3) return { icon: 'ti-cloud', color: '#95a5a6', desc: 'Noros' };
  if (code <= 49) return { icon: 'ti-mist', color: '#95a5a6', desc: 'Ceață' };
  if (code <= 59) return { icon: 'ti-cloud-drizzle', color: 'var(--ai-blue)', desc: 'Burniță' };
  if (code <= 69) return { icon: 'ti-cloud-rain', color: 'var(--ai-blue)', desc: 'Ploaie' };
  if (code <= 79) return { icon: 'ti-snowflake', color: '#a0c0ff', desc: 'Ninsoare' };
  if (code <= 82) return { icon: 'ti-cloud-rain', color: 'var(--ai-blue)', desc: 'Averse' };
  if (code <= 86) return { icon: 'ti-snowflake', color: '#a0c0ff', desc: 'Averse de ninsoare' };
  if (code <= 99) return { icon: 'ti-bolt', color: 'var(--wheat)', desc: 'Furtună' };
  return { icon: 'ti-cloud', color: '#95a5a6', desc: 'Variabil' };
}

function _colecteazaPuncte(x, out) {
  if (!x) return;
  if (typeof x === 'string') { try { x = JSON.parse(x); } catch (e) { return; } }
  if (Array.isArray(x)) {
    if (x.length >= 2 && typeof x[0] === 'number' && typeof x[1] === 'number') { out.push([x[0], x[1]]); return; }
    x.forEach(i => _colecteazaPuncte(i, out));
    return;
  }
  if (typeof x === 'object') {
    if (x.geometry) return _colecteazaPuncte(x.geometry, out);
    if (x.coordinates) return _colecteazaPuncte(x.coordinates, out);
    const la = x.lat, lo = x.lng != null ? x.lng : x.lon;
    if (typeof la === 'number' && typeof lo === 'number') out.push([la, lo]);
  }
}

function centruParcela(p) {
  const pts = [];
  _colecteazaPuncte({ lat: p.lat, lng: p.lng != null ? p.lng : p.lon }, pts);
  ['geojson', 'geometrie', 'geometry', 'coordonate', 'coordinates', 'poligon', 'coords', 'centru', 'center']
    .forEach(k => { if (p[k]) _colecteazaPuncte(p[k], pts); });
  const ok = [];
  pts.forEach(([a, b]) => {
    if (a >= 43 && a <= 49 && b >= 20 && b <= 30) ok.push([a, b]);
    else if (b >= 43 && b <= 49 && a >= 20 && a <= 30) ok.push([b, a]);
  });
  if (!ok.length) return null;
  return {
    lat: ok.reduce((s, c) => s + c[0], 0) / ok.length,
    lon: ok.reduce((s, c) => s + c[1], 0) / ok.length
  };
}

export function populeazaSelectorParcele() {
  const sel = document.getElementById('meteo-parcela');
  if (!sel || !state.parceleData) return;
  if (sel.options.length - 1 === state.parceleData.length) return;
  const v = sel.value;
  sel.innerHTML = '<option value="">Locația căutată</option>' +
    state.parceleData.map((p, i) => '<option value="' + i + '">' + escapeHTML(numeParcela(p)) + (p.cultura ? ' · ' + escapeHTML(p.cultura) : '') + '</option>').join('');
  sel.value = v;
}

async function meteoFetch(lat, lon) {
  const key = 'meteo:' + lat.toFixed(2) + ',' + lon.toFixed(2);
  try {
    const c = JSON.parse(sessionStorage.getItem(key) || 'null');
    if (c && Date.now() - c.t < METEO_CACHE_MIN * 60000) return c.d;
  } catch (e) { }
  const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + lat.toFixed(4) + '&longitude=' + lon.toFixed(4)
    + '&current=temperature_2m,relative_humidity_2m,wind_speed_10m,surface_pressure,weather_code'
    + '&hourly=temperature_2m,precipitation,precipitation_probability,wind_speed_10m,wind_gusts_10m,soil_temperature_6cm,soil_moisture_3_to_9cm'
    + '&daily=temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max,precipitation_sum,et0_fao_evapotranspiration'
    + '&wind_speed_unit=kmh&timezone=Europe%2FBucharest&forecast_days=7';
  const r = await fetch(url);
  if (!r.ok) throw new Error('Open-Meteo ' + r.status);
  const d = await r.json();
  try { sessionStorage.setItem(key, JSON.stringify({ t: Date.now(), d })); } catch (e) { }
  return d;
}

export async function cautaMeteo() {
  const locEl = document.getElementById('meteo-loc');
  if (!locEl || !locEl.value.trim()) return;
  populeazaSelectorParcele();
  showLoading(true);
  try {
    const geoRes = await fetch('https://geocoding-api.open-meteo.com/v1/search?name=' + encodeURIComponent(locEl.value.trim()) + '&count=1&language=ro&format=json');
    const geoData = await geoRes.json();
    if (!geoData.results || !geoData.results.length) {
      showLoading(false);
      showToast('Localitate negăsită.', 'error');
      return;
    }
    const g = geoData.results[0];
    state.meteoCtx = { lat: g.latitude, lon: g.longitude, nume: g.name + ', Romania' };
    const sel = document.getElementById('meteo-parcela');
    if (sel) sel.value = '';
    await incarcaMeteo(state.meteoCtx.lat, state.meteoCtx.lon, state.meteoCtx.nume, null);
  } catch (e) {
    showLoading(false);
    console.error('Eroare meteo:', e);
    showToast('Eroare la încărcarea meteo: ' + e.message, 'error');
  }
}

export async function meteoDinParcela() {
  const sel = document.getElementById('meteo-parcela');
  if (!sel) return;
  if (sel.value === '') {
    if (state.meteoCtx.lat != null) incarcaMeteo(state.meteoCtx.lat, state.meteoCtx.lon, state.meteoCtx.nume, null);
    return;
  }
  const p = state.parceleData[+sel.value];
  const c = p && centruParcela(p);
  if (!c) { showToast('Parcela nu are coordonate valide.', 'error'); sel.value = ''; return; }
  incarcaMeteo(c.lat, c.lon, numeParcela(p), p);
}

function recomandareAgro(temp, wcode, daily) {
  const ploaieUrmeaza = daily && daily.weather_code && (daily.weather_code[0] >= 60 || (daily.weather_code[1] && daily.weather_code[1] >= 60));
  const pp = (daily && daily.precipitation_probability_max && daily.precipitation_probability_max[0]) || 0;
  if (wcode >= 95) return 'Furtună activă. Opriți toate lucrările mecanice. Asigurați adăpostul utilajelor și animalelor.';
  if (wcode >= 60) return 'Ploaie în desfășurare. Amânați tratamentele fitosanitare și fertilizările foliare. Verificați drenajul parcelelor.';
  if (pp >= 60) return 'Atenție! Probabilitate ridicată de ploaie (' + pp + '%). Amânați tratamentele fitosanitare cu cel puțin 24h. Planificați lucrările pentru după trecerea frontului.';
  if (ploaieUrmeaza && pp >= 30) return 'Ploaie posibilă în următoarele zile (probabilitate ' + pp + '%). Efectuați tratamentele fitosanitare cât mai curând dacă este necesar.';
  if (wcode >= 70) return 'Ninsoare. Protejați culturile de toamnă. Verificați rezistența la îngheț a soiurilor sensibile.';
  if (temp > 32) return 'Caniculă! Irigați dimineața devreme (5-8 AM). Evitați lucrările solului în orele de vârf. Monitorizați stresul hidric la porumb și floarea-soarelui.';
  if (temp > 25) return 'Temperatură ridicată. Irigare recomandată pentru culturi sensibile. Condiții bune pentru uscarea cerealelor recoltate.';
  if (temp < 0) return 'Îngheț! Protejați culturile de toamnă. Nu efectuați lucrări mecanice. Verificați starea culturilor de rapiță și grâu după îngheț.';
  if (temp < 5) return 'Temperaturi scăzute. Risc de îngheț nocturn. Nu semănați porumb sau floarea-soarelui. Monitorizați culturile de toamnă.';
  if (pp < 20 && wcode < 3) return 'Condiții excelente pentru lucrări agricole. Ideal pentru tratamente fitosanitare, fertilizări foliare și lucrări mecanice. Profitați de această fereastră meteo favorabilă.';
  return 'Condiții acceptabile pentru lucrări agricole. Verificați prognoza detaliată înainte de a aplica tratamente fitosanitare.';
}

function _evalStropit(h, i) {
  const vant = h.wind_speed_10m[i] || 0;
  const raf = h.wind_gusts_10m[i] || 0;
  const t = h.temperature_2m[i];
  let ploaie = 0, prob = 0;
  for (let k = i; k < Math.min(i + 3, h.time.length); k++) {
    ploaie += h.precipitation[k] || 0;
    prob = Math.max(prob, h.precipitation_probability[k] || 0);
  }
  if (ploaie > 0.2 || prob >= 60 || vant > STROP.vantMax || raf > 35 || t < STROP.tMin || t > STROP.tMax) return 'r';
  if (ploaie > 0 || prob >= 30 || vant > STROP.vantBun || t < STROP.tMinBun || t > STROP.tMaxBun) return 'y';
  return 'g';
}

function _numeZi(data, azi) {
  const dz = Math.round((new Date(data + 'T12:00') - new Date(azi + 'T12:00')) / 864e5);
  if (dz === 0) return 'Azi';
  if (dz === 1) return 'Mâine';
  return new Date(data + 'T12:00').toLocaleDateString('ro-RO', { weekday: 'long' });
}

function _randStropit(h, idx, azi) {
  const st = h.time.map((_, i) => _evalStropit(h, i));
  const fin = Math.min(idx + 48, h.time.length);
  let best = null, start = -1;
  for (let i = idx; i <= fin; i++) {
    if (i < fin && st[i] === 'g') { if (start < 0) start = i; }
    else if (start >= 0) { if (!best || i - start > best.n) best = { i0: start, n: i - start }; start = -1; }
  }
  let sumar;
  if (best) {
    const i0 = best.i0, i1 = best.i0 + best.n - 1;
    const hh = i => h.time[i].slice(11, 13);
    sumar = '<b>Cea mai bună fereastră:</b> ' + _numeZi(h.time[i0].slice(0, 10), azi) + ' ' + hh(i0) + ':00–' + String((+hh(i1) + 1) % 24).padStart(2, '0') + ':00 (' + best.n + ' h)';
  } else {
    sumar = '<b>Nicio fereastră bună în următoarele 48 de ore.</b> Vânt, ploaie sau temperatură în afara limitelor.';
  }

  const zile = [...new Set(h.time.map(t => t.slice(0, 10)))].slice(0, 2);
  const grid = 'display:grid;grid-template-columns:repeat(24,minmax(13px,1fr));gap:3px;';
  const randuri = zile.map(z => {
    const ore = h.time.map((t, i) => i).filter(i => h.time[i].startsWith(z));
    const celule = ore.map(i => {
      const s = st[i];
      return '<div title="' + h.time[i].slice(11, 16) + ' · vânt ' + Math.round(h.wind_speed_10m[i]) + ' km/h · ' + Math.round(h.temperature_2m[i]) + '°C · ' + (h.precipitation[i] || 0) + ' mm"'
        + ' style="height:38px;border-radius:6px;background:' + STROP_CULORI[s] + ';' + (s === 'r' ? STROP_HASURI : '') + (i < idx ? 'opacity:.3;' : '') + '"></div>';
    }).join('');
    const et = ore.map(i => '<div style="font-size:12px;font-weight:700;color:var(--gray-500);white-space:nowrap">' + (+h.time[i].slice(11, 13) % 3 === 0 ? h.time[i].slice(11, 13) : '') + '</div>').join('');
    return '<div style="margin-bottom:14px"><div style="font-size:14px;font-weight:700;margin-bottom:6px">' + _numeZi(z, azi) + '</div>'
      + '<div style="' + grid + '">' + celule + '</div><div style="' + grid + 'margin-top:4px">' + et + '</div></div>';
  }).join('');

  const chip = (s, t) => '<span style="display:inline-flex;align-items:center;gap:6px;margin-right:16px;font-size:13px;font-weight:600"><span style="width:14px;height:14px;border-radius:4px;background:' + STROP_CULORI[s] + ';' + (s === 'r' ? STROP_HASURI : '') + '"></span>' + t + '</span>';
  return {
    sumar,
    html: '<div style="overflow-x:auto"><div style="min-width:420px">' + randuri + '</div></div>'
      + '<div style="margin-top:4px">' + chip('g', 'Bun') + chip('y', 'Cu atenție') + chip('r', 'Nu stropi') + '</div>'
  };
}

function _alerte(d, h, idx) {
  const A = [], fin = Math.min(idx + 48, h.time.length);
  const tMin = Math.min(d.temperature_2m_min[0], d.temperature_2m_min[1]);
  const tMax = Math.max(d.temperature_2m_max[0], d.temperature_2m_max[1]);
  const ploaie = (d.precipitation_sum[0] || 0) + (d.precipitation_sum[1] || 0);
  let raf = 0;
  for (let i = idx; i < fin; i++) raf = Math.max(raf, h.wind_gusts_10m[i] || 0);
  if (tMin <= 0) A.push(['r', 'ti-snowflake', 'Îngheț', 'Minima ajunge la ' + Math.round(tMin) + '°C. Protejează culturile sensibile.']);
  else if (tMin <= 2) A.push(['y', 'ti-snowflake', 'Risc de îngheț', 'Minima de ' + Math.round(tMin) + '°C poate aduce îngheț la sol noaptea.']);
  if (tMax >= 35) A.push(['r', 'ti-temperature-sun', 'Caniculă', 'Maxima ajunge la ' + Math.round(tMax) + '°C. Evită lucrările în orele de vârf.']);
  else if (tMax >= 32) A.push(['y', 'ti-temperature-sun', 'Căldură puternică', 'Maxima de ' + Math.round(tMax) + '°C poate provoca stres hidric.']);
  if (ploaie >= 20) A.push(['r', 'ti-cloud-rain', 'Ploaie puternică', Math.round(ploaie) + ' mm în 48 h. Amână tratamentele și lucrările pe teren umed.']);
  else if (ploaie >= 8) A.push(['y', 'ti-cloud-rain', 'Ploaie semnificativă', 'Aproximativ ' + Math.round(ploaie) + ' mm în 48 h.']);
  if (raf >= 60) A.push(['r', 'ti-wind', 'Vânt puternic', 'Rafale de până la ' + Math.round(raf) + ' km/h.']);
  else if (raf >= 45) A.push(['y', 'ti-wind', 'Rafale de vânt', 'Rafale de până la ' + Math.round(raf) + ' km/h.']);
  return A;
}

export async function incarcaMeteo(lat, lon, nume, parcela) {
  showLoading(true);
  try {
    const m = await meteoFetch(lat, lon);
    showLoading(false);
    const cur = m.current, daily = m.daily, h = m.hourly;
    const temp = Math.round(cur.temperature_2m), wcode = cur.weather_code, wi = meteoInfoCod(wcode);
    const aziData = cur.time.slice(0, 10);
    let idx = h.time.findIndex(t => t >= cur.time.slice(0, 13) + ':00');
    if (idx < 0) idx = 0;
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };

    const azi = new Date().toLocaleDateString('ro-RO', { weekday: 'long', day: 'numeric', month: 'long' });
    set('meteo-city-name', nume);
    set('meteo-data-azi', azi.charAt(0).toUpperCase() + azi.slice(1));
    set('meteo-temp', temp + '°C');
    set('meteo-desc', wi.desc);
    set('meteo-umiditate-val', cur.relative_humidity_2m + '%');
    set('meteo-vant-val', Math.round(cur.wind_speed_10m) + ' km/h');
    set('meteo-presiune-val', Math.round(cur.surface_pressure) + ' hPa');
    const iconEl = document.getElementById('meteo-icon');
    if (iconEl) { iconEl.className = 'ti ' + wi.icon; iconEl.style.color = wi.color; }
    if (!parcela) {
      const tw = document.getElementById('top-weather');
      if (tw) tw.innerHTML = '<i class="ti ' + wi.icon + '"></i> ' + temp + '°C';
      set('d-temp-azi', temp + '°');
    }
    set('meteo-recomandare', recomandareAgro(temp, wcode, daily));

    const solT = h.soil_temperature_6cm[idx], solU = h.soil_moisture_3_to_9cm[idx];
    const suma = a => a.reduce((s, x) => s + (x || 0), 0);
    const ploaie7 = suma(daily.precipitation_sum), et7 = suma(daily.et0_fao_evapotranspiration), bilant = ploaie7 - et7;
    const culturi = parcela ? [parcela.cultura].filter(Boolean)
      : (state.parceleData.length ? [...new Set(state.parceleData.map(p => p.cultura).filter(Boolean))] : []);
    const rand = (a, b, extra) => '<div style="display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-bottom:1px solid var(--gray-200);font-size:14.5px"><span style="color:var(--gray-600)">' + a + '</span><b style="text-align:right">' + b + (extra || '') + '</b></div>';
    let solHtml = rand('Temperatura solului (6 cm)', solT != null ? solT.toFixed(1) + '°C' : '—')
      + rand('Umiditatea solului (3–9 cm)', solU != null ? Math.round(solU * 100) + '%' : '—')
      + rand('Evapotranspirație azi (ET₀)', (daily.et0_fao_evapotranspiration[0] || 0).toFixed(1) + ' mm')
      + rand('Bilanț apă, 7 zile', (bilant >= 0 ? '+' : '') + bilant.toFixed(0) + ' mm', '<span style="font-weight:500;color:var(--gray-500);font-size:12.5px"> (ploaie ' + ploaie7.toFixed(0) + ' − ET₀ ' + et7.toFixed(0) + ')</span>');
    culturi.forEach(c => {
      const prag = PRAG_SEMANAT[normalizeText(c)];
      if (prag != null && solT != null) {
        solHtml += rand('Semănat ' + escapeHTML(c), solT >= prag ? 'Sol destul de cald' : 'Sol prea rece', '<span style="font-weight:500;color:var(--gray-500);font-size:12.5px"> (prag ' + prag + '°C)</span>');
      }
    });
    solHtml += '<div style="font-size:12.5px;color:var(--gray-500);margin-top:10px">Valori estimate de model pentru locația aleasă, nu măsurători din sol.</div>';
    const solEl = document.getElementById('meteo-sol');
    if (solEl) solEl.innerHTML = solHtml;

    const detEl = document.getElementById('meteo-detalii-agro');
    if (detEl) {
      detEl.innerHTML = '<div style="background:rgba(255,255,255,0.7);border-radius:10px;padding:12px;font-size:13.5px;margin-top:10px">'
        + '<div style="font-weight:700;color:var(--soil);margin-bottom:4px"><i class="ti ti-plant-2"></i> ' + (parcela ? 'Parcela: ' + escapeHTML(numeParcela(parcela)) + (parcela.cultura ? ' · ' + escapeHTML(parcela.cultura) : '') : 'Culturile tale: ' + (culturi.length ? culturi.map(escapeHTML).join(', ') : 'nedefinite')) + '</div>'
        + '<div style="color:var(--gray-600)">Sol (6 cm): <b>' + (solT != null ? solT.toFixed(1) + '°C' : '—') + '</b> · ET₀ azi: <b>' + (daily.et0_fao_evapotranspiration[0] || 0).toFixed(1) + ' mm</b></div></div>';
    }

    const sp = _randStropit(h, idx, aziData);
    const spS = document.getElementById('meteo-stropit-sumar');
    if (spS) spS.innerHTML = sp.sumar;
    const spH = document.getElementById('meteo-stropit');
    if (spH) spH.innerHTML = sp.html;

    const al = _alerte(daily, h, idx);
    const alEl = document.getElementById('meteo-alerte');
    if (alEl) {
      alEl.innerHTML = al.length
        ? al.map(([nivel, ico, titlu, text]) =>
            '<div class="alert-box"' + (nivel === 'r' ? ' style="background:var(--danger-light);border-left-color:var(--danger)"' : '') + '><i class="ti ' + ico + '"' + (nivel === 'r' ? ' style="color:var(--danger)"' : '') + '></i>'
            + '<div><b>' + titlu + '</b><div class="alert-meta">' + text + '</div></div></div>').join('')
        : '<div class="msg-box msg-success"><i class="ti ti-circle-check"></i> Nicio alertă în următoarele 48 de ore.</div>';
    }

    const zile = ['Dum', 'Lun', 'Mar', 'Mie', 'Joi', 'Vin', 'Sâm'];
    const fc = document.getElementById('meteo-forecast-7');
    if (fc) {
      fc.innerHTML = daily.time.map((data, i) => {
        const wInfo = meteoInfoCod(daily.weather_code[i]);
        const pr = daily.precipitation_probability_max[i] || 0;
        const d = new Date(data + 'T12:00');
        return '<div style="background:var(--mist);border-radius:12px;padding:12px 8px;text-align:center;border:1px solid rgba(0,0,0,0.05)">'
          + '<div style="font-size:13px;font-weight:800;color:var(--gray-600)">' + (i === 0 ? 'Azi' : zile[d.getDay()]) + '</div>'
          + '<div style="font-size:12.5px;color:var(--gray-500);margin-bottom:8px">' + d.getDate() + ' ' + d.toLocaleDateString('ro-RO', { month: 'short' }) + '</div>'
          + '<i class="ti ' + wInfo.icon + '" style="font-size:28px;color:' + wInfo.color + '"></i>'
          + '<div style="font-weight:800;font-size:17px;color:var(--soil);margin-top:6px">' + Math.round(daily.temperature_2m_max[i]) + '°</div>'
          + '<div style="font-size:13px;font-weight:600;color:var(--gray-500)">' + Math.round(daily.temperature_2m_min[i]) + '°</div>'
          + (pr > 0 ? '<div style="font-size:12.5px;color:var(--ai-blue);margin-top:4px;font-weight:700"><i class="ti ti-droplet"></i> ' + pr + '%</div>' : '') + '</div>';
      }).join('');
    }

    if (state.meteoChart) { state.meteoChart.destroy(); state.meteoChart = null; }
    const cv = document.getElementById('meteo-chart');
    const ctx = cv && cv.getContext('2d');
    if (ctx) {
      state.meteoChart = new window.Chart(ctx, {
        type: 'line',
        data: {
          labels: daily.time.map((data, i) => {
            const d = new Date(data + 'T12:00');
            return i === 0 ? 'Azi' : zile[d.getDay()] + ' ' + d.getDate();
          }),
          datasets: [
            { label: 'Max °C', data: daily.temperature_2m_max.map(Math.round), borderColor: '#d63031', tension: 0.4, fill: false, pointBackgroundColor: '#d63031', pointRadius: 5 },
            { label: 'Min °C', data: daily.temperature_2m_min.map(Math.round), borderColor: '#1a6bbf', tension: 0.4, fill: false, pointBackgroundColor: '#1a6bbf', pointRadius: 5 }
          ]
        },
        options: {
          responsive: true,
          plugins: { legend: { position: 'top', labels: { font: { family: 'Inter', size: 12 }, usePointStyle: true } } },
          scales: {
            y: { grid: { color: 'rgba(0,0,0,0.05)' }, ticks: { callback: v => v + '°C', font: { family: 'Inter', size: 11 } } },
            x: { grid: { display: false }, ticks: { font: { family: 'Inter', size: 11 } } }
          }
        }
      });
    }
  } catch (e) {
    showLoading(false);
    console.error('Eroare meteo:', e);
    showToast('Eroare la încărcarea meteo: ' + e.message, 'error');
  }
}
