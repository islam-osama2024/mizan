// Persistence + reducer. Data stays on the device (localStorage) and can be
// exported/imported as a JSON backup. Swap `load`/`save` for an API later.
import config from '../../brand.config.js';
import { money, uid, monthOf, payoutFor, todayISO, advanceClosedMonths } from './calc.js';

export const SCHEMA_VERSION = 1;
export const emptyData = () => ({ version: SCHEMA_VERSION, employees: [], advances: [], payouts: [], extras: [], audit: [] });

/** Validate + normalise untrusted data (from storage or an imported file). */
export function sanitize(raw, opts = {}) {
  if (!raw || typeof raw !== 'object') throw new Error('invalid');
  const num = (v) => {
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0) throw new Error('invalid');
    return money(n);
  };
  const str = (v, max = 200) => String(v ?? '').slice(0, max);
  const realDate = (v) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v))) return false;
    const [y, m, d] = String(v).split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  };
  const isoDate = (v) => { if (!realDate(v)) throw new Error('invalid'); return String(v); };
  const month = (v) => {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(v))) throw new Error('invalid');
    return String(v);
  };
  if (!Array.isArray(raw.employees) || !Array.isArray(raw.advances) || !Array.isArray(raw.payouts)) throw new Error('invalid');
  const optDate = (v) => (realDate(v) ? v : "");
  const employees = raw.employees.map((e) => ({
    id: str(e.id, 80) || uid(),
    name: str(e.name, 80).trim(),
    role: str(e.role, 80),
    phone: str(e.phone, 30),
    address: str(e.address, 200),
    nationalId: String(e.nationalId ?? '').replace(/\D/g, '').slice(0, 14),
    startDate: optDate(e.startDate),
    endDate: optDate(e.endDate),
    createdAt: Number(e.createdAt) || 0,
    salary: num(e.salary),
    payType: e.payType === 'daily' ? 'daily' : 'monthly',
    dailyWage: e.payType === 'daily' ? num(e.dailyWage) : 0,
    weekOff: Number.isInteger(Number(e.weekOff)) && e.weekOff !== null && e.weekOff !== '' && Number(e.weekOff) >= 0 && Number(e.weekOff) <= 6 ? Number(e.weekOff) : null,
    attendance: e.attendance === 'mark' ? 'mark' : 'auto',
    active: e.active !== false,
    deletedAt: Number(e.deletedAt) || 0,
    wasActive: e.wasActive !== false,
    salaryHistory: Array.isArray(e.salaryHistory) ? e.salaryHistory.filter((h) => h && /^\d{4}-\d{2}$/.test(h.fromMonth)).map((h) => ({ fromMonth: h.fromMonth, salary: num(h.salary ?? 0), dailyWage: num(h.dailyWage ?? 0), payType: h.payType === 'daily' ? 'daily' : 'monthly' })) : [],
  }));
  if (employees.some((e) => !e.name)) throw new Error('invalid');
  const ids = new Set(employees.map((e) => e.id));
  if (ids.size !== employees.length) throw new Error('invalid');
  const nids = employees.map((e) => e.nationalId).filter(Boolean);
  if (!opts.lenientDuplicates && new Set(nids).size !== nids.length) throw new Error('invalid');
  const advances = raw.advances.map((a) => {
    if (!ids.has(a.empId)) throw new Error('invalid');
    return {
      id: str(a.id, 80) || uid(),
      empId: a.empId,
      date: isoDate(a.date),
      amount: num(a.amount),
      note: str(a.note, 200),
      installments: Math.max(1, Math.min(24, Math.round(Number(a.installments) || 1))),
      createdAt: Number(a.createdAt) || 0,
    };
  });
  const payouts = raw.payouts.map((p) => {
    if (!ids.has(p.empId)) throw new Error('invalid');
    return {
      id: str(p.id, 80) || uid(),
      empId: p.empId,
      month: month(p.month),
      salary: num(p.salary),
      amount: num(p.amount),
      paidAt: isoDate(p.paidAt),
      ...(p.days !== undefined ? { days: Math.round(num(p.days)) } : {}),
      ...(p.absent !== undefined ? { absent: Math.round(num(p.absent)) } : {}),
      ...(p.bonus !== undefined ? { bonus: num(p.bonus) } : {}),
      ...(p.leave !== undefined ? { leave: Math.round(num(p.leave)) } : {}),
      ...(p.prorated !== undefined ? { prorated: num(p.prorated) } : {}),
      ...(p.deduction !== undefined ? { deduction: num(p.deduction) } : {}),
    };
  });
  if (new Set(advances.map((a) => a.id)).size !== advances.length) throw new Error('invalid');
  if (new Set(payouts.map((x) => x.id)).size !== payouts.length) throw new Error('invalid');
  if (new Set(payouts.map((x) => `${x.empId}_${x.month}`)).size !== payouts.length) throw new Error('invalid');
  const dateList = (v) => (Array.isArray(v) ? [...new Set(v.filter((d) => realDate(d)))].sort() : []);
  const seenX = new Set();
  const extras = (Array.isArray(raw.extras) ? raw.extras : []).map((x) => {
    if (!ids.has(x.empId)) throw new Error('invalid');
    const m = month(x.month);
    const key = `${x.empId}_${m}`;
    if (seenX.has(key)) throw new Error('invalid');
    seenX.add(key);
    return { id: key, empId: x.empId, month: m, absentDays: Math.round(num(x.absentDays ?? 0)), leaveDays: Math.round(num(x.leaveDays ?? 0)), bonus: num(x.bonus ?? 0), absentDates: dateList(x.absentDates), presentDates: dateList(x.presentDates) };
  });
  const audit = (Array.isArray(raw.audit) ? raw.audit : []).slice(-500).map((a) => ({ id: str(a.id, 80) || uid(), at: Number(a.at) || 0, action: str(a.action, 60), detail: str(a.detail, 200) }));
  return { version: SCHEMA_VERSION, employees, advances, payouts, extras, audit };
}

