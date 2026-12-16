import { sb, getCuloareCultura } from '../config.js';
import { state } from '../state.js';
import { escapeHTML, showLoading, showToast, setLoading } from '../utils/dom.js';
import { fmtData, sezonCurent, anAgricolDinData } from '../utils/format.js';
import { offlineLoad, offlineWrite, cacheTableData } from '../utils/offline.js';
import { reincarcaParcelePeHartaFull } from './parcelMap.js';
import { renderRotatieAlerte, renderRotatieTabel } from './rotation.js';

export async function loadAniAgricoli() {
  if (!state.currentUser) return;
  const { data, error } = await offlineLoad('ani_agricoli', state.currentUser.id, () =>
    sb
      .from('ani_agricoli')
      .select('*')
      .eq('user_id', state.currentUser.id)
      .order('an_agricol', { ascending: false })
  );
  if (!error && data) {
    state.aniAgricoliData = data;
    renderCalTimeline();
    renderCalSumar();
    renderRotatieAlerte();
    renderRotatieTabel();
  }
  const anInitial = document.getElementById('harta-filter-an')?.value;
  reincarcaParcelePeHartaFull(anInitial && anInitial !== '' ? anInitial : null);
}

export function autocompletezaSuprafataCal() {
  const sel = document.getElementById('cal-parcela');
  if (!sel || !sel.value) return;
  const parcela = state.parceleData.find(p => p.id === sel.value);
  if (!parcela) return;
  const supEl = document.getElementById('cal-suprafata');
  if (supEl) supEl.value = parcela.suprafata_ha;
  calcCalProductie();
}

export function calcCalProductie() {
  const prod = parseFloat(document.getElementById('cal-productie').value) || 0;
  const sup = parseFloat(document.getElementById('cal-suprafata').value) || 0;
  const prev = document.getElementById('cal-tha-preview');
  if (prod > 0 && sup > 0 && prev) {
    prev.style.display = 'block';
    document.getElementById('cal-tha-val').textContent = (prod / sup).toFixed(2);
  } else if (prev) {
    prev.style.display = 'none';
  }
}

