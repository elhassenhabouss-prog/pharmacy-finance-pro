// Application state: in-memory cache over IndexedDB, with atomic writes and change events.

import { STORES, getAll, write, openDB } from './db.js';
import { uid, COLLECTIONS } from '../core/backup.js';
import { normalizeRecord, sortDesc, nextRecord } from '../core/accounting.js';

const nowISO = () => new Date().toISOString();

export const DEFAULT_BANK_APPS = [
  { id: 'bankily', nameAr: 'بنكيلي', nameFr: 'Bankily', color: '#C27A12', icon: 'phone' },
  { id: 'masrvi', nameAr: 'مصرفي', nameFr: 'Masrvi', color: '#1F6FA8', icon: 'wallet' },
  { id: 'sedad', nameAr: 'السداد', nameFr: 'Sedad', color: '#1E7A4C', icon: 'card' },
  { id: 'bim', nameAr: 'بيم بنك', nameFr: 'BIM Bank', color: '#8A5A2B', icon: 'bank' },
  { id: 'bci', nameAr: 'BCI PAY', nameFr: 'BCI PAY', color: '#5B5BB5', icon: 'bank' },
];

export const state = {
  ready: false,
  persistent: true, // false when IndexedDB is unavailable
  dailyRecords: [],
  bankApps: [],
  bankAppEntries: [],
  employees: [],
  staffTransactions: [],
  partners: [],
  partnerTransactions: [],
  settings: {},
  meta: {},
};

const listeners = new Set();
export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function emit(what) {
  for (const fn of listeners) {
    try { fn(what); } catch (e) { console.error(e); }
  }
}

async function persist(ops) {
  if (!state.persistent) return;
  await write(ops);
}

const DATA_VERSION = '3.4';

export async function load() {
  try {
    await openDB();
    const [records, apps, entries, emps, stx, partners, ptx, kv] = await Promise.all([
      getAll(STORES.dailyRecords), getAll(STORES.bankApps), getAll(STORES.bankAppEntries),
      getAll(STORES.employees), getAll(STORES.staffTransactions), getAll(STORES.partners),
      getAll(STORES.partnerTransactions), getAll(STORES.kv),
    ]);
    state.dailyRecords = sortDesc(records);
    state.bankApps = apps.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
    state.bankAppEntries = entries;
    state.employees = emps;
    state.staffTransactions = stx;
    state.partners = partners;
    state.partnerTransactions = ptx;
    const kvMap = Object.fromEntries(kv.map((r) => [r.key, r.value]));
    state.settings = kvMap.settings || {};
    state.meta = kvMap.meta || {};
  } catch (e) {
    console.warn('Storage unavailable, running in memory', e);
    state.persistent = false;
  }
  if (!state.meta.initialized) {
    if (!state.bankApps.length) {
      state.bankApps = DEFAULT_BANK_APPS.map((a, i) => ({ ...a, shortName: null, sortOrder: i, hidden: false, isDefault: true, openingBalance: null, updatedAt: nowISO() }));
    }
    state.meta = { ...state.meta, initialized: nowISO() };
    await persist([
      ...state.bankApps.map((a) => ({ store: STORES.bankApps, put: a })),
      { store: STORES.kv, put: { key: 'meta', value: state.meta } },
    ]);
  }
  // v3.3 reads the same stored data in a new way (payment-app collections). Nothing is converted or
  // removed; a safety snapshot of the data as it was is kept once, before the first use of 3.3.
  if (state.persistent && state.meta.dataVersion !== DATA_VERSION) {
    try {
      if (state.dailyRecords.length || state.bankAppEntries.length) await takeSnapshot('before-upgrade');
      state.meta = { ...state.meta, dataVersion: DATA_VERSION };
      await persist([{ store: STORES.kv, put: { key: 'meta', value: state.meta } }]);
    } catch (e) {
      console.warn('Upgrade snapshot failed', e);
    }
  }
  state.ready = true;
  emit('load');
}

// ---------------- daily records ----------------

/**
 * Create or update a day. `value` comes from validateDay().value.
 * options.propagateNext: also rewrite the next day's opening balance so the chain stays continuous.
 */