export const backupKey = () => config.storageKey + ':backup';

export function load(storage = globalThis.localStorage) {
  try {
    const raw = storage.getItem(config.storageKey);
    if (raw) return sanitize(JSON.parse(raw), { lenientDuplicates: true });
  } catch {
    // Main copy is corrupt: fall through to the internal backup.
    try {
      const backup = storage.getItem(backupKey());
      if (backup) return sanitize(JSON.parse(backup), { lenientDuplicates: true });
    } catch { /* both corrupt */ }
    return emptyData();
  }
  return emptyData();
}

export function save(data, storage = globalThis.localStorage) {
  try {
    const next = JSON.stringify(sanitize(data, { lenientDuplicates: true }));
    const current = storage.getItem(config.storageKey);
    if (current && current !== next) {
      try {
        sanitize(JSON.parse(current));
        storage.setItem(backupKey(), current);
      } catch { /* current already corrupt; keep the older backup */ }
    }
    storage.setItem(config.storageKey, next);
    return true;
  } catch {
    return false;
  }
}

export const loadPrefs = (storage = globalThis.localStorage) => {
  try {
    return { lang: config.defaultLang, theme: 'auto', ...JSON.parse(storage.getItem(config.storageKey + ':prefs') || '{}') };
  } catch {
    return { lang: config.defaultLang, theme: 'auto' };
  }
};
export const savePrefs = (p, storage = globalThis.localStorage) => {
  try {
    storage.setItem(config.storageKey + ':prefs', JSON.stringify(p));
  } catch {
    /* ignore */
  }
};

const withAudit = (state, action, detail = '') => ({ ...state, audit: [...(state.audit || []), { id: uid(), at: Date.now(), action, detail: String(detail).slice(0, 200) }].slice(-500) });

// Free-plan employee cap. The UI passes the current plan's cap as
// action.employeeCap (absent/Infinity = unlimited). Only *adding* an
// active employee is blocked; existing employees above the cap are
// grandfathered and never deleted or hidden.
const activeCount = (state) => state.employees.filter((e) => !e.deletedAt && e.active !== false).length;
const capReached = (state, action) => Number.isFinite(action.employeeCap) && activeCount(state) >= action.employeeCap;