export async function salveazaAnAgricol() {
  const parcelaOpt = document.getElementById('cal-parcela');
  const parcelaNume = parcelaOpt.options[parcelaOpt.selectedIndex]?.text || '';
  const parcelaId = parcelaOpt.value;
  const prod = parseFloat(document.getElementById('cal-productie').value) || null;
  const sup = parseFloat(document.getElementById('cal-suprafata').value) || null;
  const tha = prod && sup ? parseFloat((prod / sup).toFixed(2)) : null;

  setLoading('cal-btn', true, '', 'Se salvează...');
  const editId = document.getElementById('cal-id-edit')?.value;
  const payload = {
    user_id: state.currentUser.id,
    parcela_id: parcelaId || null,
    parcela_nume: parcelaNume,
    an_agricol: document.getElementById('cal-an').value,
    cultura: document.getElementById('cal-cultura').value,
    status: document.getElementById('cal-status').value,
    data_semanat: document.getElementById('cal-semanat').value || null,
    data_recolta: document.getElementById('cal-recolta').value || null,
    productie_tone: prod,
    suprafata_ha: sup,
    productie_tha: tha,
    note: document.getElementById('cal-note').value.trim() || null
  };

  const res = await offlineWrite({
    table: 'ani_agricoli',
    op: editId ? 'update' : 'insert',
    payload,
    id: editId || null
  });

  setLoading('cal-btn', false, 'ti-plus', 'Salvează');
  if (res.error) { showToast('Eroare: ' + res.error.message, 'error'); return; }

  const calIdEl = document.getElementById('cal-id-edit');
  if (calIdEl) calIdEl.value = '';
  document.getElementById('cal-form-title').textContent = 'Inregistrare manuala an agricol';
  document.getElementById('cal-btn').innerHTML = '<i class="ti ti-plus"></i> Salveaza';
  ['cal-productie', 'cal-suprafata', 'cal-note'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  document.getElementById('cal-semanat').value = '';
  document.getElementById('cal-recolta').value = '';
  document.getElementById('cal-tha-preview').style.display = 'none';

  if (res.offline) {
    if (editId) {
      state.aniAgricoliData = state.aniAgricoliData.map(a => a.id === editId ? { ...a, ...payload, _offlinePending: true } : a);
    } else {
      state.aniAgricoliData = [{ id: res.localId, ...payload, _offlinePending: true }, ...state.aniAgricoliData];
    }
    await cacheTableData('ani_agricoli', state.currentUser.id, state.aniAgricoliData);
    renderCalTimeline();
    renderCalSumar();
    renderRotatieAlerte();
    renderRotatieTabel();
    showToast('An agricol salvat offline! Se va sincroniza automat la revenirea internetului.', 'info', 5000);
    return;
  }

  showToast('An agricol salvat!', 'success');
  await loadAniAgricoli();
}

export async function stergeAnAgricol(id) {
  showLoading(true);
  const res = await offlineWrite({ table: 'ani_agricoli', op: 'delete', id });
  showLoading(false);
  if (res.error) { showToast('Eroare: ' + res.error.message, 'error'); return; }
  if (res.offline) {
    state.aniAgricoliData = state.aniAgricoliData.filter(a => a.id !== id);
    await cacheTableData('ani_agricoli', state.currentUser.id, state.aniAgricoliData);
    renderCalTimeline();
    renderCalSumar();
    renderRotatieAlerte();
    renderRotatieTabel();
    showToast('An agricol șters offline — se va sincroniza automat.', 'info');
    return;
  }
  showToast('An agricol sters.', 'info');
  await loadAniAgricoli();
}

export function editeazaAnAgricol(id) {
  const a = state.aniAgricoliData.find(x => x.id === id);
  if (!a) return;

  deschideModalAdaugaCal();
  document.getElementById('cal-id-edit').value = id;
  document.getElementById('cal-form-title').textContent = 'Editeaza an agricol';
  document.getElementById('cal-btn').innerHTML = '<i class="ti ti-device-floppy"></i> Salveaza modificarile';

  document.getElementById('cal-an').value = a.an_agricol || '';
  const calParc = document.getElementById('cal-parcela');
  if (calParc) calParc.value = a.parcela_id || '';
  document.getElementById('cal-cultura').value = a.cultura || '';
  document.getElementById('cal-status').value = a.status || 'planificat';
  document.getElementById('cal-semanat').value = a.data_semanat || '';
  document.getElementById('cal-recolta').value = a.data_recolta || '';
  document.getElementById('cal-productie').value = a.productie_tone || '';
  document.getElementById('cal-suprafata').value = a.suprafata_ha || '';
  document.getElementById('cal-note').value = a.note || '';
  if (a.productie_tone && a.suprafata_ha) calcCalProductie();
}

export function filtreazaCalendar() {
  renderCalTimeline();
  renderCalSumar();
}

function inInterval(data, dataStart, dataEnd) {
  if (!data) return false;
  const d = new Date(data);
  return d >= dataStart && d <= dataEnd;
}

export function renderCalTimeline() {
  const cont = document.getElementById('cal-timeline');
  if (!cont) return;
  const fa = document.getElementById('cal-filter-an')?.value;
  const fp = document.getElementById('cal-filter-parcela')?.value;

  const aniDetectati = new Set();
  [...state.parceleData, ...state.lucrariData, ...state.recolteData, ...state.fitosanitarData].forEach(item => {
    const data = item.data_semanat || item.data_lucrare || item.data_recolta || item.data_aplicare;
    const anAgr = anAgricolDinData(data);
    if (anAgr) aniDetectati.add(anAgr);
  });

  state.aniAgricoliData.forEach(x => { if (x.an_agricol) aniDetectati.add(x.an_agricol); });
  aniDetectati.add(sezonCurent());

  let ani = [...aniDetectati].sort((a, b) => b.localeCompare(a));
  const toateAnii = [...ani];
  if (!state.calendarExtins) ani = ani.slice(0, 1);
  if (fa) ani = ani.filter(a => a === fa);

  if (!ani.length) {
    cont.innerHTML = '<div style="color:var(--gray-400);font-size:13px;text-align:center;padding:24px">Nicio activitate inregistrata.</div>';
    return;
  }

  const statusColors = { planificat: 'badge-wheat', in_desfasurare: 'badge-blue', finalizat: 'badge-green' };
  const statusLabels = { planificat: 'Planificat', in_desfasurare: 'In desfasurare', finalizat: 'Finalizat' };

  const rezultat = ani.map(an => {
    const parti = an.split('-');
    const dataStart = new Date(parseInt(parti[0], 10), 9, 1);
    const dataEnd = new Date(parseInt(parti[1], 10), 8, 30);

    const parceleActive = state.parceleData.filter(p =>
      inInterval(p.data_semanat, dataStart, dataEnd) ||
      state.recolteData.some(r => r.parcela_id === p.id && inInterval(r.data_recolta, dataStart, dataEnd))
    );

    const manuale = state.aniAgricoliData.filter(x => x.an_agricol === an);
    const toateParcele = new Map();
    parceleActive.forEach(p => toateParcele.set(p.id, { sursa: 'parcela', parcela: p }));
    manuale.forEach(m => { if (!toateParcele.has(m.parcela_id)) toateParcele.set(m.id, { sursa: 'manual', manual: m }); });

    let filtrate = [...toateParcele.values()];
    if (fp) {
      const parcelaGasita = state.parceleData.find(p => p.id === fp);
      const numeParc = parcelaGasita ? parcelaGasita.nume : fp;
      filtrate = filtrate.filter(x => {
        const n = x.sursa === 'parcela' ? x.parcela.nume : x.manual.parcela_nume;
        return n === numeParc;
      });
    }

    if (!filtrate.length) return '';

    const carduriHTML = filtrate.map(item => {
      let nume, cultura, col, statusKey, manualItem = null;
      let lucrariParc = [], recolteParc = [], tratamenteParc = [];

      if (item.sursa === 'parcela') {
        const p = item.parcela;
        nume = p.nume;
        cultura = p.cultura;
        col = getCuloareCultura(cultura, '#6b7280');
        lucrariParc = state.lucrariData.filter(l => l.parcela_id === p.id && inInterval(l.data_lucrare, dataStart, dataEnd));
        recolteParc = state.recolteData.filter(r => r.parcela_id === p.id && inInterval(r.data_recolta, dataStart, dataEnd));
        tratamenteParc = state.fitosanitarData.filter(f => f.parcela_id === p.id && inInterval(f.data_aplicare, dataStart, dataEnd));
        statusKey = recolteParc.length > 0 ? 'finalizat' : lucrariParc.length > 0 ? 'in_desfasurare' : 'planificat';
      } else {
        manualItem = item.manual;
        nume = manualItem.parcela_nume || '-';
        cultura = manualItem.cultura;
        col = getCuloareCultura(cultura, '#6b7280');
        statusKey = manualItem.status || 'planificat';
        lucrariParc = state.lucrariData.filter(l => l.parcela_nume === nume && inInterval(l.data_lucrare, dataStart, dataEnd));
        recolteParc = state.recolteData.filter(r => r.parcela_nume === nume && inInterval(r.data_recolta, dataStart, dataEnd));
        tratamenteParc = state.fitosanitarData.filter(f => f.parcela_nume === nume && inInterval(f.data_aplicare, dataStart, dataEnd));
      }

      const totalTone = recolteParc.reduce((s, r) => s + parseFloat(r.cantitate_tone || 0), 0);
      const totalHa = recolteParc.reduce((s, r) => s + parseFloat(r.suprafata_ha || 0), 0);
      const randament = totalHa > 0 ? (totalTone / totalHa).toFixed(2) : null;
      const manualTone = manualItem?.productie_tone;
      const manualTha = manualItem?.productie_tha;

      const productieText = totalTone > 0 ? totalTone.toFixed(1) + ' t' : (manualTone ? manualTone + ' t' : '—');
      const randamentText = randament ? randament + ' t/ha' : (manualTha ? manualTha + ' t/ha' : '—');

      const actLucrari = lucrariParc.length > 0 ? '<span style="background:#dcfce7;color:#15803d;padding:3px 9px;border-radius:6px;font-size:11px;font-weight:600"><i class="ti ti-tractor"></i> ' + lucrariParc.length + ' lucrari</span>' : '';
      const actTratamente = tratamenteParc.length > 0 ? '<span style="background:#fef9c3;color:#a16207;padding:3px 9px;border-radius:6px;font-size:11px;font-weight:600"><i class="ti ti-flask"></i> ' + tratamenteParc.length + ' tratamente</span>' : '';
      const actRecolte = recolteParc.length > 0 ? '<span style="background:#dbeafe;color:#1d4ed8;padding:3px 9px;border-radius:6px;font-size:11px;font-weight:600"><i class="ti ti-grain"></i> ' + recolteParc.length + ' recolte</span>' : '';
      const actGoale = (!actLucrari && !actTratamente && !actRecolte) ? '<span style="color:var(--gray-400);font-size:11px">Nicio activitate</span>' : '';

      const btnEdit = item.sursa === 'manual'
        ? '<button class="btn btn-ghost btn-sm" onclick="event.stopPropagation();editeazaAnAgricol(\'' + manualItem.id + '\')" style="width:auto;padding:4px 10px;margin-top:10px;margin-right:6px"><i class="ti ti-edit"></i> Editeaza</button>'
        : '';
      const btnDelete = item.sursa === 'manual'
        ? '<button class="btn btn-danger btn-sm" onclick="event.stopPropagation();stergeAnAgricol(\'' + manualItem.id + '\')" style="width:auto;padding:4px 10px;margin-top:10px"><i class="ti ti-trash"></i> Sterge</button>'
        : '';

      return '<div style="background:var(--white);border:1px solid var(--gray-200);border-radius:12px;padding:15px;border-top:3px solid ' + col + ';box-shadow:var(--shadow-xs);transition:all 0.2s;cursor:pointer" onclick="arataTimelineParcela(\'' + escapeHTML(nume).replace(/'/g, "\\'") + '\',\'' + an + '\')" onmouseover="this.style.transform=\'translateY(-2px)\';this.style.boxShadow=\'var(--shadow-md)\'" onmouseout="this.style.transform=\'\';this.style.boxShadow=\'var(--shadow-xs)\'">' +
        '<div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:10px">' +
        '<div><div style="font-weight:700;font-size:14px;color:var(--ai-green)">' + escapeHTML(nume) + ' <i class="ti ti-timeline" style="font-size:12px"></i></div>' +
        '<div style="font-size:12px;color:var(--gray-500);margin-top:2px">' + escapeHTML(cultura) + '</div></div>' +
        '<span class="badge ' + statusColors[statusKey] + '">' + statusLabels[statusKey] + '</span>' +
        '</div>' +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px">' +
        '<div style="background:var(--gray-50);border-radius:8px;padding:8px;text-align:center"><div style="font-size:10px;color:var(--gray-400);text-transform:uppercase;font-weight:700">Productie</div><div style="font-weight:700;font-size:14px;color:var(--soil)">' + productieText + '</div></div>' +
        '<div style="background:var(--gray-50);border-radius:8px;padding:8px;text-align:center"><div style="font-size:10px;color:var(--gray-400);text-transform:uppercase;font-weight:700">Randament</div><div style="font-weight:700;font-size:14px;color:var(--ai-green)">' + randamentText + '</div></div>' +
        '</div>' +
        '<div style="font-size:11px;font-weight:700;color:var(--gray-400);text-transform:uppercase;letter-spacing:0.5px;margin-bottom:6px">Activitati</div>' +
        '<div style="display:flex;flex-wrap:wrap;gap:5px">' + actLucrari + actTratamente + actRecolte + actGoale + '</div>' +
        btnEdit + btnDelete +
        '</div>';
    }).join('');

    if (!carduriHTML.trim()) return '';
    return '<div style="margin-bottom:28px">' +
      '<div style="display:flex;align-items:center;gap:12px;margin-bottom:14px">' +
      '<div style="background:var(--grad-earth);color:#fff;padding:6px 18px;border-radius:20px;font-size:13px;font-weight:700">' + an + '</div>' +
      '<div style="height:1px;flex:1;background:var(--gray-200)"></div>' +
      '<div style="font-size:12px;color:var(--gray-400);font-weight:600">' + filtrate.length + ' parcele</div>' +
      '</div>' +
      '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:12px">' +
      carduriHTML +
      '</div></div>';
  }).filter(Boolean).join('');

  cont.innerHTML = rezultat || '<div style="color:var(--gray-400);font-size:13px;text-align:center;padding:24px">Nicio activitate inregistrata.</div>';

  if (toateAnii.length > 1) {
    cont.innerHTML += '<div style="text-align:center;margin-top:16px">'
      + '<button class="btn btn-ghost" id="btn-toggle-cal-extins" style="width:auto;padding:10px 24px">'
      + (state.calendarExtins
        ? '<i class="ti ti-chevron-up"></i> Restrânge'
        : '<i class="ti ti-chevron-down"></i> Vezi toti anii (' + toateAnii.length + ')')
      + '</button></div>';
    document.getElementById('btn-toggle-cal-extins')?.addEventListener('click', () => {
      state.calendarExtins = !state.calendarExtins;
      renderCalTimeline();
    });
  }
}

export function arataTimelineParcela(nume, an) {
  const [anStart, anEnd] = an.split('-').map(Number);
  const dataStart = new Date(anStart, 9, 1);
  const dataEnd = new Date(anEnd, 8, 30);

  const evenimente = [];

  state.lucrariData.filter(l => l.parcela_nume === nume && inInterval(l.data_lucrare, dataStart, dataEnd)).forEach(l => {
    evenimente.push({
      data: l.data_lucrare,
      tip: 'lucrare',
      titlu: l.tip_lucrare,
      detalii: [
        l.utilaj ? 'Utilaj: ' + l.utilaj : null,
        l.operator ? 'Operator: ' + l.operator : null,
        l.durata_ore ? 'Durata: ' + l.durata_ore + ' h' : null,
        l.observatii ? 'Note: ' + l.observatii : null
      ].filter(Boolean)
    });
  });

  state.fitosanitarData.filter(f => f.parcela_nume === nume && inInterval(f.data_aplicare, dataStart, dataEnd)).forEach(f => {
    evenimente.push({
      data: f.data_aplicare,
      tip: 'tratament',
      titlu: f.tip_tratament + ': ' + f.produs,
      detalii: [
        f.substanta_activa ? 'Substanta: ' + f.substanta_activa : null,
        f.doza_ha ? 'Doza: ' + f.doza_ha : null,
        f.suprafata_tratata_ha ? 'Suprafata: ' + f.suprafata_tratata_ha + ' ha' : null,
        f.operator ? 'Operator: ' + f.operator : null,
        f.conditii_meteo ? 'Meteo: ' + f.conditii_meteo : null
      ].filter(Boolean)
    });
  });

  state.recolteData.filter(r => r.parcela_nume === nume && inInterval(r.data_recolta, dataStart, dataEnd)).forEach(r => {
    evenimente.push({
      data: r.data_recolta,
      tip: 'recolta',
      titlu: 'Recoltare ' + r.cultura,
      detalii: [
        r.cantitate_tone ? 'Productie: ' + r.cantitate_tone + ' t' : null,
        r.randament_tha ? 'Randament: ' + parseFloat(r.randament_tha).toFixed(2) + ' t/ha' : null,
        r.pret_vanzare_ron_tona ? 'Pret: ' + r.pret_vanzare_ron_tona + ' RON/t' : null,
        r.cumparator ? 'Cumparator: ' + r.cumparator : null,
        r.calitate ? 'Calitate: ' + r.calitate : null
      ].filter(Boolean)
    });
  });

  evenimente.sort((a, b) => new Date(a.data) - new Date(b.data));

  const tipConfig = {
    lucrare: { culoare: '#16a34a', bg: '#dcfce7', icon: 'ti-tractor', label: 'Lucrare' },
    tratament: { culoare: '#d97706', bg: '#fef9c3', icon: 'ti-flask', label: 'Tratament' },
    recolta: { culoare: '#2563eb', bg: '#dbeafe', icon: 'ti-grain', label: 'Recolta' }
  };

  const modal = document.createElement('div');
  modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.65);backdrop-filter:blur(6px);z-index:9999;display:flex;align-items:center;justify-content:center;padding:20px';
  modal.innerHTML = '<div style="background:var(--white);border-radius:20px;width:100%;max-width:560px;max-height:85vh;overflow:hidden;box-shadow:0 24px 64px rgba(0,0,0,0.3);display:flex;flex-direction:column">'
    + '<div style="padding:20px 24px;border-bottom:1px solid var(--gray-200);display:flex;justify-content:space-between;align-items:center;background:var(--gray-50)">'
    + '<div>'
    + '<div style="font-family:\'Lora\',serif;font-size:18px;font-weight:600;color:var(--soil)">' + escapeHTML(nume) + '</div>'
    + '<div style="font-size:13px;color:var(--gray-500);margin-top:2px;font-weight:600">An agricol ' + an + ' · ' + evenimente.length + ' interventii</div>'
    + '</div>'
    + '<button onclick="this.closest(\'[style*=fixed]\').remove()" style="background:none;border:none;font-size:24px;cursor:pointer;color:var(--gray-400);padding:4px 8px;border-radius:8px;transition:all 0.2s" onmouseover="this.style.background=\'var(--danger-light)\';this.style.color=\'var(--danger)\'" onmouseout="this.style.background=\'none\';this.style.color=\'var(--gray-400)\'">×</button>'
    + '</div>'
    + '<div style="padding:24px;overflow-y:auto;flex:1">'
    + (evenimente.length === 0
      ? '<div style="text-align:center;padding:40px;color:var(--gray-400)"><i class="ti ti-calendar-off" style="font-size:36px;display:block;margin-bottom:10px"></i>Nicio interventie inregistrata pentru acest an.</div>'
      : '<div style="position:relative">'
      + '<div style="position:absolute;left:19px;top:0;bottom:0;width:2px;background:var(--gray-200);border-radius:1px"></div>'
      + evenimente.map((ev, i) => {
        const cfg = tipConfig[ev.tip] || tipConfig.lucrare;
        return '<div style="display:flex;gap:16px;margin-bottom:' + (i < evenimente.length - 1 ? '20px' : '0') + ';position:relative">'
          + '<div style="width:40px;height:40px;border-radius:50%;background:' + cfg.bg + ';border:2px solid ' + cfg.culoare + ';display:flex;align-items:center;justify-content:center;flex-shrink:0;z-index:1">'
          + '<i class="ti ' + cfg.icon + '" style="font-size:16px;color:' + cfg.culoare + '"></i>'
          + '</div>'
          + '<div style="flex:1;background:var(--gray-50);border:1px solid var(--gray-200);border-radius:12px;padding:12px 14px;margin-top:4px">'
          + '<div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:4px">'
          + '<div style="font-weight:700;font-size:13px;color:var(--soil)">' + escapeHTML(ev.titlu) + '</div>'
          + '<span style="font-size:11px;font-weight:600;color:' + cfg.culoare + ';background:' + cfg.bg + ';padding:2px 8px;border-radius:10px">' + fmtData(ev.data) + '</span>'
          + '</div>'
          + (ev.detalii.length ? '<div style="margin-top:6px;display:flex;flex-wrap:wrap;gap:5px">'
            + ev.detalii.map(d => '<span style="font-size:11px;color:var(--gray-500);background:var(--white);border:1px solid var(--gray-200);padding:2px 8px;border-radius:6px;font-weight:500">' + escapeHTML(d) + '</span>').join('')
            + '</div>' : '')
          + '</div>'
          + '</div>';
      }).join('')
      + '</div>')
    + '</div>'
    + '<div style="padding:14px 24px;border-top:1px solid var(--gray-200);background:var(--gray-50);display:flex;justify-content:space-between;align-items:center">'
    + '<div style="display:flex;gap:10px">'
    + '<span style="font-size:11px;font-weight:600;color:#15803d;background:#dcfce7;padding:3px 9px;border-radius:6px"><i class="ti ti-tractor"></i> ' + state.lucrariData.filter(l => l.parcela_nume === nume && inInterval(l.data_lucrare, dataStart, dataEnd)).length + ' lucrari</span>'
    + '<span style="font-size:11px;font-weight:600;color:#a16207;background:#fef9c3;padding:3px 9px;border-radius:6px"><i class="ti ti-flask"></i> ' + state.fitosanitarData.filter(f => f.parcela_nume === nume && inInterval(f.data_aplicare, dataStart, dataEnd)).length + ' tratamente</span>'
    + '<span style="font-size:11px;font-weight:600;color:#1d4ed8;background:#dbeafe;padding:3px 9px;border-radius:6px"><i class="ti ti-grain"></i> ' + state.recolteData.filter(r => r.parcela_nume === nume && inInterval(r.data_recolta, dataStart, dataEnd)).length + ' recolte</span>'
    + '</div>'
    + '<button onclick="this.closest(\'[style*=fixed]\').remove()" style="background:var(--grad-green);color:#fff;border:none;padding:8px 18px;border-radius:8px;font-size:13px;font-weight:700;cursor:pointer;font-family:\'Plus Jakarta Sans\',sans-serif">Inchide</button>'
    + '</div>'
    + '</div>';

  document.body.appendChild(modal);
  modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });
}

