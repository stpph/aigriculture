import { sb } from '../config.js';
import { state, resetAppState } from '../state.js';
import { escapeHTML, showLoading, showScreen, showToast, showAuthMsg, clearAuthMsg, setLoading } from '../utils/dom.js';
import { initOfflineListeners, isNetworkError, registerSyncRefresher, syncOutbox, updateOfflineBadge } from '../utils/offline.js';
import { loadParcele, updateAllParcelaSelects } from './parcels.js';
import { loadCheltuieli } from './accounting.js';
import { loadLucrari } from './operations.js';
import { loadRecolte } from './harvests.js';
import { loadUtilaje } from './machinery.js';
import { loadFitosanitar } from './phytosanitary.js';
import { loadRotatie } from './rotation.js';
import { loadNote } from './notes.js';
import { loadAniAgricoli } from './calendar.js';
import { updateDashboard } from './dashboard.js';
import { cautaMeteo } from './meteoTab.js';
import { loadUserPlan } from './stripe.js';

let authListenerAttached = false;

export function deschideModalResetParola() {
  const modal = document.createElement('div');
  modal.id = 'modal-reset-parola';
  modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.75);backdrop-filter:blur(8px);z-index:99999;display:flex;align-items:center;justify-content:center;padding:20px';
  modal.innerHTML = '<div style="background:var(--white);border-radius:20px;width:100%;max-width:420px;box-shadow:0 24px 64px rgba(0,0,0,0.3);padding:36px">'
    + '<div style="text-align:center;margin-bottom:24px">'
    + '<div style="font-family:\'Lora\',serif;font-size:22px;font-weight:700;color:var(--soil);margin-bottom:8px">Parolă nouă</div>'
    + '<div style="font-size:14px;color:var(--gray-500)">Introduceți noua parolă pentru contul tău AIgriculture.</div>'
    + '</div>'
    + '<div class="form-group"><label>Parolă nouă</label><input type="password" id="reset-pass-nou" placeholder="Minim 6 caractere"></div>'
    + '<div class="form-group"><label>Confirmă parola</label><input type="password" id="reset-pass-confirm" placeholder="Repetă parola"></div>'
    + '<div id="reset-msg"></div>'
    + '<button class="btn btn-primary" onclick="salveazaParolaNoua()"><i class="ti ti-lock"></i> Salvează parola</button>'
    + '</div>';
  document.body.appendChild(modal);
}

export async function salveazaParolaNoua() {
  const pass = document.getElementById('reset-pass-nou').value;
  const confirm = document.getElementById('reset-pass-confirm').value;
  const msg = document.getElementById('reset-msg');
  if (pass.length < 6) { msg.innerHTML = '<div class="msg-box msg-error">Parola trebuie să aibă minim 6 caractere.</div>'; return; }
  if (pass !== confirm) { msg.innerHTML = '<div class="msg-box msg-error">Parolele nu coincid.</div>'; return; }
  const { error } = await sb.auth.updateUser({ password: pass });
  if (error) { msg.innerHTML = '<div class="msg-box msg-error">Eroare: ' + escapeHTML(error.message) + '</div>'; return; }
  document.getElementById('modal-reset-parola')?.remove();
  showToast('Parolă schimbată cu succes!', 'success', 5000);
  await sb.auth.signOut();
  showScreen('auth');
}

export function switchAuthTab(t) {
  document.getElementById('tab-login-btn')?.classList.toggle('active', t === 'login');
  document.getElementById('tab-reg-btn')?.classList.toggle('active', t === 'register');
  const loginForm = document.getElementById('login-form');
  const regForm = document.getElementById('register-form');
  if (loginForm) loginForm.style.display = t === 'login' ? 'block' : 'none';
  if (regForm) regForm.style.display = t === 'register' ? 'block' : 'none';
  clearAuthMsg();
}

export async function initApp() {
  initOfflineListeners();

  registerSyncRefresher(async tables => {
    const loaders = {
      parcele: loadParcele,
      cheltuieli: loadCheltuieli,
      lucrari: loadLucrari,
      recolte: loadRecolte,
      utilaje: loadUtilaje,
      fitosanitar: loadFitosanitar,
      rotatie_culturi: loadRotatie,
      note: loadNote,
      ani_agricoli: loadAniAgricoli
    };
    const jobs = [...tables].map(t => loaders[t]).filter(Boolean).map(fn => fn());
    await Promise.allSettled(jobs);
    updateAllParcelaSelects();
    updateDashboard();
  });

  if (!authListenerAttached) {
    authListenerAttached = true;
    sb.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') showScreen('auth');
      if (event === 'TOKEN_REFRESHED' && !session) {
        if (navigator.onLine) {
          sb.auth.signOut();
          showScreen('auth');
        }
      }
    });
  }

  const hash = window.location.hash;
  if (hash && hash.includes('type=recovery')) {
    showLoading(false);
    showScreen('auth');
    const params = new URLSearchParams(hash.substring(1));
    const accessToken = params.get('access_token');
    if (accessToken) {
      await sb.auth.setSession({ access_token: accessToken, refresh_token: params.get('refresh_token') || '' });
      deschideModalResetParola();
    }
    return;
  }

  showLoading(true);
  try {
    const { data: { session } } = await sb.auth.getSession();
    if (session) await loadUser(session.user);
    else showScreen('auth');
  } catch (e) {
    if (!isNetworkError(e)) {
      await sb.auth.signOut();
      showScreen('auth');
    } else {
      showScreen('auth');
    }
  }
  showLoading(false);
}