export async function saveRecord(value, { editingId = null, propagateNext = false } = {}) {
  const now = nowISO();
  const existing = editingId ? state.dailyRecords.find((r) => r.id === editingId) : null;
  const ops = [];
  let record;
  if (existing) {
    const snapshot = {
      at: now,
      date: existing.date,
      yesterdayBalance: existing.yesterdayBalance,
      currentBalance: existing.currentBalance,
      totalExpenses: existing.totalExpenses,
      cashSalesResult: existing.cashSalesResult,
      expenses: existing.expenses,
      notes: existing.notes,
    };
    record = normalizeRecord({
      ...existing,
      ...value,
      expenses: value.expenses.map((e) => ({ ...e, id: e.id || uid() })),
      updatedAt: now,
      history: [...(existing.history || []), snapshot].slice(-20),
    });
  } else {
    record = normalizeRecord({
      id: uid(),
      ...value,
      expenses: value.expenses.map((e) => ({ ...e, id: e.id || uid() })),
      createdAt: now,
      updatedAt: now,
      history: [],
    });
  }
  ops.push({ store: STORES.dailyRecords, put: record });

  let updatedNext = null;
  if (propagateNext) {
    const others = state.dailyRecords.filter((r) => r.id !== record.id);
    const nxt = nextRecord(others, record.date);
    if (nxt && nxt.yesterdayBalance !== record.currentBalance) {
      updatedNext = normalizeRecord({
        ...nxt,
        yesterdayBalance: record.currentBalance,
        updatedAt: now,
        history: [...(nxt.history || []), { at: now, yesterdayBalance: nxt.yesterdayBalance, cashSalesResult: nxt.cashSalesResult, reason: 'chain' }].slice(-20),
      });
      ops.push({ store: STORES.dailyRecords, put: updatedNext });
    }
  }
  await persist(ops);
  state.dailyRecords = sortDesc([
    ...state.dailyRecords.filter((r) => r.id !== record.id && (!updatedNext || r.id !== updatedNext.id)),
    record,
    ...(updatedNext ? [updatedNext] : []),
  ]);
  emit('records');
  return { record, updatedNext };
}

export async function deleteRecord(id) {
  await persist([{ store: STORES.dailyRecords, del: id }]);
  state.dailyRecords = state.dailyRecords.filter((r) => r.id !== id);
  emit('records');
}

// ---------------- generic collection helpers ----------------

async function upsert(collection, item) {
  const now = nowISO();
  const exists = state[collection].find((x) => x.id === item.id);
  const rec = exists ? { ...exists, ...item, updatedAt: now } : { id: uid(), createdAt: now, updatedAt: now, ...item };
  await persist([{ store: STORES[collection], put: rec }]);
  state[collection] = exists ? state[collection].map((x) => (x.id === rec.id ? rec : x)) : [...state[collection], rec];
  emit(collection);
  return rec;
}

async function remove(collection, id, cascade = []) {
  const ops = [{ store: STORES[collection], del: id }];
  for (const [col, field] of cascade) {
    for (const x of state[col]) if (x[field] === id) ops.push({ store: STORES[col], del: x.id });
  }
  await persist(ops);
  state[collection] = state[collection].filter((x) => x.id !== id);
  for (const [col, field] of cascade) state[col] = state[col].filter((x) => x[field] !== id);
  emit(collection);
}

// ---------------- bank apps ----------------

export const saveBankApp = (app) => upsert('bankApps', {
  sortOrder: state.bankApps.length,
  hidden: false,
  isDefault: false,
  openingBalance: null,
  ...app,
}).then((r) => { state.bankApps.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)); return r; });

export const deleteBankApp = (id) => remove('bankApps', id, [['bankAppEntries', 'appId']]);

export async function reorderBankApps(ids) {
  const now = nowISO();
  state.bankApps = ids.map((id, i) => ({ ...state.bankApps.find((a) => a.id === id), sortOrder: i, updatedAt: now }));
  await persist(state.bankApps.map((a) => ({ store: STORES.bankApps, put: a })));
  emit('bankApps');
}

/** Save several entries at once (one per app for a given day). */
export async function saveBankEntries(entries) {
  const now = nowISO();
  const ops = [];
  const saved = [];
  for (const e of entries) {
    const exists = e.id ? state.bankAppEntries.find((x) => x.id === e.id) : null;
    const rec = exists ? { ...exists, ...e, updatedAt: now } : { id: uid(), type: 'in', note: '', ...e, createdAt: now, updatedAt: now };
    ops.push({ store: STORES.bankAppEntries, put: rec });
    saved.push(rec);
  }
  if (!ops.length) return [];
  await persist(ops);
  const ids = new Set(saved.map((s) => s.id));
  state.bankAppEntries = [...state.bankAppEntries.filter((x) => !ids.has(x.id)), ...saved];
  emit('bankAppEntries');
  return saved;
}
export const deleteBankEntry = (id) => remove('bankAppEntries', id);

