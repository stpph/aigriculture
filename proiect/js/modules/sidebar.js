import { state } from '../state.js';
import { updateSumeContabilitate, renderCatBars, renderTabelCheltuieli } from './accounting.js';
import { calculeazaProfitabilitate } from './profitability.js';
import { renderRotatieTabel, renderRotatieAlerte } from './rotation.js';
import { incarcaStiri } from './news.js';
import { renderCalTimeline, renderCalSumar } from './calendar.js';
import { initMapFull } from './parcelMap.js';

export function setLeafletVisibility(visible) {
  document.querySelectorAll('.leaflet-pane, .leaflet-control-container').forEach(el => {
    el.style.visibility = visible ? 'visible' : 'hidden';
  });
}

export function toggleSidebar() {
  const sbEl = document.getElementById('sidebar');
  const overlay = document.getElementById('sidebar-overlay');
  const isOpen = sbEl?.classList.toggle('open');
  overlay?.classList.toggle('active');
  setLeafletVisibility(!isOpen);
}

export function switchTab(id, btn) {
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
  document.getElementById('tab-' + id)?.classList.add('active');
  if (btn) btn.classList.add('active');

  document.getElementById('sidebar')?.classList.remove('open');
  document.getElementById('sidebar-overlay')?.classList.remove('active');
  setLeafletVisibility(true);

  const mapFull = document.getElementById('map-full');
  if (mapFull) mapFull.style.zIndex = '';

  if (id === 'contabilitate') {
    renderTabelCheltuieli(null);
    updateSumeContabilitate();
    renderCatBars();
  }
  if (id === 'profitabilitate') calculeazaProfitabilitate();
  if (id === 'rotatie') renderRotatieTabel();
  if (id === 'stiri' && state.toateStirile.length === 0) incarcaStiri();
  if (id === 'calendar') {
    state.calendarExtins = false;
    renderCalTimeline();
    renderCalSumar();
    renderRotatieAlerte();
    renderRotatieTabel();
  }
  if (id === 'harta') {
    setTimeout(() => initMapFull(), 100);
  }
}

export function toggleDarkMode() {
  const isDark = document.body.classList.toggle('dark-mode');
  const icon = document.getElementById('dark-icon');
  if (icon) icon.className = isDark ? 'ti ti-sun' : 'ti ti-moon';
  localStorage.setItem('darkMode', isDark ? '1' : '0');
}

export function initDarkMode() {
  if (localStorage.getItem('darkMode') === '1') {
    document.body.classList.add('dark-mode');
    const applyIcon = () => {
      const icon = document.getElementById('dark-icon');
      if (icon) icon.className = 'ti ti-sun';
    };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', applyIcon);
    } else {
      applyIcon();
    }
  }
}
