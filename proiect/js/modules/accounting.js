import { sb, CHELTUIELI_PER_PAGINA } from '../config.js';
import { state } from '../state.js';
import { escapeHTML, showLoading, showToast, setLoading, modalConfirmare } from '../utils/dom.js';
import { fmtRON, fmtData } from '../utils/format.js';
import { offlineLoad, offlineWrite, cacheTableData } from '../utils/offline.js';
import { renderPagination } from '../utils/pagination.js';
import { updateDashboard } from './dashboard.js';

export async function loadCheltuieli() {
  if (!state.currentUser) return;
  const { data, error } = await offlineLoad('cheltuieli', state.currentUser.id, () =>
    sb
      .from('cheltuieli')
      .select('*')
      .eq('user_id', state.currentUser.id)
      .order('created_at', { ascending: false })
  );
  if (!error && data) {
    state.cheltuieliData = data;
    updateSumeContabilitate();
    renderCatBars();
    renderTabelCheltuieli(null);
  }
}

export function renderTabelCheltuieli(filter, customList) {
  const tbody = document.getElementById('tabel-cheltuieli');
  if (!tbody) return;
  const list = customList || (filter ? state.cheltuieliData.filter(c => c.categorie === filter) : state.cheltuieliData);
  state.cheltuieliListaCurenta = list;

  const totalPagini = Math.ceil(list.length / CHELTUIELI_PER_PAGINA);
  if (state.cheltuieliPaginaCurenta > totalPagini) state.cheltuieliPaginaCurenta = 1;

  const start = (state.cheltuieliPaginaCurenta - 1) * CHELTUIELI_PER_PAGINA;
  const pagina = list.slice(start, start + CHELTUIELI_PER_PAGINA);

  if (!list.length) {
    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--gray-400)">Nicio inregistrare.</td></tr>';
    renderPaginare(0);
    return;
  }

  tbody.innerHTML = pagina.map(c => {
    const culoare = c.tip === 'venit' ? 'var(--ai-green)' : 'var(--danger)';
    const semn = c.tip === 'venit' ? '+' : '-';
    const badgeClasa = c.tip === 'venit' ? 'badge-green' : 'badge-red';
    const tipLabel = c.tip === 'venit' ? 'Venit' : 'Cheltuiala';
    return '<tr>'
      + '<td>' + fmtData(c.data) + '</td>'
      + '<td>' + escapeHTML(c.categorie) + '</td>'
      + '<td>' + escapeHTML(c.parcela || '-') + '</td>'
      + '<td>' + escapeHTML(c.descriere || '-') + '</td>'
      + '<td style="font-weight:600;color:' + culoare + '">' + semn + parseFloat(c.suma).toLocaleString('ro-RO') + ' RON</td>'
      + '<td><span class="badge ' + badgeClasa + '">' + tipLabel + '</span></td>'
      + '<td><button class="btn btn-danger btn-sm" onclick="stergeCheltuiala(\'' + c.id + '\')" style="width:auto;padding:5px 10px"><i class="ti ti-trash"></i></button></td>'
      + '</tr>';
  }).join('');

  renderPaginare(totalPagini);
}

function renderPaginare(totalPagini) {
  renderPagination({
    containerId: 'cheltuieli-paginare',
    tableBodyId: 'tabel-cheltuieli',
    currentPage: state.cheltuieliPaginaCurenta,
    totalPages: totalPagini,
    onPageChange: schimbaPaginaCheltuieli
  });
}

export function schimbaPaginaCheltuieli(pagina) {
  state.cheltuieliPaginaCurenta = pagina;
  renderTabelCheltuieli(null, state.cheltuieliListaCurenta);
}

