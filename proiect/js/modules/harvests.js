import { sb, getCuloareCultura } from '../config.js';
import { state } from '../state.js';
import { escapeHTML, showLoading, showToast, setLoading, modalConfirmare, modalOptiuni } from '../utils/dom.js';
import { fmtRON } from '../utils/format.js';
import { offlineLoad, offlineWrite, cacheTableData } from '../utils/offline.js';
import { loadCheltuieli, updateSumeContabilitate, renderCatBars, renderTabelCheltuieli } from './accounting.js';
import { updateDashboard } from './dashboard.js';
import { renderRotatieAlerte, renderRotatieTabel } from './rotation.js';

export async function loadRecolte() {
  if (!state.currentUser) return;
  const { data, error } = await offlineLoad('recolte', state.currentUser.id, () =>
    sb
      .from('recolte')
      .select('*')
      .eq('user_id', state.currentUser.id)
      .order('data_recolta', { ascending: false })
  );
  if (!error && data) {
    state.recolteData = data;
    renderTabelRecolte();
    renderRecGrafic();
    updateRecStat();
    renderRotatieAlerte();
    renderRotatieTabel();
  }
}

export function autocompletezaSuprafataRecolta() {
  const sel = document.getElementById('rec-parcela');
  const parcelaId = sel?.value;
  if (!parcelaId) return;
  const parcela = state.parceleData.find(p => p.id === parcelaId);
  if (!parcela) return;
  document.getElementById('rec-suprafata').value = parcela.suprafata_ha;
  document.getElementById('rec-cultura').value = parcela.cultura;
  calcTotalDinRandament();
  calcRandament();
}

export function calcRandament() {
  const cant = parseFloat(document.getElementById('rec-cantitate').value) || 0;
  const sup = parseFloat(document.getElementById('rec-suprafata').value) || 0;
  const pr = document.getElementById('rec-randament-preview');
  if (cant > 0 && sup > 0 && pr) {
    pr.style.display = 'block';
    document.getElementById('rec-rand-val').textContent = (cant / sup).toFixed(2);
  }
  calcVenitRecolta();
}

export function calcTotalDinRandament() {
  const randament = parseFloat(document.getElementById('rec-randament-input').value) || 0;
  const sup = parseFloat(document.getElementById('rec-suprafata').value) || 0;
  const total = randament * sup;
  const preview = document.getElementById('rec-total-preview');
  const totalVal = document.getElementById('rec-total-val');
  const cantInput = document.getElementById('rec-cantitate');
  if (randament > 0 && sup > 0) {
    preview.style.display = 'block';
    totalVal.textContent = total.toFixed(2);
    cantInput.value = total.toFixed(2);
  } else {
    preview.style.display = 'none';
    cantInput.value = '';
  }
  calcVenitRecolta();
}

export function calcVenitRecolta() {
  const cant = parseFloat(document.getElementById('rec-cantitate').value) || 0;
  const pret = parseFloat(document.getElementById('rec-pret').value) || 0;
  const pv = document.getElementById('rec-venit-preview');
  if (cant > 0 && pret > 0 && pv) {
    pv.style.display = 'block';
    document.getElementById('rec-venit-val').textContent = (cant * pret).toLocaleString('ro-RO') + ' RON';
  } else if (pv) {
    pv.style.display = 'none';
  }
}

function buildRecoltaCheltDescriere(cultura, sezon, cant, pretVanzare) {
  return 'Vanzare ' + cultura + ' sezon ' + sezon + ' · ' + cant + ' t x ' + pretVanzare + ' RON/t';
}

function findLinkedCheltuiala(recolta) {
  if (!recolta) return null;
  const venituriRecolta = state.cheltuieliData.filter(
    c => c.tip === 'venit' && c.categorie === 'Vanzare Recolta'
  );
  if (!venituriRecolta.length) return null;

  if (recolta.pret_vanzare_ron_tona && recolta.cantitate_tone) {
    const exactDesc = buildRecoltaCheltDescriere(
      recolta.cultura,
      recolta.sezon,
      recolta.cantitate_tone,
      recolta.pret_vanzare_ron_tona
    );
    const exact = venituriRecolta.find(
      c => c.descriere === exactDesc && (!recolta.parcela_nume || c.parcela === recolta.parcela_nume)
    );
    if (exact) return exact;
  }

  return venituriRecolta.find(c => {
    const desc = String(c.descriere || '');
    const matchText = desc.includes('sezon ' + recolta.sezon) && desc.includes(recolta.cultura);
    const matchParcela = !recolta.parcela_nume || c.parcela === recolta.parcela_nume;
    const matchSuma = !recolta.venit_total || Math.abs(parseFloat(c.suma || 0) - parseFloat(recolta.venit_total)) < 0.05;
    return matchText && matchParcela && matchSuma;
  }) || null;
}