export async function loadUser(user) {
  state.currentUser = user;
  const m = user.user_metadata || {};
  const topUser = document.getElementById('top-user');
  if (topUser) topUser.textContent = (m.prenume || 'Fermier') + ' ' + (m.nume || '');
  const topJudet = document.getElementById('top-judet');
  if (topJudet) topJudet.innerHTML = '<i class="ti ti-map-pin"></i> ' + escapeHTML(m.judet || 'România');
  const sideName = document.getElementById('sidebar-user-name');
  if (sideName) sideName.textContent = (m.prenume || 'Fermier') + ' ' + (m.nume || '');
  const sideJudet = document.getElementById('sidebar-user-judet');
  if (sideJudet) sideJudet.textContent = m.judet || 'România';

  showScreen('app');
  await updateOfflineBadge();

  const today = new Date().toISOString().split('T')[0];
  ['p-data', 'c-data', 'luc-data', 'rec-data', 'fito-data'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = today;
  });
  const recSezon = document.getElementById('rec-sezon');
  if (recSezon) recSezon.value = new Date().getFullYear();

  if (m.judet && navigator.onLine) {
    const ml = document.getElementById('meteo-loc');
    if (ml) {
      ml.value = m.judet;
      cautaMeteo();
    }
  }

  if (navigator.onLine) {
    await syncOutbox({ silent: false });
  }

  await Promise.all([
    loadParcele(),
    loadCheltuieli(),
    loadLucrari(),
    loadRecolte(),
    loadUtilaje(),
    loadFitosanitar(),
    loadRotatie(),
    loadNote(),
    loadAniAgricoli()
  ]);

  updateAllParcelaSelects();
  updateDashboard();
  if (navigator.onLine) loadUserPlan();
}

export async function doLogin() {
  const email = document.getElementById('login-email').value.trim();
  const pass = document.getElementById('login-pass').value;
  if (!email || !pass) { showAuthMsg('Completați email-ul și parola.', 'error'); return; }
  setLoading('login-btn', true, '', 'Se autentifică...');
  clearAuthMsg();
  const { data, error } = await sb.auth.signInWithPassword({ email, password: pass });
  setLoading('login-btn', false, 'ti-login', 'Intră în cont');
  if (error) { showAuthMsg('Email sau parolă incorectă.', 'error'); return; }
  showToast('Bun venit, ' + (data.user.user_metadata?.prenume || 'Fermier') + '! 🌾', 'success');
  await loadUser(data.user);
}

export async function resetParola() {
  const email = document.getElementById('login-email').value.trim();
  if (!email) { showToast('Introduceți email-ul mai întâi.', 'error'); return; }
  const { error } = await sb.auth.resetPasswordForEmail(email, {
    redirectTo: window.location.origin
  });
  if (error) { showToast('Eroare: ' + error.message, 'error'); return; }
  showToast('Email de resetare trimis! Verificați căsuța poștală.', 'success', 6000);
}

export async function doRegister() {
  const prenume = document.getElementById('reg-prenume').value.trim();
  const nume = document.getElementById('reg-nume').value.trim();
  const email = document.getElementById('reg-email').value.trim();
  const judet = document.getElementById('reg-judet').value;
  const tip = document.getElementById('reg-tip').value;
  const pass = document.getElementById('reg-pass').value;
  const pass2 = document.getElementById('reg-pass2').value;
  clearAuthMsg();
  if (!prenume || !nume || !email || !judet) { showAuthMsg('Completați toate câmpurile.', 'error'); return; }
  if (pass.length < 6) { showAuthMsg('Parola trebuie să aibă minim 6 caractere.', 'error'); return; }
  if (pass !== pass2) { showAuthMsg('Parolele nu coincid.', 'error'); return; }

  setLoading('reg-btn', true, '', 'Se creează contul...');
  const { data, error } = await sb.auth.signUp({
    email,
    password: pass,
    options: { data: { prenume, nume, judet, tip_ferma: tip } }
  });
  setLoading('reg-btn', false, 'ti-user-plus', 'Creează cont gratuit');
  if (error) { showAuthMsg(error.message, 'error'); return; }

  document.getElementById('auth-content').style.display = 'none';
  document.getElementById('auth-success').style.display = 'block';
  const msgEl = document.getElementById('success-msg-text');
  if (msgEl) {
    msgEl.innerHTML = data.session
      ? `Bun venit, <b>${escapeHTML(prenume)}</b>! Contul a fost creat.`
      : `Verificați email-ul <b>${escapeHTML(email)}</b> pentru confirmare.`;
  }
  if (data.session) state.currentUser = data.user;
}

export function goToApp() {
  if (state.currentUser) {
    loadUser(state.currentUser);
    showToast('Bun venit în AIgriculture! 🌾', 'success', 5000);
  } else {
    document.getElementById('auth-content').style.display = 'block';
    document.getElementById('auth-success').style.display = 'none';
    switchAuthTab('login');
  }
}

export async function doLogout() {
  await sb.auth.signOut();
  resetAppState();
  if (state.leafletMap) { state.leafletMap.remove(); state.leafletMap = null; state.drawnItems = null; }
  if (state.leafletMapFull) { state.leafletMapFull.remove(); state.leafletMapFull = null; }
  window.location.reload();
}