export function updateSumeContabilitate() {
  const totalCheltuieli = state.cheltuieliData.filter(c => c.tip === 'cheltuiala').reduce((s, c) => s + parseFloat(c.suma || 0), 0);
  const totalVenituri = state.cheltuieliData.filter(c => c.tip === 'venit').reduce((s, c) => s + parseFloat(c.suma || 0), 0);
  const sold = totalVenituri - totalCheltuieli;
  const cTotal = document.getElementById('c-total');
  const cIntrari = document.getElementById('c-intrari');
  const cSold = document.getElementById('c-sold');
  if (cTotal) cTotal.textContent = fmtRON(totalCheltuieli);
  if (cIntrari) cIntrari.textContent = fmtRON(totalVenituri);
  if (cSold) {
    cSold.textContent = fmtRON(sold);
    cSold.style.color = sold >= 0 ? 'var(--ai-green)' : 'var(--danger)';
  }
}

export async function adaugaCheltuiala() {
  const tip = document.getElementById('c-tip').value;
  const cat = document.getElementById('c-cat').value;
  const parc = document.getElementById('c-parcela').value;
  const suma = parseFloat(document.getElementById('c-suma').value) || 0;
  const data = document.getElementById('c-data').value;
  const desc = document.getElementById('c-desc').value.trim();
  if (!suma || !data) { showToast('Completați suma și data.', 'error'); return; }

  const payload = {
    user_id: state.currentUser.id,
    tip,
    categorie: cat,
    parcela: parc,
    suma,
    data,
    descriere: desc || null
  };

  setLoading('c-btn', true, '', 'Se salvează...');
  const res = await offlineWrite({ table: 'cheltuieli', op: 'insert', payload });
  setLoading('c-btn', false, 'ti-plus', 'Înregistrează');
  if (res.error) { showToast('Eroare: ' + res.error.message, 'error'); return; }

  document.getElementById('c-suma').value = '';
  document.getElementById('c-desc').value = '';

  if (res.offline) {
    state.cheltuieliData = [{ id: res.localId, ...payload, created_at: new Date().toISOString(), _offlinePending: true }, ...state.cheltuieliData];
    await cacheTableData('cheltuieli', state.currentUser.id, state.cheltuieliData);
    updateSumeContabilitate();
    renderCatBars();
    filtreazaCheltuieli();
    updateDashboard();
    showToast('Înregistrare salvată offline! Se va sincroniza automat la revenirea internetului.', 'info', 5000);
    return;
  }

  showToast('Înregistrare salvată!', 'success');
  await loadCheltuieli();
  updateDashboard();
}

export async function stergeCheltuiala(id) {
  const inreg = state.cheltuieliData.find(c => c.id === id);
  if (inreg && inreg.tip === 'venit' && inreg.categorie === 'Vanzare Recolta') {
    const confirmat = await modalConfirmare(
      'Sterge venit din recoltă',
      'Acest venit provine dintr-o recoltă înregistrată. Doriți să ștergeți doar înregistrarea contabilă?'
    );
    if (!confirmat) return;
  }
  showLoading(true);
  const res = await offlineWrite({ table: 'cheltuieli', op: 'delete', id });
  showLoading(false);
  if (res.error) { showToast('Eroare: ' + res.error.message, 'error'); return; }

  if (res.offline) {
    state.cheltuieliData = state.cheltuieliData.filter(c => c.id !== id);
    await cacheTableData('cheltuieli', state.currentUser.id, state.cheltuieliData);
    updateSumeContabilitate();
    renderCatBars();
    filtreazaCheltuieli();
    updateDashboard();
    showToast('Înregistrare ștearsă offline — se va sincroniza automat.', 'info');
    return;
  }

  showToast('Inregistrare stearsa.', 'info');
  await loadCheltuieli();
  filtreazaCheltuieli();
  updateDashboard();
}

