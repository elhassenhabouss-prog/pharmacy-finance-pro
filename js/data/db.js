// Minimal promise wrapper around IndexedDB.

const DB_NAME = 'comptable-pharmacie';
const DB_VERSION = 1;

export const STORES = {
  dailyRecords: 'dailyRecords',
  bankApps: 'bankApps',
  bankAppEntries: 'bankAppEntries',
  employees: 'employees',
  staffTransactions: 'staffTransactions',
  partners: 'partners',
  partnerTransactions: 'partnerTransactions',
  kv: 'kv',
  snapshots: 'snapshots',
};

let dbPromise = null;

export function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in globalThis)) return reject(new Error('indexedDB unavailable'));
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      const mk = (name, opts, indexes = []) => {
        if (db.objectStoreNames.contains(name)) return;
        const s = db.createObjectStore(name, opts);
        for (const [idx, key, o] of indexes) s.createIndex(idx, key, o || {});
      };
      mk(STORES.dailyRecords, { keyPath: 'id' }, [['date', 'date', { unique: true }]]);
      mk(STORES.bankApps, { keyPath: 'id' });
      mk(STORES.bankAppEntries, { keyPath: 'id' }, [['date', 'date'], ['appId', 'appId']]);
      mk(STORES.employees, { keyPath: 'id' });
      mk(STORES.staffTransactions, { keyPath: 'id' }, [['employeeId', 'employeeId']]);
      mk(STORES.partners, { keyPath: 'id' });
      mk(STORES.partnerTransactions, { keyPath: 'id' }, [['partnerId', 'partnerId']]);
      mk(STORES.kv, { keyPath: 'key' });
      mk(STORES.snapshots, { keyPath: 'id' });
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('indexedDB blocked'));
  });
  return dbPromise;
}

const done = (tx) => new Promise((res, rej) => {
  tx.oncomplete = () => res();
  tx.onerror = () => rej(tx.error);
  tx.onabort = () => rej(tx.error || new Error('aborted'));
});

export async function getAll(store) {
  const db = await openDB();
  return new Promise((res, rej) => {
    const r = db.transaction(store).objectStore(store).getAll();
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

/**
 * Run several writes atomically.
 * ops: [{ store, put: obj } | { store, del: key } | { store, clear: true }]
 */
export async function write(ops) {
  const db = await openDB();
  const stores = [...new Set(ops.map((o) => o.store))];
  const tx = db.transaction(stores, 'readwrite');
  for (const o of ops) {
    const s = tx.objectStore(o.store);
    if (o.clear) s.clear();
    else if (o.del !== undefined) s.delete(o.del);
    else s.put(o.put);
  }
  return done(tx);
}

export async function requestPersistence() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
    return await navigator.storage?.persisted?.();
  } catch {
    return false;
  }
}
