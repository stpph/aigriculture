import { normalizeText } from './utils/format.js';

export const SUPA_URL = 'https://fgbmyveuixrunftivciu.supabase.co';
export const SUPA_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZnYm15dmV1aXhydW5mdGl2Y2l1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzk0Mzg5MTMsImV4cCI6MjA5NTAxNDkxM30.2oKCF6kHiVMSadJIpFRlzOhZ0pqwPBcwfuHaLVpj3Ak';

export const sb = window.supabase.createClient(SUPA_URL, SUPA_KEY);

export async function getAuthHeaders(extra = {}) {
  const { data: { session } } = await sb.auth.getSession();
  const headers = { ...extra };
  if (session?.access_token) {
    headers['Authorization'] = 'Bearer ' + session.access_token;
  }
  return headers;
}

export const STRIPE_PK = 'pk_test_51TaAiK3EoI10wDe85CSQhwTSTlEhweNExcrZRkF2t1cVuQRBEwQYrZzHp9ZbmPvQbINWAwic7SpNC9V1m2fgXQ4y00xLeE2tCe';
export const STRIPE_STANDARD = 'price_1TaAk63EoI10wDe8SzYSbIhl';
export const STRIPE_PRO = 'price_1TaAkN3EoI10wDe8wdW36exw';

export const HARTA_INDICI_DEMO = false;
export const HARTA_CONTUR_INDICI = true;

export const CULORI_CULTURI = {
  'Grâu': '#16a34a',
  'Grau': '#16a34a',
  'Orz': '#4ade80',
  'Orzoaică': '#86efac',
  'Orzoaica': '#86efac',
  'Triticale': '#059669',
  'Secară': '#065f46',
  'Secara': '#065f46',
  'Porumb': '#eab308',
  'Floarea-soarelui': '#ef4444',
  'Rapiță': '#2563eb',
  'Rapita': '#2563eb',
  'Soia': '#7c3aed',
  'Mazăre': '#06b6d4',
  'Mazare': '#06b6d4',
  'Fasole': '#0891b2',
  'Sfeclă de zahăr': '#db2777',
  'Sfecla de zahar': '#db2777',
  'Cartofi': '#d97706',
  'Lucernă': '#0d9488',
  'Lucerna': '#0d9488',
  'In pentru ulei': '#6366f1',
  'Coriandru': '#f97316',
  'Muștar': '#ca8a04',
  'Mustar': '#ca8a04',
  'Altele': '#94a3b8'
};

export const CULORI_PARCELE = ['#16a34a', '#2563eb', '#d97706', '#dc2626', '#7c3aed', '#0891b2'];

export function getCuloareCultura(cultura, fallback = '#94a3b8') {
  if (!cultura) return fallback;
  if (CULORI_CULTURI[cultura]) return CULORI_CULTURI[cultura];
  const norm = normalizeText(cultura);
  const match = Object.keys(CULORI_CULTURI).find(k => normalizeText(k) === norm);
  return match ? CULORI_CULTURI[match] : fallback;
}

export const RAMPA_VEG = ['#5c3a1e', '#c47f2c', '#f0d84a', '#9bd35a', '#2e9e4a', '#0b5d2f'];
export const RAMPA_APA = ['#8c510a', '#d8b365', '#f6e8c3', '#80cdc1', '#35978f', '#01665e'];
export const RAMPA_RGB = ['#4a3a28', '#7a6240', '#a58f5c', '#7d8f4a', '#4f7a36', '#2f5a28'];

export const INDICI = {
  ndvi: { nume: 'NDVI', sub: 'vigoarea vegetației', min: 0, max: 0.9, rampa: RAMPA_VEG },
  ndre: { nume: 'NDRE', sub: 'clorofilă / azot', min: 0, max: 0.6, rampa: RAMPA_VEG },
  ndmi: { nume: 'NDMI', sub: 'umiditatea vegetației', min: -0.2, max: 0.6, rampa: RAMPA_APA },
  rgb: { nume: 'Culoare naturală', sub: '', min: 0, max: 1, rampa: RAMPA_RGB }
};

export const METEO_CACHE_MIN = 30;
export const PRAG_SEMANAT = { 'floarea-soarelui': 8, 'porumb': 10, 'soia': 12 };
export const STROP = { vantBun: 15, vantMax: 20, tMinBun: 8, tMaxBun: 25, tMin: 5, tMax: 30 };
export const STROP_CULORI = { g: '#0E7C3A', y: '#FFB800', r: '#D92D20' };
export const STROP_HASURI = 'background-image:repeating-linear-gradient(45deg,transparent 0 4px,rgba(255,255,255,.4) 4px 6px);';

export const LUCRARI_PER_PAGINA = 10;
export const CHELTUIELI_PER_PAGINA = 10;