export function filtreazaCheltuieli() {
  state.cheltuieliPaginaCurenta = 1;
  const f = document.getElementById('filter-cat').value;
  const fp = document.getElementById('filter-parcela-chelt')?.value || '';
  const per = parseInt(document.getElementById('filter-perioada')?.value || '', 10);
  let list = state.cheltuieliTipFilter
    ? state.cheltuieliData.filter(c => c.tip === state.cheltuieliTipFilter)
    : state.cheltuieliData;

  if (f) list = list.filter(c => c.categorie === f);
  if (fp) {
    const parcelaGasita = state.parceleData.find(p => p.id === fp);
    const numeParc = parcelaGasita ? parcelaGasita.nume : fp;
    list = list.filter(c => c.parcela === numeParc);
  }
  if (per) {
    const lim = new Date();
    lim.setHours(0, 0, 0, 0);
    lim.setDate(lim.getDate() - per);
    const dataDin = v => {
      const s = String(v || '');
      let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
      m = s.match(/^(\d{1,2})[.\/](\d{1,2})[.\/](\d{4})/); if (m) return new Date(+m[3], +m[2] - 1, +m[1]);
      const d = new Date(s);
      return isNaN(d) ? null : d;
    };
    list = list.filter(c => { const d = dataDin(c.data); return d && d >= lim; });
  }
  if (state.cheltuieliSortCol) {
    list = [...list].sort((a, b) => {
      if (state.cheltuieliSortCol === 'data') return (new Date(a.data) - new Date(b.data)) * state.cheltuieliSortDir;
      if (state.cheltuieliSortCol === 'suma') return (parseFloat(a.suma) - parseFloat(b.suma)) * state.cheltuieliSortDir;
      return 0;
    });
  }
  renderTabelCheltuieli(null, list);
}

export function filtreazaTipCheltuieli(tip) {
  state.cheltuieliTipFilter = tip;
  document.getElementById('filter-tip-toate').className = 'btn btn-sm ' + (!tip ? 'btn-primary' : 'btn-ghost');
  document.getElementById('filter-tip-chelt').className = 'btn btn-sm ' + (tip === 'cheltuiala' ? 'btn-danger' : 'btn-ghost');
  document.getElementById('filter-tip-venit').className = 'btn btn-sm ' + (tip === 'venit' ? 'btn-primary' : 'btn-ghost');
  filtreazaCheltuieli();
}

export function sorteazaCheltuieli(col) {
  if (state.cheltuieliSortCol === col) {
    state.cheltuieliSortDir *= -1;
  } else {
    state.cheltuieliSortCol = col;
    state.cheltuieliSortDir = 1;
  }
  document.getElementById('sort-data').textContent = col === 'data' ? (state.cheltuieliSortDir === 1 ? '↑' : '↓') : '↕';
  document.getElementById('sort-suma').textContent = col === 'suma' ? (state.cheltuieliSortDir === 1 ? '↑' : '↓') : '↕';
  filtreazaCheltuieli();
}

export function renderCatBars() {
  const catMap = {};
  state.cheltuieliData.filter(c => c.tip === 'cheltuiala').forEach(c => {
    catMap[c.categorie] = (catMap[c.categorie] || 0) + parseFloat(c.suma);
  });
  const cont = document.getElementById('cat-bars');
  if (!cont) return;
  if (!Object.keys(catMap).length) {
    cont.innerHTML = '<div style="color:var(--gray-400);font-size:13px;text-align:center;padding:20px">Nicio cheltuială.</div>';
    return;
  }
  const maxVal = Math.max(...Object.values(catMap));
  cont.innerHTML = Object.entries(catMap)
    .sort((a, b) => b[1] - a[1])
    .map(([c, v]) => `<div style="margin-bottom:10px"><div style="display:flex;justify-content:space-between;font-size:13px"><span>${escapeHTML(c)}</span><b>${fmtRON(v)}</b></div><div class="progress-bar"><div class="progress-fill" style="width:${Math.round(v / maxVal * 100)}%"></div></div></div>`)
    .join('');
}

