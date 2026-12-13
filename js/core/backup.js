// Backup format, validation, checksum and migration from earlier app versions.

import { isISODate } from './dates.js';
import { normalizeRecord } from './accounting.js';
import { toCents, fromCents } from './money.js';

export const APP_ID = 'pharmacy-accountant-pwa';
export const APP_NAME = 'محاسب الصيدلية | Comptable de Pharmacie';
export const APP_VERSION = '3.4.0';
export const SCHEMA_VERSION = 3;

/** Largest accepted bank-app logo, as a data-URL string (≈ 300 KB of image). */
export const LOGO_MAX_CHARS = 420000;
/** A bank-app logo is an embedded PNG, JPEG or WebP image (never an external link). */
export function isLogoDataURL(v) {
  return typeof v === 'string' && v.length <= LOGO_MAX_CHARS && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(v);
}

export const COLLECTIONS = [
  'dailyRecords',
  'bankApps',
  'bankAppEntries',
  'employees',
  'staffTransactions',
  'partners',
  'partnerTransactions',
];

/** Deterministic JSON: object keys sorted recursively (matches v2 checksum scheme). */
export function canonicalJSON(x) {
  if (Array.isArray(x)) return '[' + x.map(canonicalJSON).join(',') + ']';
  if (x && typeof x === 'object') {
    return '{' + Object.keys(x).sort().filter((k) => x[k] !== undefined).map((k) => JSON.stringify(k) + ':' + canonicalJSON(x[k])).join(',') + '}';
  }
  return JSON.stringify(x === undefined ? null : x);
}

export async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(text);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function computeChecksum(backup) {
  const { checksum, ...rest } = backup;
  return sha256Hex(canonicalJSON(rest));
}

export async function buildBackup(data, now = new Date()) {
  const payload = {
    app: APP_ID,
    appName: APP_NAME,
    appVersion: APP_VERSION,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    counts: Object.fromEntries(COLLECTIONS.map((k) => [k, (data[k] || []).length])),
    data: { ...Object.fromEntries(COLLECTIONS.map((k) => [k, data[k] || []])), settings: data.settings || {} },
  };
  payload.checksum = { algorithm: 'SHA-256', value: await computeChecksum(payload) };
  return payload;
}

const num = (v) => typeof v === 'number' && Number.isFinite(v);
const numLike = (v) => num(v) || (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)));
const N = (v) => fromCents(toCents(Number(v)));
const nowISO = () => new Date().toISOString();
let uidCounter = 0;
export function uid() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return 'id-' + Date.now().toString(36) + '-' + (uidCounter++).toString(36) + Math.random().toString(36).slice(2, 8);
}

/**
 * Validate and migrate any supported backup into the v3 data shape.
 * Returns { ok, errors, warnings, data, counts, sourceVersion, checksum: 'valid'|'invalid'|'absent' }
 */
