// Subscription model (pure logic, no Firebase imports, unit-tested).
//
// The subscription record lives in Firestore at
//   users/{uid}/subscription/current
//   { plan: 'trial'|'monthly'|'yearly', trialStartedAt, expiresAt, email }
// with epoch-millisecond timestamps, and is mirrored in localStorage
// so the plan is known offline.
//
// Plans:
//   free    — signed out, no record, or expired. Local-only, capped
//             at billing.freeEmployeeCap active employees. Data is
//             never deleted; employees above the cap are grandfathered.
//   trial   — 14 days from first sign-in, full features + cloud sync.
//   monthly / yearly — paid, full features + sync while expiresAt
//             is in the future.
import billing from '../billing.config.js';
import brand from '../../brand.config.js';

export const DAY_MS = 24 * 60 * 60 * 1000;
export const PAID_PLANS = ['trial', 'monthly', 'yearly'];

const toMs = (v) => {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (v && typeof v.toMillis === 'function') return v.toMillis(); // Firestore Timestamp
  if (v && typeof v.seconds === 'number') return v.seconds * 1000; // serialized Timestamp
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/** Normalise an untrusted record (Firestore / localStorage) or return null. */
export function normalizeRecord(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (!PAID_PLANS.includes(raw.plan)) return null;
  const expiresAt = toMs(raw.expiresAt);
  if (!expiresAt) return null;
  return {
    plan: raw.plan,
    trialStartedAt: toMs(raw.trialStartedAt) || null,
    expiresAt,
    email: typeof raw.email === 'string' ? raw.email : '',
  };
}

/**
 * Resolve the effective plan from a record at time `now` (epoch ms).
 * Returns { plan, status, canSync, employeeCap, expiresAt, daysLeft }
 * where status is 'free' | 'trial' | 'paid' | 'expired'.
 */
export function resolvePlan(record, now = Date.now()) {
  const rec = normalizeRecord(record);
  const free = (status, extra = {}) => ({
    plan: 'free',
    status,
    canSync: false,
    employeeCap: billing.freeEmployeeCap,
    expiresAt: rec?.expiresAt ?? null,
    daysLeft: 0,
    ...extra,
  });
  if (!rec) return free('free');
  if (rec.expiresAt <= now) return free('expired', { expiredPlan: rec.plan });
  return {
    plan: rec.plan,
    status: rec.plan === 'trial' ? 'trial' : 'paid',
    canSync: true,
    employeeCap: Infinity,
    expiresAt: rec.expiresAt,
    daysLeft: Math.ceil((rec.expiresAt - now) / DAY_MS),
  };
}

/** The record created automatically on a user's first sign-in. */
export function makeTrialRecord(email, now = Date.now()) {
  return {
    plan: 'trial',
    trialStartedAt: now,
    expiresAt: now + billing.trialDays * DAY_MS,
    email: email || '',
  };
}

/** Shape check mirroring firestore.rules: only a valid 14-day trial. */
export function isValidTrialRecord(record, now = Date.now()) {
  const rec = normalizeRecord(record);
  if (!rec || rec.plan !== 'trial' || !rec.trialStartedAt) return false;
  if (rec.expiresAt - rec.trialStartedAt > billing.trialDays * DAY_MS) return false;
  if (rec.expiresAt <= rec.trialStartedAt) return false;
  if (rec.trialStartedAt > now + 5 * 60 * 1000) return false; // clock-skew allowance
  return true;
}

/**
 * Record the admin writes when activating/renewing a subscription.
 * Extends from the current expiry when still active (so paying during
 * the trial does not lose the remaining trial days), else from `now`.
 */
export function activationRecord(existing, months, now = Date.now(), email = '') {
  const rec = normalizeRecord(existing);
  const base = rec && rec.expiresAt > now ? rec.expiresAt : now;
  const d = new Date(base);
  d.setMonth(d.getMonth() + months);
  return {
    plan: months >= 12 ? 'yearly' : 'monthly',
    trialStartedAt: rec?.trialStartedAt ?? null,
    expiresAt: d.getTime(),
    email: email || rec?.email || '',
  };
}

/** Employees that count toward the free cap: active and not in trash. */
export const countActiveEmployees = (employees) =>
  (employees || []).filter((e) => !e.deletedAt && e.active !== false).length;

/**
 * Can one more active employee be added under this resolved plan?
 * Existing employees above the cap are grandfathered (never hidden
 * or deleted); adding simply stays blocked until the count drops
 * below the cap or the user upgrades.
 */
export function canAddEmployee(plan, employees) {
  if (!plan || plan.employeeCap === Infinity) return true;
  return countActiveEmployees(employees) < plan.employeeCap;
}

// ---- localStorage mirror (offline plan knowledge) -------------------
export const mirrorKey = () => brand.storageKey + ':subscription';

export function loadMirror(storage = globalThis.localStorage) {
  try {
    const raw = JSON.parse(storage.getItem(mirrorKey()) || 'null');
    if (!raw || typeof raw.uid !== 'string') return null;
    const record = normalizeRecord(raw.record);
    return record ? { uid: raw.uid, record } : null;
  } catch {
    return null;
  }
}

export function saveMirror(uid, record, storage = globalThis.localStorage) {
  try {
    if (!uid || !normalizeRecord(record)) storage.removeItem(mirrorKey());
    else storage.setItem(mirrorKey(), JSON.stringify({ uid, record: normalizeRecord(record) }));
  } catch {
    /* ignore */
  }
}
