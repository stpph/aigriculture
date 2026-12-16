export function renderPagination({ containerId, tableBodyId, currentPage, totalPages, onPageChange }) {
  let cont = document.getElementById(containerId);
  if (!cont) {
    const tabel = document.getElementById(tableBodyId)?.closest('table');
    if (!tabel) return;
    cont = document.createElement('div');
    cont.id = containerId;
    cont.style.cssText = 'display:flex;justify-content:center;align-items:center;gap:6px;margin-top:14px;flex-wrap:wrap';
    tabel.parentElement.appendChild(cont);
  }
  if (totalPages <= 1) {
    cont.innerHTML = '';
    return;
  }

  const pagini = [];
  if (totalPages <= 7) {
    for (let i = 1; i <= totalPages; i++) pagini.push(i);
  } else {
    pagini.push(1);
    if (currentPage > 3) pagini.push('...');
    for (let i = Math.max(2, currentPage - 1); i <= Math.min(totalPages - 1, currentPage + 1); i++) {
      pagini.push(i);
    }
    if (currentPage < totalPages - 2) pagini.push('...');
    pagini.push(totalPages);
  }

  cont.innerHTML = '';
  pagini.forEach(p => {
    if (p === '...') {
      const span = document.createElement('span');
      span.style.cssText = 'width:36px;height:36px;display:inline-flex;align-items:center;justify-content:center;color:var(--gray-400);font-size:14px';
      span.textContent = '…';
      cont.appendChild(span);
    } else {
      const activ = p === currentPage;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = String(p);
      btn.style.cssText = 'width:36px;height:36px;border-radius:8px;border:1.5px solid '
        + (activ ? 'var(--ai-green)' : 'var(--gray-200)')
        + ';background:' + (activ ? 'var(--ai-green)' : 'var(--white)')
        + ';color:' + (activ ? '#fff' : 'var(--soil)')
        + ';font-weight:700;font-size:13px;cursor:pointer';
      btn.addEventListener('click', () => onPageChange(p));
      cont.appendChild(btn);
    }
  });
}