export async function inspectBackup(raw) {
  const errors = [];
  const warnings = [];
  let obj = raw;
  if (typeof raw === 'string') {
    try { obj = JSON.parse(raw); } catch { return fail('backup.notJson'); }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return fail('backup.notObject');

  let checksum = 'absent';
  if (obj.checksum && typeof obj.checksum === 'object' && obj.checksum.value) {
    try {
      checksum = (await computeChecksum(obj)) === obj.checksum.value ? 'valid' : 'invalid';
    } catch { checksum = 'invalid'; }
  }
  if (checksum === 'invalid') warnings.push({ key: 'backup.checksumInvalid' });

  if (obj.app && obj.app !== APP_ID) warnings.push({ key: 'backup.otherApp', params: { app: String(obj.app).slice(0, 40) } });
  const src = obj.data && typeof obj.data === 'object' ? obj.data : obj; // tolerate root-level collections
  const sourceVersion = Number(obj.schemaVersion) || (src.employeePayments ? 2 : src.staffTransactions ? 3 : 1);
  if (sourceVersion > SCHEMA_VERSION) return fail('backup.newer');

  const hasAny = ['dailyRecords', 'bankAppEntries', 'employees', 'partners', 'bankApps'].some((k) => Array.isArray(src[k]));
  if (!hasAny) return fail('backup.noData');

  const data = { settings: {} };

  // ---- daily records
  const recs = [];
  const dates = new Map();
  (Array.isArray(src.dailyRecords) ? src.dailyRecords : []).forEach((r, i) => {
    if (!r || !isISODate(r.date)) { errors.push({ key: 'backup.badRecord', params: { index: i + 1 } }); return; }
    if (!numLike(r.currentBalance) || !numLike(r.yesterdayBalance)) {
      errors.push({ key: 'backup.badRecordAmounts', params: { date: r.date } });
      return;
    }
    let expenses = Array.isArray(r.expenses) ? r.expenses : [];
    if (!Array.isArray(r.expenses) && numLike(r.totalExpenses) && Number(r.totalExpenses) !== 0) {
      expenses = [{ title: null, amount: Number(r.totalExpenses) }];
    }
    const badExp = expenses.some((e) => !e || !numLike(e.amount));
    if (badExp) { errors.push({ key: 'backup.badExpense', params: { date: r.date } }); return; }
    const rec = normalizeRecord({
      id: String(r.id || uid()),
      date: r.date,
      currentBalance: N(r.currentBalance),
      yesterdayBalance: N(r.yesterdayBalance),
      expenses: expenses.map((e, j) => ({ id: String(e.id || `${r.id || r.date}-e${j}`), title: e.title ? String(e.title).slice(0, 80) : null, amount: N(e.amount) })),
      notes: r.notes ? String(r.notes) : '',
      createdAt: r.createdAt || nowISO(),
      updatedAt: r.updatedAt || r.createdAt || nowISO(),
      history: Array.isArray(r.history) ? r.history.slice(-20) : [],
    });
    if (num(r.cashSalesResult) && toCents(r.cashSalesResult) !== toCents(rec.cashSalesResult)) {
      warnings.push({ key: 'backup.recomputed', params: { date: r.date } });
    }
    if (dates.has(r.date)) { errors.push({ key: 'backup.duplicateDate', params: { date: r.date } }); return; }
    dates.set(r.date, true);
    recs.push(rec);
  });
  data.dailyRecords = recs;

  // ---- bank apps
  const apps = (Array.isArray(src.bankApps) ? src.bankApps : []).filter((a) => a && a.id).map((a, i) => ({
    id: String(a.id),
    nameAr: String(a.nameAr || a.name || a.id),
    nameFr: String(a.nameFr || a.name || a.nameAr || a.id),
    shortName: a.shortName ? String(a.shortName) : null,
    color: /^#[0-9a-f]{6}$/i.test(a.color || '') ? a.color : '#4F7A6B',
    icon: a.icon || 'wallet',
    sortOrder: num(a.sortOrder) ? a.sortOrder : i,
    hidden: !!a.hidden,
    isDefault: !!a.isDefault,
    openingBalance: numLike(a.openingBalance) ? N(a.openingBalance) : null,
    // v3.2: custom logo (embedded image, tied to the app id). Older backups have no
    // `logo` key at all; leaving it out lets the import keep the logo already on the device.
    ...('logo' in a ? { logo: isLogoDataURL(a.logo) ? a.logo : null } : {}),
    updatedAt: a.updatedAt || nowISO(),
  }));
  const appIds = new Set(apps.map((a) => a.id));
  data.bankApps = apps;

  // ---- bank entries
  let orphanBank = 0;
  data.bankAppEntries = (Array.isArray(src.bankAppEntries) ? src.bankAppEntries : []).filter((e, i) => {
    if (!e || !isISODate(e.date) || !e.appId || !numLike(e.amount)) {
      errors.push({ key: 'backup.badBankEntry', params: { index: i + 1 } });
      return false;
    }
    if (!appIds.has(e.appId)) orphanBank++;
    return true;
  }).map((e) => ({
    id: String(e.id || uid()),
    date: e.date,
    appId: String(e.appId),
    type: e.type === 'out' ? 'out' : 'in',
    // v3.1: what the movement represents (absent in older backups -> sale / withdrawal by type)
    kind: (e.type === 'out' ? ['withdrawal', 'refund'] : ['sale', 'transfer', 'cashDeposit']).includes(e.kind) ? e.kind : (e.type === 'out' ? 'withdrawal' : 'sale'),
    notDuplicate: e.notDuplicate === true,
    amount: Math.abs(N(e.amount)),
    note: e.note ? String(e.note) : '',
    createdAt: e.createdAt || nowISO(),
    updatedAt: e.updatedAt || e.createdAt || nowISO(),
  }));
  if (orphanBank) warnings.push({ key: 'backup.orphanBank', params: { count: orphanBank } });

  // ---- employees
  data.employees = (Array.isArray(src.employees) ? src.employees : []).filter((e) => e && e.id && e.name).map((e) => ({
    id: String(e.id),
    name: String(e.name),
    role: e.role ? String(e.role) : '',
    phone: e.phone ? String(e.phone) : '',
    monthlySalary: numLike(e.monthlySalary) ? N(e.monthlySalary) : 0,
    startMonth: /^\d{4}-\d{2}$/.test(e.startMonth || '') ? e.startMonth : (e.createdAt || nowISO()).slice(0, 7),
    endMonth: /^\d{4}-\d{2}$/.test(e.endMonth || '') ? e.endMonth : null,
    active: e.active !== false,
    // v3.4 (optional): start date, salary history per month, photo. Older backups have none of
    // these keys; leaving `photo` out lets the import keep the photo already on the device.
    ...(/^\d{4}-\d{2}-\d{2}$/.test(e.startDate || '') ? { startDate: e.startDate } : {}),
    ...(Array.isArray(e.salaryHistory) ? { salaryHistory: e.salaryHistory.filter((h) => h && /^\d{4}-\d{2}$/.test(h.from) && numLike(h.amount)).map((h) => ({ from: h.from, amount: N(h.amount) })) } : {}),
    ...('photo' in e ? { photo: isLogoDataURL(e.photo) ? e.photo : null } : {}),
    createdAt: e.createdAt || nowISO(),
    updatedAt: e.updatedAt || e.createdAt || nowISO(),
  }));
  const empIds = new Set(data.employees.map((e) => e.id));

  // ---- staff transactions (v2: employeePayments)
  const staffSrc = Array.isArray(src.staffTransactions) ? src.staffTransactions : Array.isArray(src.employeePayments) ? src.employeePayments : [];
  let orphanStaff = 0;
  data.staffTransactions = staffSrc.filter((t, i) => {
    if (!t || !t.employeeId || !numLike(t.amount) || !isISODate(t.date)) {
      errors.push({ key: 'backup.badStaffTx', params: { index: i + 1 } });
      return false;
    }
    if (!empIds.has(t.employeeId)) orphanStaff++;
    return true;
  }).map((t) => ({
    id: String(t.id || uid()),
    employeeId: String(t.employeeId),
    type: ['payment', 'advance', 'bonus', 'deduction', 'settlement'].includes(t.type) ? t.type : 'payment',
    amount: Math.abs(N(t.amount)),
    date: t.date,
    month: /^\d{4}-\d{2}$/.test(t.month || '') ? t.month : t.date.slice(0, 7),
    note: t.note ? String(t.note) : '',
    ...(t.archived === true ? { archived: true } : {}),
    ...(t.notDuplicate === true ? { notDuplicate: true } : {}),
    ...(['bonus', 'deduction', 'settlement'].includes(t.previousType) ? { previousType: t.previousType } : {}),
    createdAt: t.createdAt || nowISO(),
    updatedAt: t.updatedAt || t.createdAt || nowISO(),
  }));
  if (orphanStaff) warnings.push({ key: 'backup.orphanStaff', params: { count: orphanStaff } });

  // ---- partners
  data.partners = (Array.isArray(src.partners) ? src.partners : []).filter((p) => p && p.id && p.name).map((p) => ({
    id: String(p.id),
    name: String(p.name),
    note: p.note ? String(p.note) : '',
    share: numLike(p.share) ? Math.max(0, Math.min(100, Number(p.share))) : null,
    openingBalance: numLike(p.openingBalance) ? N(p.openingBalance) : 0,
    ...('photo' in p ? { photo: isLogoDataURL(p.photo) ? p.photo : null } : {}),
    createdAt: p.createdAt || nowISO(),
    updatedAt: p.updatedAt || p.createdAt || nowISO(),
  }));
  const partnerIds = new Set(data.partners.map((p) => p.id));
  data.partnerTransactions = (Array.isArray(src.partnerTransactions) ? src.partnerTransactions : []).filter((t, i) => {
    if (!t || !t.partnerId || !numLike(t.amount) || !isISODate(t.date)) {
      errors.push({ key: 'backup.badPartnerTx', params: { index: i + 1 } });
      return false;
    }
    if (!partnerIds.has(t.partnerId)) warnings.push({ key: 'backup.orphanPartner' });
    return true;
  }).map((t) => {
    const n = N(t.amount);
    let type = ['contribution', 'profit', 'withdrawal', 'adjust'].includes(t.type) ? t.type : null;
    if (!type) type = t.type === 'out' || t.type === 'debit' || n < 0 ? 'withdrawal' : 'contribution';
    return {
      id: String(t.id || uid()),
      partnerId: String(t.partnerId),
      type,
      amount: type === 'adjust' ? n : Math.abs(n),
      date: t.date,
      note: t.note ? String(t.note) : '',
      ...(t.archived === true ? { archived: true } : {}),
      ...(t.notDuplicate === true ? { notDuplicate: true } : {}),
      createdAt: t.createdAt || nowISO(),
      updatedAt: t.updatedAt || t.createdAt || nowISO(),
    };
  });

  // ---- settings
  const s = src.settings && typeof src.settings === 'object' ? src.settings : {};
  const settings = {};
  for (const k of ['pharmacyName', 'pharmacyNameFr', 'pharmacyPhone', 'pharmacyAddress', 'currency', 'lang', 'theme']) {
    if (typeof s[k] === 'string') settings[k] = s[k].slice(0, 200);
  }
  if (typeof s.pharmacyLogo === 'string' && /^data:image\/(png|jpe?g|webp|svg\+xml);base64,/.test(s.pharmacyLogo) && s.pharmacyLogo.length < 2_000_000) {
    settings.pharmacyLogo = s.pharmacyLogo;
  }
  data.settings = settings;

  const counts = Object.fromEntries(COLLECTIONS.map((k) => [k, data[k].length]));
  return { ok: errors.length === 0, errors, warnings: dedupe(warnings), data, counts, sourceVersion, checksum };

  function fail(key) {
    return { ok: false, errors: [{ key }], warnings: [], data: null, counts: null, sourceVersion: null, checksum: 'absent' };
  }
}

function dedupe(list) {
  const seen = new Set();
  return list.filter((w) => {
    const k = w.key + JSON.stringify(w.params || {});
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