export function autocompletezaSuprafataCalculator() {
  const sel = document.getElementById('calc-parcela');
  if (!sel || !sel.value) return;
  const parcela = state.parceleData.find(p => p.id === sel.value);
  if (!parcela) return;
  document.getElementById('calc-ha').value = parcela.suprafata_ha;
  calculeazaTotal();
}

export function calculeazaTotal() {
  const sup = parseFloat(document.getElementById('calc-ha').value) || 0;

  const samCant = parseFloat(document.getElementById('sam-cantitate').value) || 0;
  const samPret = parseFloat(document.getElementById('sam-pret').value) || 0;
  const costSam = samCant * samPret * sup;
  document.getElementById('sub-sam').textContent = fmtRON(costSam);

  const ingrCant = parseFloat(document.getElementById('ingr-cantitate').value) || 0;
  const ingrPret = parseFloat(document.getElementById('ingr-pret').value) || 0;
  const ingrUnitateEl = document.getElementById('ingr-unitate');
  const ingrUnitate = ingrUnitateEl ? ingrUnitateEl.value : 'kg';
  const costIngr = ingrUnitate === 'tona'
    ? ingrCant * ingrPret * sup
    : (ingrCant / 1000) * ingrPret * sup;
  document.getElementById('sub-ingr').textContent = fmtRON(costIngr);

  const motL = parseFloat(document.getElementById('mot-l').value) || 0;
  const motPret = parseFloat(document.getElementById('mot-pret').value) || 0;
  const costMot = motL * motPret * sup;
  document.getElementById('sub-mot').textContent = fmtRON(costMot);

  const pestPerHa = parseFloat(document.getElementById('pest-val').value) || 0;
  const costPest = pestPerHa * sup;
  const pestPreview = document.getElementById('pest-total-preview');
  if (pestPreview) pestPreview.textContent = fmtRON(costPest);
  document.getElementById('sub-diverse').textContent = fmtRON(costPest);

  const alt = parseFloat(document.getElementById('alt-val').value) || 0;
  const subAlt = document.getElementById('sub-alt');
  if (subAlt) subAlt.textContent = fmtRON(alt);

  const total = costSam + costIngr + costMot + costPest + alt;
  const totalEl = document.getElementById('total-estimat');
  if (totalEl) totalEl.textContent = fmtRON(total);

  const costHaEl = document.getElementById('calc-cost-ha');
  if (costHaEl) costHaEl.textContent = sup > 0 ? fmtRON(total / sup) + '/ha' : '—';
}

