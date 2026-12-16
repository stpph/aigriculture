export function escapeHTML(str) {
  if (str == null) return '';
  return String(str).replace(/[&<>'"]/g, t => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    "'": '&#39;',
    '"': '&quot;'
  }[t] || t));
}

export function showLoading(visible) {
  const el = document.getElementById('loading-overlay');
  if (el) el.style.display = visible ? 'flex' : 'none';
}

export function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById('screen-' + id)?.classList.add('active');
}

export function showToast(msg, type = 'success', duration = 4000) {
  const t = document.getElementById('toast');
  if (!t) return;
  const icons = { success: 'ti-circle-check', error: 'ti-circle-x', info: 'ti-info-circle' };
  t.className = 'toast toast-' + type;
  t.innerHTML = `<i class="ti ${icons[type] || 'ti-info-circle'}" style="font-size:18px;flex-shrink:0"></i> ${escapeHTML(msg)}`;
  t.style.display = 'flex';
  clearTimeout(t._timer);
  t._timer = setTimeout(() => { t.style.display = 'none'; }, duration);
}

export function showAuthMsg(msg, type) {
  const box = document.getElementById('auth-msg-box');
  if (!box) return;
  const icons = { error: 'ti-alert-circle', success: 'ti-circle-check', info: 'ti-info-circle', warning: 'ti-alert-triangle' };
  box.innerHTML = `<div class="msg-box msg-${type}"><i class="ti ${icons[type] || 'ti-info-circle'}" style="font-size:18px;flex-shrink:0;margin-top:1px"></i><div>${escapeHTML(msg)}</div></div>`;
}

export function clearAuthMsg() {
  const b = document.getElementById('auth-msg-box');
  if (b) b.innerHTML = '';
}

export function setLoading(btnId, loading, icon, text) {
  const btn = document.getElementById(btnId);
  if (!btn) return;
  btn.disabled = loading;
  btn.innerHTML = loading
    ? `<div class="spinner"></div> ${escapeHTML(text || 'Se procesează...')}`
    : `<i class="ti ${icon}"></i> ${escapeHTML(text)}`;
}

export function modalConfirmare(titlu, mesaj) {
  return new Promise(resolve => {
    const modal = document.createElement('div');
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.65);backdrop-filter:blur(6px);z-index:99999;display:flex;align-items:center;justify-content:center;padding:20px';
    modal.innerHTML = '<div style="background:var(--white);border-radius:20px;width:100%;max-width:420px;box-shadow:0 24px 64px rgba(0,0,0,0.3);padding:32px">'
      + '<div style="font-family:\'Lora\',serif;font-size:18px;font-weight:700;color:var(--soil);margin-bottom:12px">' + escapeHTML(titlu) + '</div>'
      + '<div style="font-size:14px;color:var(--gray-600);line-height:1.6;margin-bottom:24px">' + escapeHTML(mesaj) + '</div>'
      + '<div style="display:flex;gap:10px">'
      + '<button id="modal-confirmare-nu" class="btn btn-ghost" style="flex:1">Anulează</button>'
      + '<button id="modal-confirmare-da" class="btn btn-danger" style="flex:1"><i class="ti ti-trash"></i> Șterge</button>'
      + '</div></div>';
    document.body.appendChild(modal);
    modal.querySelector('#modal-confirmare-da').onclick = () => { modal.remove(); resolve(true); };
    modal.querySelector('#modal-confirmare-nu').onclick = () => { modal.remove(); resolve(false); };
  });
}

export function modalOptiuni(titlu, mesaj, optiuni) {
  return new Promise(resolve => {
    const modal = document.createElement('div');
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.65);backdrop-filter:blur(6px);z-index:99999;display:flex;align-items:center;justify-content:center;padding:20px';
    const btnsHtml = optiuni.map((opt, idx) =>
      `<button data-opt-idx="${idx}" class="btn ${opt.cls || 'btn-ghost'}" style="flex:1">${opt.icon ? `<i class="ti ${opt.icon}"></i> ` : ''}${escapeHTML(opt.label)}</button>`
    ).join('');
    modal.innerHTML = '<div style="background:var(--white);border-radius:20px;width:100%;max-width:460px;box-shadow:0 24px 64px rgba(0,0,0,0.3);padding:32px">'
      + '<div style="font-family:\'Lora\',serif;font-size:18px;font-weight:700;color:var(--soil);margin-bottom:12px">' + escapeHTML(titlu) + '</div>'
      + '<div style="font-size:14px;color:var(--gray-600);line-height:1.6;margin-bottom:24px">' + escapeHTML(mesaj) + '</div>'
      + '<div style="display:flex;flex-direction:column;gap:8px">'
      + btnsHtml
      + '</div></div>';
    document.body.appendChild(modal);
    modal.querySelectorAll('[data-opt-idx]').forEach(btn => {
      btn.onclick = () => {
        const idx = parseInt(btn.getAttribute('data-opt-idx'), 10);
        modal.remove();
        resolve(optiuni[idx]?.value ?? null);
      };
    });
    modal.addEventListener('click', e => {
      if (e.target === modal) { modal.remove(); resolve(null); }
    });
  });
}
