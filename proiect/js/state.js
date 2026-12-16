export const state = {
  currentUser: null,
  userPlan: 'gratuit',

  stripeInstance: null,
  stripeElements: null,
  currentPriceId: null,
  currentSubscriptionId: null,

  parceleData: [],
  cheltuieliData: [],
  lucrariData: [],
  recolteData: [],
  utilajeData: [],
  fitosanitarData: [],
  rotatieData: [],
  noteData: [],
  aniAgricoliData: [],

  toateStirile: [],
  chatHistory: [],

  leafletMap: null,
  drawnItems: null,
  leafletMapFull: null,
  meteoChart: null,
  culturaChart: null,
  ndviChart: null,

  cheltuieliListaCurenta: [],
  cheltuieliPaginaCurenta: 1,
  cheltuieliSortCol: null,
  cheltuieliSortDir: 1,
  cheltuieliTipFilter: '',

  lucrariListaCurenta: [],
  lucrariPaginaCurenta: 1,

  hartaStrat: 'culturi',
  hartaAn: null,
  hartaOverlays: [],
  hartaTokenIndici: 0,
  hartaCulturiLegenda: {},
  hartaAttr: null,

  meteoCtx: { lat: null, lon: null, nume: '' },
  parcelExtins: false,
  calendarExtins: false
};

export function resetAppState() {
  state.currentUser = null;
  state.userPlan = 'gratuit';
  state.parceleData = [];
  state.cheltuieliData = [];
  state.lucrariData = [];
  state.recolteData = [];
  state.utilajeData = [];
  state.fitosanitarData = [];
  state.rotatieData = [];
  state.noteData = [];
  state.aniAgricoliData = [];
  state.toateStirile = [];
  state.chatHistory = [];
  state.cheltuieliListaCurenta = [];
  state.cheltuieliPaginaCurenta = 1;
  state.cheltuieliSortCol = null;
  state.cheltuieliSortDir = 1;
  state.cheltuieliTipFilter = '';
  state.lucrariListaCurenta = [];
  state.lucrariPaginaCurenta = 1;
  state.hartaOverlays = [];
  state.hartaCulturiLegenda = {};
  state.meteoCtx = { lat: null, lon: null, nume: '' };
  state.parcelExtins = false;
  state.calendarExtins = false;
}