export async function adaugaDinCalculator() {
  const sup = parseFloat(document.getElementById('calc-ha').value) || 0;
  const pestPerHa = parseFloat(document.getElementById('pest-val').value) || 0;
  const alt = parseFloat(document.getElementById('alt-val').value) || 0;
  const samCant = parseFloat(document.getElementById('sam-cantitate').value) || 0;
  const samPret = parseFloat(document.getElementById('sam-pret').value) || 0;
  const ingrCant = parseFloat(document.getElementById('ingr-cantitate').value) || 0;
  const ingrPret = parseFloat(document.getElementById('ingr-pret').value) || 0;
  const motL = parseFloat(document.getElementById('mot-l').value) || 0;
  const motPret = parseFloat(document.getElementById('mot-pret').value) || 0;

  const calcParcelaOpt = document.getElementById('calc-parcela');
  const parcela = calcParcelaOpt.options[calcParcelaOpt.selectedIndex]?.text || 'Toate parcelele';
  const today = new Date().toISOString().split('T')[0];
  const rows = [];

  const costSam = sup * samCant * samPret;
  const costIngr = sup * (ingrCant / 1000) * ingrPret;
  const costMot = sup * motL * motPret;
  const pest = pestPerHa * sup;

  if (costSam > 0) rows.push({ user_id: state.currentUser.id, tip: 'cheltuiala', categorie: 'Seminte / Material Sadit', parcela, suma: costSam, data: today, descriere: 'Seminte: ' + sup + ' ha' });
  if (costIngr > 0) rows.push({ user_id: state.currentUser.id, tip: 'cheltuiala', categorie: 'Ingrasaminte', parcela, suma: costIngr, data: today, descriere: 'Ingrasaminte: ' + ingrCant + ' kg/ha x ' + sup + ' ha' });
  if (costMot > 0) rows.push({ user_id: state.currentUser.id, tip: 'cheltuiala', categorie: 'Combustibil', parcela, suma: costMot, data: today, descriere: 'Motorina: ' + sup + ' ha' });
  if (pest > 0) rows.push({ user_id: state.currentUser.id, tip: 'cheltuiala', categorie: 'Tratamente fitosanitare', parcela, suma: pest, data: today, descriere: 'Pesticide: ' + pestPerHa + ' RON/ha x ' + sup + ' ha' });
  if (alt > 0) rows.push({ user_id: state.currentUser.id, tip: 'cheltuiala', categorie: 'Altele', parcela, suma: alt, data: today, descriere: 'Alte cheltuieli' });

  if (!rows.length) { showToast('Completati cel putin o valoare in calculator.', 'error'); return; }
  setLoading('calc-adauga-btn', true, '', 'Se salveaza...');
  const res = await offlineWrite({ table: 'cheltuieli', op: 'insert', payload: rows });
  setLoading('calc-adauga-btn', false, 'ti-database-plus', 'Adauga la cheltuieli');
  if (res.error) { showToast('Eroare: ' + res.error.message, 'error'); return; }

  const total = rows.reduce((s, r) => s + r.suma, 0);
  ['sam-cantitate', 'sam-pret', 'ingr-cantitate', 'ingr-pret', 'mot-l', 'mot-pret', 'pest-val', 'alt-val'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  calculeazaTotal();

  if (res.offline) {
    const newRows = rows.map((r, idx) => ({
      id: res.localIds[idx],
      ...r,
      created_at: new Date().toISOString(),
      _offlinePending: true
    }));
    state.cheltuieliData = [...newRows, ...state.cheltuieliData];
    await cacheTableData('cheltuieli', state.currentUser.id, state.cheltuieliData);
    updateSumeContabilitate();
    renderCatBars();
    renderTabelCheltuieli(null);
    updateDashboard();
    showToast(rows.length + ' înregistrări salvate offline! Total: ' + fmtRON(total), 'info', 6000);
    return;
  }

  showToast(rows.length + ' inregistrari adaugate! Total: ' + fmtRON(total), 'success', 6000);
  await loadCheltuieli();
  updateDashboard();
}

function _dataDinText(t) {
  let m = String(t).match(/^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{4})/);
  if (m) return new Date(+m[3], +m[2] - 1, +m[1], 12);
  m = String(t).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? new Date(+m[1], +m[2] - 1, +m[3], 12) : null;
}

function _randuriContabilitate() {
  return (state.cheltuieliListaCurenta || []).map(c => ({
    data: fmtData(c.data),
    dataObj: _dataDinText(String(c.data || '')),
    categorie: c.categorie || '',
    parcela: c.parcela || '-',
    descriere: c.descriere || '-',
    suma: Math.abs(parseFloat(c.suma) || 0),
    tip: c.tip === 'venit' ? 'venit' : 'cheltuiala'
  }));
}

function _totaluriContabilitate(rows) {
  const venituri = rows.filter(r => r.tip === 'venit').reduce((s, r) => s + r.suma, 0);
  const cheltuieli = rows.filter(r => r.tip !== 'venit').reduce((s, r) => s + r.suma, 0);
  return { venituri, cheltuieli, profit: venituri - cheltuieli };
}

function _filtreContabilitate() {
  const sel = id => { const e = document.getElementById(id); return e && e.value ? e.options[e.selectedIndex].text : ''; };
  const t = state.cheltuieliTipFilter || '';
  const tip = t === 'cheltuiala' ? 'Doar cheltuieli' : t === 'venit' ? 'Doar venituri' : 'Venituri și cheltuieli';
  return [tip, sel('filter-parcela-chelt'), sel('filter-cat'), sel('filter-perioada')].filter(Boolean).join(' · ');
}

