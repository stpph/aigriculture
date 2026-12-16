import { state } from '../state.js';
import { escapeHTML } from '../utils/dom.js';
import { normalizeText } from '../utils/format.js';

export async function incarcaStiri() {
  const cont = document.getElementById('stiri-container');
  if (!cont) return;
  cont.innerHTML = '<div style="text-align:center;padding:48px;color:var(--gray-400)"><i class="ti ti-loader" style="font-size:36px;display:block;margin-bottom:12px"></i>Se incarca stirile...</div>';

  const surse = [
    'https://api.rss2json.com/v1/api.json?rss_url=https://agrointel.ro/feed/',
    'https://api.rss2json.com/v1/api.json?rss_url=https://www.agro-tv.ro/feed/',
    'https://api.rss2json.com/v1/api.json?rss_url=https://www.agrimedia.ro/feed/',
    'https://api.rss2json.com/v1/api.json?rss_url=https://www.fermierul.ro/feed/'
  ];

  state.toateStirile = [];
  const rezultate = await Promise.allSettled(
    surse.map(url => fetch(url).then(r => r.json()).catch(() => ({ status: 'error' })))
  );

  rezultate.forEach(res => {
    if (res.status === 'fulfilled' && res.value.status === 'ok' && res.value.items) {
      res.value.items.forEach(item => {
        try {
          state.toateStirile.push({
            title: item.title,
            link: item.link,
            pubDate: item.pubDate,
            description: item.description ? item.description.replace(/<[^>]+>/g, '').slice(0, 180) + '...' : '',
            source: new URL(item.link).hostname.replace('www.', '')
          });
        } catch (e) { }
      });
    }
  });

  state.toateStirile.sort((a, b) => new Date(b.pubDate) - new Date(a.pubDate));

  if (!state.toateStirile.length) {
    cont.innerHTML = '<div style="text-align:center;padding:40px;color:var(--gray-400)"><i class="ti ti-wifi-off" style="font-size:32px;display:block;margin-bottom:10px"></i>Nu s-au putut incarca stirile. Verificati conexiunea.</div>';
    return;
  }
  afiseazaStiri(state.toateStirile);
}

export function afiseazaStiri(stiri) {
  const cont = document.getElementById('stiri-container');
  if (!cont) return;
  if (!stiri.length) {
    cont.innerHTML = '<div style="text-align:center;padding:30px;color:var(--gray-400)">Nicio știre pentru filtrul selectat.</div>';
    return;
  }
  cont.innerHTML = stiri.map(item => {
    const d = item.pubDate ? new Date(item.pubDate).toLocaleDateString('ro-RO', { day: '2-digit', month: 'short', year: 'numeric' }) : '';
    return `<div class="card" style="padding:16px;border-left:4px solid var(--ai-green);margin-bottom:10px;transition:all 0.2s" onmouseover="this.style.transform='translateX(3px)'" onmouseout="this.style.transform=''">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap">
        <h4 style="font-size:14px;font-weight:600;color:var(--soil);line-height:1.4;flex:1">${escapeHTML(item.title)}</h4>
        <span style="font-size:11px;color:var(--gray-400);white-space:nowrap;background:var(--mist);padding:3px 8px;border-radius:10px">${escapeHTML(item.source)}</span>
      </div>
      ${item.description ? `<p style="font-size:12px;color:var(--gray-600);margin:8px 0;line-height:1.5">${escapeHTML(item.description)}</p>` : ''}
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px">
        <span style="font-size:11px;color:var(--gray-400)"><i class="ti ti-calendar"></i> ${d}</span>
        <a href="${escapeHTML(item.link)}" target="_blank" rel="noopener" style="color:var(--ai-green);font-weight:600;font-size:12px;text-decoration:none">Citește mai mult <i class="ti ti-external-link"></i></a>
      </div></div>`;
  }).join('');
}

export function filtreazaStiri(keyword, btn) {
  document.querySelectorAll('.stiri-filter-btn').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  const kw = normalizeText(keyword);
  afiseazaStiri(
    kw === 'toate'
      ? state.toateStirile
      : state.toateStirile.filter(s => normalizeText(s.title).includes(kw) || normalizeText(s.description).includes(kw))
  );
}