export function renderCalSumar() {
  const cont = document.getElementById('cal-sumar');
  if (!cont) return;
  const aniMap = {};

  state.recolteData.forEach(r => {
    const anAgricol = anAgricolDinData(r.data_recolta);
    if (!anAgricol) return;
    if (!aniMap[anAgricol]) aniMap[anAgricol] = { tone: 0, parcele: new Set(), lucrari: 0 };
    aniMap[anAgricol].tone += parseFloat(r.cantitate_tone || 0);
    if (r.parcela_nume) aniMap[anAgricol].parcele.add(r.parcela_nume);
  });

  state.lucrariData.forEach(l => {
    const anAgricol = anAgricolDinData(l.data_lucrare);
    if (!anAgricol) return;
    if (!aniMap[anAgricol]) aniMap[anAgricol] = { tone: 0, parcele: new Set(), lucrari: 0 };
    aniMap[anAgricol].lucrari++;
    if (l.parcela_nume) aniMap[anAgricol].parcele.add(l.parcela_nume);
  });

  const ani = Object.keys(aniMap).sort((a, b) => b.localeCompare(a));
  if (!ani.length) {
    cont.innerHTML = '<div style="color:var(--gray-400);font-size:13px;text-align:center;padding:20px">Nicio activitate inregistrata.</div>';
    return;
  }

  cont.innerHTML = ani.slice(0, 4).map(an => {
    const d = aniMap[an];
    return '<div style="background:var(--gray-50);border-radius:10px;padding:12px;margin-bottom:10px;border-left:3px solid var(--ai-green)">'
      + '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">'
      + '<div style="font-weight:700;font-size:14px">' + an + '</div>'
      + '<span class="badge badge-green">' + d.parcele.size + ' parcele</span>'
      + '</div>'
      + '<div style="font-size:12px;color:var(--gray-500)">'
      + (d.tone > 0 ? '<span style="color:var(--ai-green);font-weight:700">' + d.tone.toFixed(1) + ' t</span> recoltate · ' : '')
      + d.lucrari + ' lucrari efectuate'
      + '</div></div>';
  }).join('');
}

export function deschideModalAdaugaCal() {
  document.getElementById('modal-cal-adauga').style.display = 'flex';
}

export function deschideModalSumarCal() {
  renderCalSumar();
  document.getElementById('modal-cal-sumar').style.display = 'flex';
}

export function adaugaCulturaAutomata(parcelaId, an) {
  const parcela = state.parceleData.find(p => p.id === parcelaId);
  if (!parcela) return;
  deschideModalAdaugaCal();
  document.getElementById('cal-an').value = an;
  const calParc = document.getElementById('cal-parcela');
  if (calParc) calParc.value = parcelaId;
  document.getElementById('cal-suprafata').value = parcela.suprafata_ha || '';
  document.getElementById('cal-form-title').textContent = 'Adauga cultura — ' + parcela.nume;
}