export async function salveazaRecolta() {
  const editId = document.getElementById('rec-id-edit')?.value;
  const oldRecolta = editId ? state.recolteData.find(r => String(r.id) === String(editId)) : null;
  const parcelaOpt = document.getElementById('rec-parcela');
  const parcelaId = parcelaOpt.value;
  const parcelaNume = parcelaOpt.options[parcelaOpt.selectedIndex]?.text || '';
  const cant = parseFloat(document.getElementById('rec-cantitate').value) || 0;
  const sup = parseFloat(document.getElementById('rec-suprafata').value) || 0;
  if (!cant || !sup) { showToast('Completați cantitatea și suprafața.', 'error'); return; }

  setLoading('rec-btn', true, '', 'Se salvează...');
  const pretVanzare = parseFloat(document.getElementById('rec-pret').value) || 0;
  const venitTotal = pretVanzare > 0 ? pretVanzare * cant : 0;
  const cultura = document.getElementById('rec-cultura').value;
  const sezon = document.getElementById('rec-sezon').value;
  const dataRecolta = document.getElementById('rec-data').value || null;

  const payload = {
    user_id: state.currentUser.id,
    parcela_id: parcelaId || null,
    parcela_nume: parcelaNume,
    cultura,
    sezon,
    cantitate_tone: cant,
    suprafata_ha: sup,
    pret_vanzare_ron_tona: pretVanzare || null,
    calitate: document.getElementById('rec-calitate').value,
    cumparator: document.getElementById('rec-cumparator').value.trim() || null,
    data_recolta: dataRecolta,
    observatii: document.getElementById('rec-obs').value.trim() || null,
    venit_total: venitTotal > 0 ? venitTotal : null
  };

  const res = await offlineWrite({
    table: 'recolte',
    op: editId ? 'update' : 'insert',
    payload,
    id: editId || null
  });

  setLoading('rec-btn', false, 'ti-plus', 'Salvează recoltă');
  if (res.error) { showToast('Eroare: ' + res.error.message, 'error'); return; }

  let cheltOffline = false;
  const linked = oldRecolta ? findLinkedCheltuiala(oldRecolta) : null;

  if (pretVanzare > 0 && cant > 0) {
    const descriere = buildRecoltaCheltDescriere(cultura, sezon, cant, pretVanzare);
    const dataChelt = dataRecolta || new Date().toISOString().split('T')[0];
    const cheltPayload = {
      user_id: state.currentUser.id,
      tip: 'venit',
      categorie: 'Vanzare Recolta',
      parcela: parcelaNume,
      suma: venitTotal,
      data: dataChelt,
      descriere
    };

    if (linked) {
      const cRes = await offlineWrite({
        table: 'cheltuieli',
        op: 'update',
        payload: { suma: venitTotal, descriere, data: dataChelt, parcela: parcelaNume },
        id: linked.id
      });
      if (cRes.offline) {
        cheltOffline = true;
        state.cheltuieliData = state.cheltuieliData.map(c =>
          c.id === linked.id ? { ...c, suma: venitTotal, descriere, data: dataChelt, parcela: parcelaNume } : c
        );
      }
    } else {
      const cRes = await offlineWrite({ table: 'cheltuieli', op: 'insert', payload: cheltPayload });
      if (cRes.offline) {
        cheltOffline = true;
        state.cheltuieliData = [{ id: cRes.localId, ...cheltPayload, created_at: new Date().toISOString() }, ...state.cheltuieliData];
      }
    }
    if (cheltOffline) {
      await cacheTableData('cheltuieli', state.currentUser.id, state.cheltuieliData);
      updateSumeContabilitate();
      renderCatBars();
      renderTabelCheltuieli(null);
    } else {
      await loadCheltuieli();
    }
  } else if (linked) {
    const stergeVenit = await modalConfirmare(
      'Eliminare venit asociat',
      'Prețul de vânzare a fost eliminat. Ștergeți și venitul asociat din Contabilitate?'
    );
    if (stergeVenit) {
      const cRes = await offlineWrite({ table: 'cheltuieli', op: 'delete', id: linked.id });
      if (cRes.offline) {
        state.cheltuieliData = state.cheltuieliData.filter(c => c.id !== linked.id);
        await cacheTableData('cheltuieli', state.currentUser.id, state.cheltuieliData);
        updateSumeContabilitate();
        renderCatBars();
        renderTabelCheltuieli(null);
      } else {
        await loadCheltuieli();
      }
    }
  }

  ['rec-cantitate', 'rec-randament-input', 'rec-suprafata', 'rec-pret', 'rec-cumparator', 'rec-obs'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  const recIdEl = document.getElementById('rec-id-edit');
  if (recIdEl) recIdEl.value = '';
  const recBtnEl = document.getElementById('rec-btn');
  if (recBtnEl) recBtnEl.innerHTML = '<i class="ti ti-plus"></i> Salvează recoltă';
  const recTotalPrev = document.getElementById('rec-total-preview');
  if (recTotalPrev) recTotalPrev.style.display = 'none';
  document.getElementById('rec-randament-preview').style.display = 'none';
  document.getElementById('rec-venit-preview').style.display = 'none';

  if (res.offline) {
    if (editId) {
      state.recolteData = state.recolteData.map(r => String(r.id) === String(editId) ? { ...r, ...payload, _offlinePending: true } : r);
    } else {
      state.recolteData = [{ id: res.localId, ...payload, _offlinePending: true }, ...state.recolteData];
    }
    await cacheTableData('recolte', state.currentUser.id, state.recolteData);
    renderTabelRecolte();
    renderRecGrafic();
    updateRecStat();
    renderRotatieAlerte();
    renderRotatieTabel();
    updateDashboard();
    showToast('Recoltă salvată offline! Se va sincroniza automat la revenirea internetului.', 'info', 5000);
    return;
  }

  showToast(editId ? 'Recoltă actualizată!' : 'Recoltă salvată!', 'success');
  await loadRecolte();
  updateDashboard();
}

export async function stergeRecolta(id) {
  const recolta = state.recolteData.find(r => String(r.id) === String(id));
  const linked = findLinkedCheltuiala(recolta);

  let actiune = null;
  if (linked) {
    actiune = await modalOptiuni(
      'Șterge recolta',
      `Această recoltă are un venit asociat în Contabilitate (${fmtRON(linked.suma)}). Cum doriți să procedați?`,
      [
        { label: 'Șterge recolta și venitul din Contabilitate', value: 'both', cls: 'btn-danger', icon: 'ti-trash' },
        { label: 'Șterge doar recolta (păstrează venitul)', value: 'harvest', cls: 'btn-ghost', icon: 'ti-grain' },
        { label: 'Anulează', value: null, cls: 'btn-ghost' }
      ]
    );
    if (!actiune) return;
  } else {
    const ok = await modalConfirmare('Șterge recolta', 'Sigur ștergeți această recoltă?');
    if (!ok) return;
    actiune = 'harvest';
  }

  showLoading(true);
  const res = await offlineWrite({ table: 'recolte', op: 'delete', id });
  let cheltRes = null;
  if (actiune === 'both' && linked) {
    cheltRes = await offlineWrite({ table: 'cheltuieli', op: 'delete', id: linked.id });
  }
  showLoading(false);

  if (res.error) { showToast('Eroare: ' + res.error.message, 'error'); return; }

  if (res.offline || cheltRes?.offline) {
    state.recolteData = state.recolteData.filter(r => String(r.id) !== String(id));
    await cacheTableData('recolte', state.currentUser.id, state.recolteData);
    renderTabelRecolte();
    renderRecGrafic();
    updateRecStat();
    renderRotatieAlerte();
    renderRotatieTabel();
    if (actiune === 'both' && linked) {
      state.cheltuieliData = state.cheltuieliData.filter(c => c.id !== linked.id);
      await cacheTableData('cheltuieli', state.currentUser.id, state.cheltuieliData);
      updateSumeContabilitate();
      renderCatBars();
      renderTabelCheltuieli(null);
    }
    updateDashboard();
    showToast('Recoltă ștearsă offline — se va sincroniza automat.', 'info');
    return;
  }

  showToast(actiune === 'both' ? 'Recolta și venitul asociat au fost șterse.' : 'Recoltă ștearsă.', 'info');
  await loadRecolte();
  if (actiune === 'both') await loadCheltuieli();
  updateDashboard();
}

export function renderTabelRecolte() {
  const tbody = document.getElementById('tabel-recolte');
  if (!tbody) return;
  if (!state.recolteData.length) {
    tbody.innerHTML = '<tr><td colspan="10" style="text-align:center;padding:24px;color:var(--gray-400)">Nicio recolta inregistrata.</td></tr>';
    return;
  }
  tbody.innerHTML = state.recolteData.map(r => {
    const randament = parseFloat(r.randament_tha || (r.suprafata_ha > 0 ? r.cantitate_tone / r.suprafata_ha : 0)).toFixed(2);
    const pret = r.pret_vanzare_ron_tona ? r.pret_vanzare_ron_tona + ' RON' : '-';
    const venit = r.venit_total ? fmtRON(r.venit_total) : '-';
    return '<tr>'
      + '<td>' + escapeHTML(r.sezon) + '</td>'
      + '<td>' + escapeHTML(r.parcela_nume || '-') + '</td>'
      + '<td>' + escapeHTML(r.cultura) + '</td>'
      + '<td><b>' + r.cantitate_tone + ' t</b></td>'
      + '<td>' + r.suprafata_ha + ' ha</td>'
      + '<td><b style="color:var(--ai-green)">' + randament + ' t/ha</b></td>'
      + '<td>' + pret + '</td>'
      + '<td>' + venit + '</td>'
      + '<td><span class="badge badge-green">' + escapeHTML(r.calitate || 'Standard') + '</span></td>'
      + '<td style="display:flex;gap:6px">'
      + '<button class="btn btn-ghost btn-sm" onclick="editeazaRecolta(\'' + r.id + '\')" style="width:auto;padding:5px 10px"><i class="ti ti-edit"></i></button>'
      + '<button class="btn btn-danger btn-sm" onclick="stergeRecolta(\'' + r.id + '\')" style="width:auto;padding:5px 10px"><i class="ti ti-trash"></i></button>'
      + '</td>'
      + '</tr>';
  }).join('');
}

export function editeazaRecolta(id) {
  const r = state.recolteData.find(x => x.id === id);
  if (!r) return;

  const recIdEl = document.getElementById('rec-id-edit');
  if (recIdEl) recIdEl.value = id;
  const recSel = document.getElementById('rec-parcela');
  if (recSel) recSel.value = r.parcela_id || '';
  document.getElementById('rec-cultura').value = r.cultura || '';
  document.getElementById('rec-sezon').value = r.sezon || '';
  document.getElementById('rec-data').value = r.data_recolta || '';
  document.getElementById('rec-suprafata').value = r.suprafata_ha || '';
  document.getElementById('rec-cantitate').value = r.cantitate_tone || '';

  const randInput = document.getElementById('rec-randament-input');
  if (randInput && r.suprafata_ha > 0) {
    randInput.value = (r.cantitate_tone / r.suprafata_ha).toFixed(2);
  }

  document.getElementById('rec-pret').value = r.pret_vanzare_ron_tona || '';
  document.getElementById('rec-calitate').value = r.calitate || 'Standard';
  document.getElementById('rec-cumparator').value = r.cumparator || '';
  document.getElementById('rec-obs').value = r.observatii || '';

  const btn = document.getElementById('rec-btn');
  btn.innerHTML = '<i class="ti ti-device-floppy"></i> Actualizează recolta';
  btn.scrollIntoView({ behavior: 'smooth', block: 'center' });
  showToast('Recoltă încărcată în formular pentru editare.', 'info');
}

export function updateRecStat() {
  const totalTone = state.recolteData.reduce((s, r) => s + parseFloat(r.cantitate_tone || 0), 0);
  const totalVenit = state.recolteData.reduce((s, r) => s + parseFloat(r.venit_total || 0), 0);
  const randMed = state.recolteData.length
    ? state.recolteData.reduce((s, r) => s + parseFloat(r.randament_tha || (r.suprafata_ha > 0 ? r.cantitate_tone / r.suprafata_ha : 0)), 0) / state.recolteData.length
    : 0;
  document.getElementById('rec-tone-total').textContent = totalTone.toFixed(1) + ' t';
  document.getElementById('rec-randament-med').textContent = randMed.toFixed(2) + ' t/ha';
  document.getElementById('rec-venit-total').textContent = fmtRON(totalVenit);
}

export function arataDetaliiRecolte(tip) {
  const titluri = { tone: 'Total recoltat pe culturi', randament: 'Randament mediu pe culturi', venit: 'Venituri pe culturi' };
  const culturi = {};
  state.recolteData.forEach(r => {
    const c = r.cultura || 'Necunoscut';
    if (!culturi[c]) culturi[c] = { tone: 0, ha: 0, venit: 0, count: 0 };
    culturi[c].tone += parseFloat(r.cantitate_tone || 0);
    culturi[c].ha += parseFloat(r.suprafata_ha || 0);
    culturi[c].venit += parseFloat(r.venit_total || 0);
    culturi[c].count++;
  });

  const randuri = Object.entries(culturi).sort((a, b) => {
    if (tip === 'tone') return b[1].tone - a[1].tone;
    if (tip === 'venit') return b[1].venit - a[1].venit;
    const rA = a[1].ha > 0 ? a[1].tone / a[1].ha : 0;
    const rB = b[1].ha > 0 ? b[1].tone / b[1].ha : 0;
    return rB - rA;
  });

  const totalTone = state.recolteData.reduce((s, r) => s + parseFloat(r.cantitate_tone || 0), 0);
  const modal = document.createElement('div');
  modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.65);backdrop-filter:blur(6px);z-index:9999;display:flex;align-items:center;justify-content:center;padding:20px';
  modal.innerHTML = '<div style="background:var(--white);border-radius:20px;width:100%;max-width:500px;overflow:hidden;box-shadow:0 24px 64px rgba(0,0,0,0.3)">'
    + '<div style="padding:20px 24px;border-bottom:1px solid var(--gray-200);display:flex;justify-content:space-between;align-items:center">'
    + '<div style="font-family:\'Lora\',serif;font-size:18px;font-weight:600;color:var(--soil)">' + titluri[tip] + '</div>'
    + '<button onclick="this.closest(\'[style*=fixed]\').remove()" style="background:none;border:none;font-size:24px;cursor:pointer;color:var(--gray-400)">×</button>'
    + '</div>'
    + '<div style="padding:20px 24px">'
    + randuri.map(([cultura, d]) => {
      const col = getCuloareCultura(cultura, '#6b7280');
      const rand = d.ha > 0 ? (d.tone / d.ha).toFixed(2) : '—';
      const pct = totalTone > 0 ? Math.round(d.tone / totalTone * 100) : 0;
      let valoare, sublabel;
      if (tip === 'tone') { valoare = d.tone.toFixed(1) + ' t'; sublabel = pct + '% din total'; }
      else if (tip === 'venit') { valoare = fmtRON(d.venit); sublabel = d.tone.toFixed(1) + ' t vandute'; }
      else { valoare = rand + ' t/ha'; sublabel = d.tone.toFixed(1) + ' t pe ' + d.ha.toFixed(1) + ' ha'; }
      return '<div style="display:flex;justify-content:space-between;align-items:center;padding:10px 0;border-bottom:1px solid var(--gray-100)">'
        + '<div style="display:flex;align-items:center;gap:10px">'
        + '<div style="width:12px;height:12px;border-radius:3px;background:' + col + '"></div>'
        + '<div><div style="font-weight:700;font-size:14px">' + escapeHTML(cultura) + '</div>'
        + '<div style="font-size:12px;color:var(--gray-500)">' + sublabel + '</div></div>'
        + '</div>'
        + '<div style="font-weight:700;font-size:15px;color:var(--soil)">' + valoare + '</div>'
        + '</div>';
    }).join('')
    + '</div>'
    + '<div style="padding:14px 24px;border-top:1px solid var(--gray-200);text-align:right">'
    + '<button onclick="this.closest(\'[style*=fixed]\').remove()" class="btn btn-primary" style="width:auto;padding:8px 20px">Inchide</button>'
    + '</div></div>';

  document.body.appendChild(modal);
  modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });
}

export function renderRecGrafic() {
  const cultMap = {};
  state.recolteData.forEach(r => { cultMap[r.cultura] = (cultMap[r.cultura] || 0) + parseFloat(r.cantitate_tone || 0); });
  const cont = document.getElementById('rec-grafic-bars');
  if (!cont) return;
  if (!Object.keys(cultMap).length) {
    cont.innerHTML = '<div style="color:var(--gray-400);font-size:13px;text-align:center;padding:20px">Nicio recoltă.</div>';
    return;
  }
  const max = Math.max(...Object.values(cultMap));
  cont.innerHTML = Object.entries(cultMap)
    .sort((a, b) => b[1] - a[1])
    .map(([c, t]) => `<div style="margin-bottom:10px"><div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:3px"><b>${escapeHTML(c)}</b><span>${t.toFixed(2)} t</span></div><div class="progress-bar"><div class="progress-fill" style="width:${Math.round(t / max * 100)}%"></div></div></div>`)
    .join('');
}