const _ron = n => n.toLocaleString('ro-RO', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' RON';

export function printContabilitate() {
  const rows = _randuriContabilitate();
  if (!rows.length) { showToast('Nu există înregistrări de printat.', 'info'); return; }
  const T = _totaluriContabilitate(rows);
  const azi = new Date().toLocaleDateString('ro-RO', { day: 'numeric', month: 'long', year: 'numeric' });
  const tr = rows.map(r => '<tr><td>' + escapeHTML(r.data) + '</td><td>' + (r.tip === 'venit' ? 'Venit' : 'Cheltuială') + '</td><td>' + escapeHTML(r.categorie) + '</td><td>' + escapeHTML(r.parcela) + '</td><td>' + escapeHTML(r.descriere)
    + '</td><td class="n ' + (r.tip === 'venit' ? 'v' : 'c') + '">' + (r.tip === 'venit' ? '+' : '−') + _ron(r.suma) + '</td></tr>').join('');

  const html = '<!doctype html><html lang="ro"><head><meta charset="utf-8"><title>Raport financiar</title><style>'
    + '@page{size:A4;margin:14mm}*{box-sizing:border-box}body{font-family:Arial,Helvetica,sans-serif;color:#111;font-size:11.5px;margin:0}'
    + 'h1{font-size:20px;margin:0 0 2px}.m{color:#555;margin-bottom:14px}.s{display:flex;gap:10px;margin-bottom:16px}'
    + '.b{flex:1;border:1.5px solid #bbb;border-radius:6px;padding:10px 12px}.b small{display:block;color:#555;font-size:11px}.b strong{font-size:16px}'
    + '.v{color:#0a6b30}.c{color:#b42318}table{width:100%;border-collapse:collapse}th{text-align:left;border-bottom:2px solid #111;padding:6px 6px;font-size:11px}'
    + 'td{border-bottom:1px solid #ddd;padding:6px}tr{page-break-inside:avoid}thead{display:table-header-group}.n{text-align:right;white-space:nowrap;font-weight:700}'
    + '.t td{border-top:2px solid #111;border-bottom:none;font-weight:700}</style></head><body>'
    + '<h1>Raport financiar · AIgriculture</h1><div class="m">Generat la ' + azi + (_filtreContabilitate() ? ' · Filtre: ' + escapeHTML(_filtreContabilitate()) : '') + '</div>'
    + '<div class="s"><div class="b"><small>Total venituri</small><strong class="v">' + _ron(T.venituri) + '</strong></div>'
    + '<div class="b"><small>Total cheltuieli</small><strong class="c">' + _ron(T.cheltuieli) + '</strong></div>'
    + '<div class="b"><small>Profit</small><strong class="' + (T.profit >= 0 ? 'v' : 'c') + '">' + _ron(T.profit) + '</strong></div></div>'
    + '<table><thead><tr><th>Data</th><th>Tip</th><th>Categorie</th><th>Parcela</th><th>Descriere</th><th class="n">Sumă</th></tr></thead><tbody>' + tr
    + '<tr class="t"><td colspan="5">Profit (venituri − cheltuieli)</td><td class="n ' + (T.profit >= 0 ? 'v' : 'c') + '">' + _ron(T.profit) + '</td></tr></tbody></table></body></html>';

  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(f);
  const d = f.contentWindow.document;
  d.open();
  d.write(html);
  d.close();
  setTimeout(() => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 1500); }, 300);
}

export function exportaPDF() {
  printContabilitate();
}

function _incarcaXLSX() {
  if (window.XLSX) return Promise.resolve(true);
  return new Promise(res => {
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
    s.onload = () => res(true);
    s.onerror = () => res(false);
    document.head.appendChild(s);
  });
}

