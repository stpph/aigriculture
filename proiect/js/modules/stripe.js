import { sb, getAuthHeaders, STRIPE_PK, STRIPE_STANDARD, STRIPE_PRO } from '../config.js';
import { state } from '../state.js';
import { showToast } from '../utils/dom.js';

export async function loadUserPlan() {
  if (!state.currentUser) return;
  const { data } = await sb.from('abonamente')
    .select('*')
    .eq('user_id', state.currentUser.id)
    .eq('status', 'active')
    .order('created_at', { ascending: false })
    .limit(1);
  state.userPlan = (data && data.length > 0) ? data[0].plan : 'gratuit';
  updateUIForPlan();
}

export function updateUIForPlan() {
  const badge = document.getElementById('top-user');
  if (badge) {
    const m = state.currentUser?.user_metadata || {};
    const planLabel = state.userPlan === 'pro' ? ' 👑 Pro' : state.userPlan === 'standard' ? ' ⭐ Standard' : '';
    badge.textContent = (m.prenume || 'Fermier') + ' ' + (m.nume || '') + planLabel;
  }
}

export function deschideModalAbonament(plan) {
  const modal = document.getElementById('modal-abonament');
  if (modal) modal.style.display = 'flex';

  const planuri = {
    standard: {
      titlu: 'Plan Standard',
      pret: '49 RON / lună',
      priceId: STRIPE_STANDARD,
      features: ['✅ Parcele nelimitate', '✅ Toate modulele active', '✅ Funcționare offline', '✅ Calendar agricol complet', '✅ Export PDF rapoarte', '✅ Asistent AI agronomic']
    },
    pro: {
      titlu: 'Plan Pro',
      pret: '99 RON / lună',
      priceId: STRIPE_PRO,
      features: ['✅ Tot ce include Standard', '✅ Notificări push meteo', '✅ Analiză profitabilitate avansată', '✅ Multi-fermă', '✅ Suport prioritar', '✅ Acces beta funcții noi']
    }
  };

  const p = planuri[plan] || planuri.standard;
  state.currentPriceId = p.priceId;

  document.getElementById('modal-plan-titlu').textContent = p.titlu;
  document.getElementById('modal-plan-pret').textContent = p.pret;
  document.getElementById('modal-plan-features').innerHTML = p.features
    .map(f => '<div style="font-size:13px;padding:4px 0;color:var(--soil)">' + f + '</div>').join('');

  initStripeElements();
}

export function inchideModalAbonament() {
  const modal = document.getElementById('modal-abonament');
  if (modal) modal.style.display = 'none';
  state.stripeElements = null;
  const pe = document.getElementById('payment-element');
  if (pe) pe.innerHTML = '';
}

async function initStripeElements() {
  if (!state.stripeInstance) state.stripeInstance = window.Stripe(STRIPE_PK);
  try {
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const response = await fetch('/api/stripe', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        action: 'create_subscription',
        priceId: state.currentPriceId
      })
    });
    const data = await response.json();
    if (!response.ok || !data.clientSecret) {
      throw new Error(data.error || 'Nu s-a putut inițializa plata.');
    }
    state.currentSubscriptionId = data.subscriptionId;
    state.stripeElements = state.stripeInstance.elements({
      clientSecret: data.clientSecret,
      appearance: {
        theme: document.body.classList.contains('dark-mode') ? 'night' : 'stripe',
        variables: {
          colorPrimary: '#16a34a',
          fontFamily: 'Plus Jakarta Sans, sans-serif',
          borderRadius: '8px'
        }
      }
    });
    const paymentEl = state.stripeElements.create('payment');
    paymentEl.mount('#payment-element');
  } catch (e) {
    console.error('Stripe error:', e);
    showToast('Eroare la initializarea platii.', 'error');
  }
}

export async function confirmaPlata() {
  if (!state.stripeElements || !state.stripeInstance) return;

  const btn = document.getElementById('btn-confirma-plata');
  const errEl = document.getElementById('payment-error');
  btn.disabled = true;
  btn.innerHTML = '<div class="spinner"></div> Se procesează...';
  errEl.style.display = 'none';

  const { error } = await state.stripeInstance.confirmPayment({
    elements: state.stripeElements,
    confirmParams: { return_url: window.location.href },
    redirect: 'if_required'
  });

  if (error) {
    errEl.textContent = error.message;
    errEl.style.display = 'block';
    btn.disabled = false;
    btn.innerHTML = '<i class="ti ti-lock"></i> Confirmă abonamentul';
    return;
  }

  const planNume = state.currentPriceId === STRIPE_STANDARD ? 'standard' : 'pro';
  await sb.from('abonamente').insert([{
    user_id: state.currentUser.id,
    plan: planNume,
    stripe_subscription_id: state.currentSubscriptionId,
    status: 'active'
  }]);

  inchideModalAbonament();
  state.userPlan = planNume;
  updateUIForPlan();
  showToast('Abonament activat cu succes! Bun venit în planul ' + planNume.toUpperCase() + '! 🎉', 'success', 6000);
}
