import { sb } from '../config.js';
import { state } from '../state.js';
import { showToast } from './dom.js';

const DB_NAME = 'aigriculture-offline-v1';
const DB_VERSION = 1;
const STORE_OUTBOX = 'outbox';
const STORE_TABLES = 'tableCache';
const STORE_SAT = 'satCache';

let dbPromise = null;
let isSyncing = false;
let syncRefresher = null;
let listenersAttached = false;

export function registerSyncRefresher(fn) {
  syncRefresher = fn;
}

export function isNetworkError(err) {
  if (!navigator.onLine) return true;
  if (!err) return false;
  const msg = String(err.message || err.details || err || '').toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed') ||
    msg.includes('internet_disconnected') ||
    msg.includes('name_not_resolved') ||
    err.name === 'TypeError'
  );
}

function openDB() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (dbPromise) return dbPromise;
  dbPromise = new Promise(resolve => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = e => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_OUTBOX)) {
          db.createObjectStore(STORE_OUTBOX, { keyPath: 'qid', autoIncrement: true });
        }
        if (!db.objectStoreNames.contains(STORE_TABLES)) {
          db.createObjectStore(STORE_TABLES, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORE_SAT)) {
          db.createObjectStore(STORE_SAT, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

async function idbGet(storeName, key) {
  const db = await openDB();
  if (!db) return null;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbPut(storeName, value) {
  const db = await openDB();
  if (!db) return false;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(value);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

async function idbAdd(storeName, value) {
  const db = await openDB();
  if (!db) return null;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      const req = tx.objectStore(storeName).add(value);
      let key = null;
      req.onsuccess = () => { key = req.result; };
      tx.oncomplete = () => resolve(key);
      tx.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbDelete(storeName, key) {
  const db = await openDB();
  if (!db) return false;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

async function idbGetAll(storeName) {
  const db = await openDB();
  if (!db) return [];
  return new Promise(resolve => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function getOutboxCount(userId = state.currentUser?.id) {
  const all = await idbGetAll(STORE_OUTBOX);
  if (!userId) return all.length;
  return all.filter(item => item.userId === userId).length;
}

export async function updateOfflineBadge() {
  const badge = document.getElementById('offline-sync-badge');
  if (!badge) return;
  const pending = await getOutboxCount();
  const offline = !navigator.onLine;

  if (isSyncing) {
    badge.style.display = 'inline-flex';
    badge.className = 'offline-badge syncing';
    badge.innerHTML = '<i class="ti ti-refresh"></i> Se sincronizează...';
    return;
  }

  if (offline) {
    badge.style.display = 'inline-flex';
    badge.className = 'offline-badge offline';
    badge.innerHTML = pending > 0
      ? `<i class="ti ti-wifi-off"></i> Offline · ${pending} în așteptare`
      : '<i class="ti ti-wifi-off"></i> Offline';
    return;
  }

  if (pending > 0) {
    badge.style.display = 'inline-flex';
    badge.className = 'offline-badge pending';
    badge.innerHTML = `<i class="ti ti-cloud-upload"></i> ${pending} nesincronizate`;
    return;
  }

  badge.style.display = 'none';
}

export async function cacheTableData(table, userId, data) {
  if (!userId || !Array.isArray(data)) return;
  await idbPut(STORE_TABLES, { key: `${userId}:${table}`, data, savedAt: Date.now() });
}

export async function getCachedTableData(table, userId) {
  if (!userId) return [];
  const rec = await idbGet(STORE_TABLES, `${userId}:${table}`);
  return Array.isArray(rec?.data) ? rec.data : [];
}

export async function offlineLoad(table, userId, queryFn) {
  if (!userId) return { data: [], error: null, fromCache: false };

  if (navigator.onLine) {
    try {
      const { data, error } = await queryFn();
      if (!error && Array.isArray(data)) {
        await cacheTableData(table, userId, data);
        return { data, error: null, fromCache: false };
      }
      if (error && !isNetworkError(error)) {
        return { data: null, error, fromCache: false };
      }
    } catch (e) {
      if (!isNetworkError(e)) return { data: null, error: e, fromCache: false };
    }
  }

  const cached = await getCachedTableData(table, userId);
  return { data: cached, error: null, fromCache: true };
}

export function makeLocalId() {
  return 'local_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
}

export async function offlineWrite({ table, op, payload = null, id = null }) {
  const userId = state.currentUser?.id;
  if (!userId) {
    return { data: null, error: { message: 'Utilizator neautentificat.' }, offline: false };
  }

  const executeOnline = async () => {
    if (op === 'insert') {
      const rows = Array.isArray(payload) ? payload : [payload];
      return await sb.from(table).insert(rows).select();
    }
    if (op === 'update') {
      return await sb.from(table).update(payload).eq('id', id).eq('user_id', userId).select();
    }
    if (op === 'delete') {
      return await sb.from(table).delete().eq('id', id).eq('user_id', userId);
    }
    return { data: null, error: { message: 'Operație necunoscută' } };
  };

  if (navigator.onLine && !String(id || '').startsWith('local_')) {
    try {
      const res = await executeOnline();
      if (!res.error) {
        return { data: res.data || null, error: null, offline: false };
      }
      if (!isNetworkError(res.error)) {
        return { data: null, error: res.error, offline: false };
      }
    } catch (e) {
      if (!isNetworkError(e)) {
        return { data: null, error: e, offline: false };
      }
    }
  }

  const isBatchInsert = op === 'insert' && Array.isArray(payload);
  const localId = op === 'insert' && !isBatchInsert ? makeLocalId() : null;
  const localIds = isBatchInsert ? payload.map(() => makeLocalId()) : null;

  await idbAdd(STORE_OUTBOX, {
    userId,
    table,
    op,
    payload,
    id,
    localId,
    localIds,
    createdAt: Date.now()
  });

  await updateOfflineBadge();
  return { data: null, error: null, offline: true, localId, localIds };
}

function cleanRowForInsert(row, idMap) {
  const copy = { ...row };
  delete copy.id;
  delete copy._offlinePending;
  if (copy.parcela_id && idMap.has(copy.parcela_id)) {
    copy.parcela_id = idMap.get(copy.parcela_id);
  }
  return copy;
}

export async function syncOutbox({ silent = false } = {}) {
  if (isSyncing || !navigator.onLine || !state.currentUser) return { synced: 0 };
  const userId = state.currentUser.id;
  const all = await idbGetAll(STORE_OUTBOX);
  const mine = all.filter(item => item.userId === userId).sort((a, b) => a.qid - b.qid);
  if (!mine.length) {
    await updateOfflineBadge();
    return { synced: 0 };
  }

  isSyncing = true;
  await updateOfflineBadge();

  const idMap = new Map();
  const touchedTables = new Set();
  let syncedCount = 0;

  try {
    for (const item of mine) {
      try {
        if (item.op === 'insert') {
          const rawRows = Array.isArray(item.payload) ? item.payload : [item.payload];
          const cleanRows = rawRows.map(r => cleanRowForInsert(r, idMap));
          const { data, error } = await sb.from(item.table).insert(cleanRows).select('id');
          if (error) {
            if (isNetworkError(error)) break;
            console.warn('[Offline Sync] Eroare insert', item.table, error);
            await idbDelete(STORE_OUTBOX, item.qid);
            continue;
          }
          if (item.localId && data?.[0]?.id) {
            idMap.set(item.localId, data[0].id);
          }
          if (Array.isArray(item.localIds) && Array.isArray(data)) {
            item.localIds.forEach((lid, idx) => {
              if (data[idx]?.id) idMap.set(lid, data[idx].id);
            });
          }
          await idbDelete(STORE_OUTBOX, item.qid);
          touchedTables.add(item.table);
          syncedCount++;
        } else if (item.op === 'update') {
          const targetId = idMap.get(item.id) || item.id;
          if (!targetId || String(targetId).startsWith('local_')) {
            await idbDelete(STORE_OUTBOX, item.qid);
            continue;
          }
          const cleanPayload = cleanRowForInsert(item.payload, idMap);
          const { error } = await sb.from(item.table).update(cleanPayload).eq('id', targetId).eq('user_id', userId);
          if (error) {
            if (isNetworkError(error)) break;
            console.warn('[Offline Sync] Eroare update', item.table, error);
            await idbDelete(STORE_OUTBOX, item.qid);
            continue;
          }
          await idbDelete(STORE_OUTBOX, item.qid);
          touchedTables.add(item.table);
          syncedCount++;
        } else if (item.op === 'delete') {
          const targetId = idMap.get(item.id) || item.id;
          if (!targetId || String(targetId).startsWith('local_')) {
            await idbDelete(STORE_OUTBOX, item.qid);
            touchedTables.add(item.table);
            syncedCount++;
            continue;
          }
          const { error } = await sb.from(item.table).delete().eq('id', targetId).eq('user_id', userId);
          if (error) {
            if (isNetworkError(error)) break;
            console.warn('[Offline Sync] Eroare delete', item.table, error);
            await idbDelete(STORE_OUTBOX, item.qid);
            continue;
          }
          await idbDelete(STORE_OUTBOX, item.qid);
          touchedTables.add(item.table);
          syncedCount++;
        }
      } catch (e) {
        if (isNetworkError(e)) break;
        console.warn('[Offline Sync] Eroare neașteptată:', e);
        await idbDelete(STORE_OUTBOX, item.qid);
      }
    }
  } finally {
    isSyncing = false;
    await updateOfflineBadge();
  }

  if (syncedCount > 0) {
    if (syncRefresher) {
      await syncRefresher(touchedTables);
    }
    if (!silent) {
      showToast(
        syncedCount === 1
          ? '1 modificare offline a fost sincronizată cu serverul!'
          : `${syncedCount} modificări offline au fost sincronizate cu serverul!`,
        'success'
      );
    }
  }

  return { synced: syncedCount, tables: touchedTables };
}

export function initOfflineListeners() {
  if (listenersAttached) return;
  listenersAttached = true;

  window.addEventListener('online', async () => {
    await updateOfflineBadge();
    await syncOutbox();
  });

  window.addEventListener('offline', () => {
    updateOfflineBadge();
    showToast('Conexiune pierdută — modificările vor fi salvate local offline.', 'info', 4500);
  });

  updateOfflineBadge();
}

/* ---------- CACHE SATELITAR (IndexedDB) ---------- */

export async function getSatCache(key) {
  const rec = await idbGet(STORE_SAT, key);
  return rec || null;
}

export async function setSatCache(key, value) {
  await idbPut(STORE_SAT, { key, ...value, savedAt: Date.now() });
  // Pastram cache-ul satelit sub ~220 intrari pentru a nu ocupa excesiv stocarea
  try {
    const all = await idbGetAll(STORE_SAT);
    if (all.length > 220) {
      const oldest = all.sort((a, b) => (a.savedAt || 0) - (b.savedAt || 0)).slice(0, all.length - 200);
      for (const item of oldest) {
        await idbDelete(STORE_SAT, item.key);
      }
    }
  } catch { }
}