function _descarcaFisier(blob, nume) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nume;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export async function exportaExcel() {
  const rows = _randuriContabilitate();
  if (!rows.length) { showToast('Nu există înregistrări de exportat.', 'info'); return; }
  const T = _totaluriContabilitate(rows);
  const n = rows.length;
  const nume = 'contabilitate_AIgriculture_' + new Date().toISOString().slice(0, 10);
  const ok = await _incarcaXLSX();

  if (!ok) {
    const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const num = v => v == null ? '' : String(v).replace('.', ',');
    const csv = ['Data;Tip;Categorie;Parcela;Descriere;Venit (RON);Cheltuiala (RON)']
      .concat(rows.map(r => [q(r.data), r.tip === 'venit' ? 'Venit' : 'Cheltuiala', q(r.categorie), q(r.parcela), q(r.descriere), r.tip === 'venit' ? num(r.suma) : '', r.tip === 'venit' ? '' : num(r.suma)].join(';')))
      .concat(['', 'Total venituri;;;;;' + num(T.venituri), 'Total cheltuieli;;;;;;' + num(T.cheltuieli), 'Profit;;;;;' + num(T.profit)])
      .join('\r\n');
    _descarcaFisier(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }), nume + '.csv');
    showToast('Biblioteca Excel nu s-a putut încărca. Am exportat CSV (se deschide în Excel).', 'info', 5000);
    return;
  }

  const XLSX = window.XLSX;
  const aoa = [['Data', 'Tip', 'Categorie', 'Parcela', 'Descriere', 'Venit (RON)', 'Cheltuială (RON)']];
  rows.forEach(r => aoa.push([
    r.dataObj || r.data,
    r.tip === 'venit' ? 'Venit' : 'Cheltuială',
    r.categorie,
    r.parcela,
    r.descriere,
    r.tip === 'venit' ? r.suma : null,
    r.tip === 'venit' ? null : r.suma
  ]));
  aoa.push(['Total', '', '', '', '', { t: 'n', v: T.venituri, f: 'SUM(F2:F' + (n + 1) + ')' }, { t: 'n', v: T.cheltuieli, f: 'SUM(G2:G' + (n + 1) + ')' }]);
  const ws = XLSX.utils.aoa_to_sheet(aoa, { cellDates: true });
  for (let i = 2; i <= n + 2; i++) {
    if (ws['A' + i] && ws['A' + i].t === 'd') ws['A' + i].z = 'dd.mm.yyyy';
    ['F', 'G'].forEach(c => { if (ws[c + i]) ws[c + i].z = '#,##0.00'; });
  }
  ws['!cols'] = [{ wch: 12 }, { wch: 12 }, { wch: 26 }, { wch: 20 }, { wch: 40 }, { wch: 16 }, { wch: 18 }];

  const rez = XLSX.utils.aoa_to_sheet([
    ['Raport financiar AIgriculture'],
    ['Generat la', new Date()],
    ['Filtre', _filtreContabilitate()],
    [],
    ['Total venituri (RON)', { t: 'n', v: T.venituri, f: 'Tranzactii!F' + (n + 2) }],
    ['Total cheltuieli (RON)', { t: 'n', v: T.cheltuieli, f: 'Tranzactii!G' + (n + 2) }],
    ['Profit (RON)', { t: 'n', v: T.profit, f: 'B5-B6' }]
  ], { cellDates: true });
  ['B5', 'B6', 'B7'].forEach(a => { rez[a].z = '#,##0.00'; });
  if (rez.B2) rez.B2.z = 'dd.mm.yyyy';
  rez['!cols'] = [{ wch: 26 }, { wch: 40 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, rez, 'Rezumat');
  XLSX.utils.book_append_sheet(wb, ws, 'Tranzactii');
  XLSX.writeFile(wb, nume + '.xlsx');
  showToast('Fișier Excel generat.', 'success');
}
