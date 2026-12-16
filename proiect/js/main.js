import { state } from './state.js';
import { showToast } from './utils/dom.js';
import { syncOutbox } from './utils/offline.js';
import { initDarkMode, toggleSidebar, switchTab, toggleDarkMode } from './modules/sidebar.js';
import {
  initApp,
  switchAuthTab,
  doLogin,
  resetParola,
  doRegister,
  goToApp,
  doLogout,
  salveazaParolaNoua
} from './modules/auth.js';
import {
  adaugaParcela,
  selecteazaSiIncarcaParcela,
  stergeParcela,
  arataNoteparcela,
  renderCulturaBars,
  importaFisierApia
} from './modules/parcels.js';
import {
  deschideModalHarta,
  inchideModalHarta,
  cautaLocatieHarta,
  vizualizeazaParcela,
  deschideGraficDupaId,
  inchideModalGrafic,
  filtreazaHartaAn,
  schimbaStratHarta,
  schimbaDataHarta
} from './modules/parcelMap.js';
import {
  salveazaLucrare,
  resetFormLucrare,
  editeazaLucrare,
  stergeLucrare,
  filtreazaLucrari,
  schimbaPaginaLucrari
} from './modules/operations.js';
import {
  autocompletezaSuprafataRecolta,
  calcTotalDinRandament,
  calcVenitRecolta,
  salveazaRecolta,
  stergeRecolta,
  editeazaRecolta,
  arataDetaliiRecolte
} from './modules/harvests.js';
import { salveazaRotatie, stergeRotatie } from './modules/rotation.js';
import { salveazaFitosanitar, editeazaFitosanitar, resetFormFitosanitar, stergeFitosanitar } from './modules/phytosanitary.js';
import {
  salveazaUtilaj,
  resetFormUtilaj,
  previewPozaUtilaj,
  editeazaUtilaj,
  stergeUtilaj,
  marcheazaRevizie,
  deschideModalUtilaj,
  inchideModalUtilaj,
  deschideModalAlerteUtilaj
} from './modules/machinery.js';
import {
  adaugaCheltuiala,
  stergeCheltuiala,
  filtreazaCheltuieli,
  filtreazaTipCheltuieli,
  sorteazaCheltuieli,
  autocompletezaSuprafataCalculator,
  calculeazaTotal,
  adaugaDinCalculator,
  printContabilitate,
  exportaPDF,
  exportaExcel,
  schimbaPaginaCheltuieli
} from './modules/accounting.js';
import { populeazaSelectorParcele, cautaMeteo, meteoDinParcela } from './modules/meteoTab.js';
import {
  autocompletezaSuprafataCal,
  calcCalProductie,
  salveazaAnAgricol,
  stergeAnAgricol,
  editeazaAnAgricol,
  filtreazaCalendar,
  renderCalTimeline,
  arataTimelineParcela,
  deschideModalAdaugaCal,
  deschideModalSumarCal,
  adaugaCulturaAutomata
} from './modules/calendar.js';
import { incarcaStiri, filtreazaStiri } from './modules/news.js';
import { sugestieChat, trimiteChat } from './modules/assistant.js';
import { salveazaNota, editeazaNota, marcheazaNota, stergeNota, filtreazaNote } from './modules/notes.js';
import { deschideModalFeedback, selectTipFeedback, trimiteFeeback } from './modules/feedback.js';
import { deschideModalAbonament, inchideModalAbonament, confirmaPlata } from './modules/stripe.js';

async function sincronizeazaAcum() {
  if (!navigator.onLine) {
    showToast('Ești offline. Datele se vor sincroniza automat când revine internetul.', 'info');
    return;
  }
  const res = await syncOutbox({ silent: false });
  if (!res.synced) showToast('Toate datele sunt deja sincronizate.', 'success');
}

// Expunem handler-ele folosite de atributele HTML (onclick/onchange/oninput)
Object.assign(window, {
  // Sidebar & tema
  toggleSidebar,
  switchTab,
  toggleDarkMode,

  // Auth
  switchAuthTab,
  doLogin,
  resetParola,
  doRegister,
  goToApp,
  doLogout,
  salveazaParolaNoua,

  // Parcele & Hartă
  adaugaParcela,
  selecteazaSiIncarcaParcela,
  stergeParcela,
  arataNoteparcela,
  renderCulturaBars,
  importaFisierApia,
  deschideModalHarta,
  inchideModalHarta,
  cautaLocatieHarta,
  vizualizeazaParcela,
  deschideGraficDupaId,
  inchideModalGrafic,
  filtreazaHartaAn,
  schimbaStratHarta,
  schimbaDataHarta,

  // Lucrări
  salveazaLucrare,
  resetFormLucrare,
  editeazaLucrare,
  stergeLucrare,
  filtreazaLucrari,
  schimbaPaginaLucrari,

  // Recolte
  autocompletezaSuprafataRecolta,
  calcTotalDinRandament,
  calcVenitRecolta,
  salveazaRecolta,
  stergeRecolta,
  editeazaRecolta,
  arataDetaliiRecolte,

  // Rotație & Fitosanitar
  salveazaRotatie,
  stergeRotatie,
  salveazaFitosanitar,
  editeazaFitosanitar,
  resetFormFitosanitar,
  stergeFitosanitar,

  // Utilaje
  salveazaUtilaj,
  resetFormUtilaj,
  previewPozaUtilaj,
  editeazaUtilaj,
  stergeUtilaj,
  marcheazaRevizie,
  deschideModalUtilaj,
  inchideModalUtilaj,
  deschideModalAlerteUtilaj,

  // Contabilitate & Calculator
  adaugaCheltuiala,
  stergeCheltuiala,
  filtreazaCheltuieli,
  filtreazaTipCheltuieli,
  sorteazaCheltuieli,
  autocompletezaSuprafataCalculator,
  calculeazaTotal,
  adaugaDinCalculator,
  printContabilitate,
  exportaPDF,
  exportaExcel,
  schimbaPaginaCheltuieli,

  // Meteo
  populeazaSelectorParcele,
  cautaMeteo,
  meteoDinParcela,

  // Calendar agricol
  autocompletezaSuprafataCal,
  calcCalProductie,
  salveazaAnAgricol,
  stergeAnAgricol,
  editeazaAnAgricol,
  filtreazaCalendar,
  renderCalTimeline,
  arataTimelineParcela,
  deschideModalAdaugaCal,
  deschideModalSumarCal,
  adaugaCulturaAutomata,

  // Știri, AI, Note, Feedback, Abonamente
  incarcaStiri,
  filtreazaStiri,
  sugestieChat,
  trimiteChat,
  salveazaNota,
  editeazaNota,
  marcheazaNota,
  stergeNota,
  filtreazaNote,
  deschideModalFeedback,
  selectTipFeedback,
  trimiteFeeback,
  deschideModalAbonament,
  inchideModalAbonament,
  confirmaPlata,

  // Offline sync manual trigger
  sincronizeazaAcum,

  // Acces util pentru debugging
  __appState: state
});

// Înregistrare Service Worker PWA
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/service-worker.js')
      .then(reg => console.log('[PWA] Service Worker inregistrat:', reg.scope))
      .catch(err => console.warn('[PWA] Service Worker eroare:', err));
  });
}

initDarkMode();
initApp();