// ---------------- staff ----------------
export const saveEmployee = (e) => upsert('employees', { active: true, endMonth: null, ...e });
export const deleteEmployee = (id) => remove('employees', id, [['staffTransactions', 'employeeId']]);
export const saveStaffTx = (t) => upsert('staffTransactions', t);
export const deleteStaffTx = (id) => remove('staffTransactions', id);

// ---------------- partners ----------------
export const savePartner = (p) => upsert('partners', p);
export const deletePartner = (id) => remove('partners', id, [['partnerTransactions', 'partnerId']]);
export const savePartnerTx = (t) => upsert('partnerTransactions', t);
export const deletePartnerTx = (id) => remove('partnerTransactions', id);

// ---------------- settings ----------------
export async function saveSettings(patch) {
  state.settings = { ...state.settings, ...patch };
  await persist([{ store: STORES.kv, put: { key: 'settings', value: state.settings } }]);
  emit('settings');
}

export async function saveMeta(patch) {
  state.meta = { ...state.meta, ...patch };
  await persist([{ store: STORES.kv, put: { key: 'meta', value: state.meta } }]);
}

// ---------------- backup / restore ----------------

export function exportData() {
  const out = { settings: state.settings };
  for (const k of COLLECTIONS) out[k] = state[k];
  return out;
}

export async function listSnapshots() {
  if (!state.persistent) return [];
  const all = await getAll(STORES.snapshots);
  return all.sort((a, b) => (a.id < b.id ? 1 : -1)).map(({ id, reason, counts }) => ({ id, reason, counts }));
}

async function takeSnapshot(reason) {
  const data = exportData();
  const snap = { id: nowISO(), reason, counts: Object.fromEntries(COLLECTIONS.map((k) => [k, data[k].length])), data };
  const existing = await getAll(STORES.snapshots);
  const old = existing.sort((a, b) => (a.id < b.id ? 1 : -1)).slice(4); // keep the 5 most recent
  await write([{ store: STORES.snapshots, put: snap }, ...old.map((s) => ({ store: STORES.snapshots, del: s.id }))]);
  return snap.id;
}

/**
 * Replace or merge data. A safety snapshot of the current data is always taken first.
 * merge: records with the same id (or the same day for daily records) are overwritten by the file.
 */
export async function importData(data, mode = 'replace') {
  if (state.persistent) await takeSnapshot(mode === 'replace' ? 'before-replace' : 'before-merge');
  const next = {};
  for (const k of COLLECTIONS) {
    const incoming = data[k] || [];
    if (mode === 'replace') next[k] = incoming;
    else {
      const map = new Map(state[k].map((x) => [k === 'dailyRecords' ? x.date : x.id, x]));
      for (const x of incoming) map.set(k === 'dailyRecords' ? x.date : x.id, x);
      next[k] = [...map.values()];
    }
  }
  // Backups made before logos/photos existed carry no such key: keep the image this device has for that id.
  const keepImage = (col, key) => {
    next[col] = next[col].map((a) => {
      if (a && !(key in a)) {
        const mine = state[col].find((x) => x.id === a.id);
        if (mine?.[key]) return { ...a, [key]: mine[key] };
      }
      return a;
    });
  };
  keepImage('bankApps', 'logo');
  keepImage('employees', 'photo');
  keepImage('partners', 'photo');
  const settings = mode === 'replace' ? { ...state.settings, ...data.settings } : { ...data.settings, ...state.settings };
  // keep the user's interface preferences from this device
  for (const k of ['lang', 'theme']) if (state.settings[k]) settings[k] = state.settings[k];

  const ops = [];
  for (const k of COLLECTIONS) {
    ops.push({ store: STORES[k], clear: true });
    for (const x of next[k]) ops.push({ store: STORES[k], put: x });
  }
  ops.push({ store: STORES.kv, put: { key: 'settings', value: settings } });
  await persist(ops);
  for (const k of COLLECTIONS) state[k] = next[k];
  state.dailyRecords = sortDesc(state.dailyRecords);
  state.bankApps.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  state.settings = settings;
  emit('import');
}

export async function restoreSnapshot(id) {
  const all = await getAll(STORES.snapshots);
  const snap = all.find((s) => s.id === id);
  if (!snap) throw new Error('snapshot not found');
  await importData(snap.data, 'replace');
}

export async function wipeAll() {
  if (state.persistent) await takeSnapshot('before-wipe');
  const ops = COLLECTIONS.map((k) => ({ store: STORES[k], clear: true }));
  await persist(ops);
  for (const k of COLLECTIONS) state[k] = [];
  emit('import');
}