/** Reducer. Returns the same state object when an action is rejected. */
function reducerInner(state, action) {
  switch (action.type) {
    case 'replace':
      return action.data;
    case 'employee/save': {
      const e = action.employee;
      const prev = state.employees.find((x) => x.id === e.id);
      // Cap: a brand-new active employee, or reactivating an inactive
      // one, must not push the active count past the plan cap.
      const becomesActive = e.active !== false && (!prev || prev.active === false) && !prev?.deletedAt;
      if (becomesActive && capReached(state, action)) return state;
      const fromMonth = action.salaryFromMonth || monthOf(todayISO());
      const payChanged = prev && (Number(prev.salary) !== Number(e.salary) || Number(prev.dailyWage || 0) !== Number(e.dailyWage || 0) || prev.payType !== e.payType);
      const salaryHistory = payChanged
        ? [...(prev.salaryHistory?.length ? prev.salaryHistory : [{ fromMonth: '0000-01', salary: prev.salary, dailyWage: prev.dailyWage || 0, payType: prev.payType }]).filter((h) => h.fromMonth !== fromMonth), { fromMonth, salary: e.salary, dailyWage: e.dailyWage || 0, payType: e.payType }]
        : (prev?.salaryHistory || e.salaryHistory || []);
      const employee = { ...e, salaryHistory };
      return {
        ...state,
        employees: prev ? state.employees.map((x) => (x.id === e.id ? { ...x, ...employee } : x)) : [...state.employees, { active: true, createdAt: Date.now(), ...employee }],
      };
    }
    case 'employee/remove':
      // Soft delete: keep advances/payouts/extras so history survives; restore from trash.
      return { ...state, employees: state.employees.map((e) => (e.id === action.id ? { ...e, deletedAt: Date.now(), wasActive: e.active !== false, active: false } : e)) };
    case 'employee/restore': {
      // Restoring an employee who was active counts toward the cap again.
      const target = state.employees.find((e) => e.id === action.id);
      if (target?.deletedAt && target.wasActive !== false && capReached(state, action)) return state;
      return { ...state, employees: state.employees.map((e) => (e.id === action.id ? { ...e, deletedAt: 0, active: e.wasActive !== false } : e)) };
    }
    case 'advance/add': {
      const a = action.advance;
      // A month that is already paid for this employee is closed.
      if (state.advances.some((x) => x.id === a.id)) return state;
      if (advanceClosedMonths(a, state.payouts).length) return state;
      return { ...state, advances: [...state.advances, { createdAt: Date.now(), note: '', installments: 1, ...a }] };
    }
    case 'advance/remove': {
      const adv = state.advances.find((a) => a.id === action.id);
      if (!adv || advanceClosedMonths(adv, state.payouts).length) return state;
      return { ...state, advances: state.advances.filter((a) => a.id !== action.id) };
    }
    case 'payout/add': {
      const { empId, month, salary, amount, paidAt, days, absent, bonus, leave, prorated, deduction } = action;
      if (payoutFor(state.payouts, empId, month)) return state;
      return { ...state, payouts: [...state.payouts, { id: uid(), empId, month, salary, amount, paidAt: paidAt || todayISO(), ...(days !== undefined ? { days, absent, bonus, leave: leave ?? 0, ...(prorated !== undefined ? { prorated, deduction: deduction ?? 0 } : {}) } : {}) }] };
    }
    case 'extra/set': {
      const { empId, month, absentDays = 0, leaveDays = 0, bonus = 0, absentDates = [], presentDates = [] } = action;
      if (payoutFor(state.payouts, empId, month)) return state; // closed month
      const id = `${empId}_${month}`;
      const rest = (state.extras || []).filter((x) => x.id !== id);
      if (!absentDays && !leaveDays && !bonus && !absentDates.length && !presentDates.length) return { ...state, extras: rest };
      return { ...state, extras: [...rest, { id, empId, month, absentDays, leaveDays, bonus, absentDates, presentDates }] };
    }
    case 'payout/undo':
      return { ...state, payouts: state.payouts.filter((p) => !(p.empId === action.empId && p.month === action.month)) };
    default:
      return state;
  }
}

export function reducer(state, action) {
  const next = reducerInner(state, action);
  if (next === state || action.type === 'replace') return next;
  const detail = action.employee?.name || action.advance?.amount || action.month || action.id || '';
  return withAudit(next, action.type, detail);
}

/** Demo data so the app can be shown to a prospect in 5 seconds. */
export function demoData(month) {
  let n = 0;
  const mk = (name, role, salary) => ({ id: uid(), name, role, phone: '', address: '', nationalId: '', salary, active: true, createdAt: ++n });
  const employees = [mk('محمود السيد', 'جزار', 3500), mk('أحمد علي', 'كاشير', 3000), mk('يوسف حسن', 'توصيل', 2000), mk('كريم عادل', 'عامل', 2500)];
  const adv = (i, day, amount, note) => ({ id: uid(), empId: employees[i].id, date: `${month}-${String(day).padStart(2, '0')}`, amount, note, createdAt: day });
  return {
    version: SCHEMA_VERSION,
    audit: [],
    employees,
    advances: [adv(0, 3, 300, 'سلفة أسبوعية'), adv(0, 10, 300, 'سلفة أسبوعية'), adv(0, 17, 400, ''), adv(1, 5, 500, 'ظروف عائلية'), adv(1, 12, 250, ''), adv(2, 8, 200, ''), adv(2, 15, 300, 'سلفة'), adv(3, 4, 600, 'إيجار')],
    payouts: [],
    extras: [],
  };
}
