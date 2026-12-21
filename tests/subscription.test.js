import { describe, it, expect } from 'vitest';
import {
  DAY_MS, resolvePlan, makeTrialRecord, isValidTrialRecord,
  activationRecord, countActiveEmployees, canAddEmployee,
  loadMirror, saveMirror, normalizeRecord,
} from '../src/lib/subscription.js';
import { reducer, emptyData } from '../src/lib/store.js';
import billing from '../src/billing.config.js';

const NOW = Date.UTC(2026, 11, 21, 12, 0, 0);
const emp = (id, extra = {}) => ({ id, name: id, salary: 1000, active: true, createdAt: 1, ...extra });
const team = (n) => Array.from({ length: n }, (_, i) => emp('e' + i));

describe('resolvePlan', () => {
  it('no record = free, local-only, capped', () => {
    const p = resolvePlan(null, NOW);
    expect(p.plan).toBe('free');
    expect(p.status).toBe('free');
    expect(p.canSync).toBe(false);
    expect(p.employeeCap).toBe(billing.freeEmployeeCap);
  });

  it('junk record = free', () => {
    expect(resolvePlan({ plan: 'gold', expiresAt: NOW + DAY_MS }, NOW).plan).toBe('free');
    expect(resolvePlan({ plan: 'monthly' }, NOW).plan).toBe('free');
    expect(resolvePlan('nope', NOW).plan).toBe('free');
  });

  it('active trial = full features + sync, days left counted', () => {
    const rec = makeTrialRecord('a@b.com', NOW);
    const p = resolvePlan(rec, NOW + 4 * DAY_MS);
    expect(p.plan).toBe('trial');
    expect(p.status).toBe('trial');
    expect(p.canSync).toBe(true);
    expect(p.employeeCap).toBe(Infinity);
    expect(p.daysLeft).toBe(10);
  });

  it('active paid plans sync and are uncapped', () => {
    for (const plan of ['monthly', 'yearly']) {
      const p = resolvePlan({ plan, trialStartedAt: NOW, expiresAt: NOW + 30 * DAY_MS, email: 'a@b.com' }, NOW);
      expect(p.status).toBe('paid');
      expect(p.canSync).toBe(true);
      expect(p.employeeCap).toBe(Infinity);
    }
  });

  it('expired trial/paid falls back to free, sync stops, cap returns', () => {
    const rec = makeTrialRecord('a@b.com', NOW);
    const p = resolvePlan(rec, NOW + 14 * DAY_MS + 1);
    expect(p.plan).toBe('free');
    expect(p.status).toBe('expired');
    expect(p.expiredPlan).toBe('trial');
    expect(p.canSync).toBe(false);
    expect(p.employeeCap).toBe(billing.freeEmployeeCap);
    const paid = resolvePlan({ plan: 'yearly', expiresAt: NOW - 1, email: '' }, NOW);
    expect(paid.status).toBe('expired');
    expect(paid.expiredPlan).toBe('yearly');
  });

  it('expiry exactly at now counts as expired', () => {
    expect(resolvePlan({ plan: 'monthly', expiresAt: NOW, email: '' }, NOW).status).toBe('expired');
  });

  it('accepts Firestore Timestamp-shaped expiry', () => {
    const rec = { plan: 'monthly', expiresAt: { seconds: (NOW + DAY_MS) / 1000 }, email: '' };
    expect(resolvePlan(rec, NOW).canSync).toBe(true);
    expect(normalizeRecord(rec).expiresAt).toBe(NOW + DAY_MS);
  });
});

describe('trial auto-start record', () => {
  it('is a valid 14-day trial', () => {
    const rec = makeTrialRecord('a@b.com', NOW);
    expect(rec.plan).toBe('trial');
    expect(rec.trialStartedAt).toBe(NOW);
    expect(rec.expiresAt - rec.trialStartedAt).toBe(14 * DAY_MS);
    expect(isValidTrialRecord(rec, NOW)).toBe(true);
  });

  it('rejects longer-than-14-day, paid-plan, and future-dated trials', () => {
    expect(isValidTrialRecord({ plan: 'trial', trialStartedAt: NOW, expiresAt: NOW + 15 * DAY_MS, email: '' }, NOW)).toBe(false);
    expect(isValidTrialRecord({ plan: 'monthly', trialStartedAt: NOW, expiresAt: NOW + DAY_MS, email: '' }, NOW)).toBe(false);
    expect(isValidTrialRecord({ plan: 'trial', trialStartedAt: NOW + DAY_MS, expiresAt: NOW + 15 * DAY_MS, email: '' }, NOW)).toBe(false);
    expect(isValidTrialRecord(null, NOW)).toBe(false);
  });
});

describe('activationRecord (admin)', () => {
  it('activates monthly/yearly from now when no record exists', () => {
    const m = activationRecord(null, 1, NOW, 'a@b.com');
    expect(m.plan).toBe('monthly');
    expect(m.email).toBe('a@b.com');
    expect(new Date(m.expiresAt).getUTCMonth()).toBe(0); // Jan 2027
    const y = activationRecord(null, 12, NOW);
    expect(y.plan).toBe('yearly');
    expect(new Date(y.expiresAt).getUTCFullYear()).toBe(2027);
  });

  it('extends from current expiry while trial/paid is still active', () => {
    const trial = makeTrialRecord('a@b.com', NOW); // ends NOW+14d
    const paid = activationRecord(trial, 1, NOW + 4 * DAY_MS);
    expect(paid.expiresAt).toBeGreaterThan(trial.expiresAt + 27 * DAY_MS);
    expect(paid.trialStartedAt).toBe(NOW);
    expect(paid.email).toBe('a@b.com');
  });

  it('restarts from now when the old record already expired', () => {
    const old = { plan: 'monthly', trialStartedAt: NOW - 90 * DAY_MS, expiresAt: NOW - DAY_MS, email: 'a@b.com' };
    const renewed = activationRecord(old, 1, NOW);
    expect(renewed.expiresAt).toBeGreaterThan(NOW + 27 * DAY_MS);
  });
});

describe('employee cap', () => {
  const free = resolvePlan(null, NOW);
  const paid = resolvePlan({ plan: 'monthly', expiresAt: NOW + DAY_MS, email: '' }, NOW);

  it('counts only active, non-deleted employees', () => {
    const list = [emp('a'), emp('b', { active: false }), emp('c', { deletedAt: 123 }), emp('d')];
    expect(countActiveEmployees(list)).toBe(2);
  });

  it('free plan blocks adding at the cap, paid never blocks', () => {
    expect(canAddEmployee(free, team(4))).toBe(true);
    expect(canAddEmployee(free, team(5))).toBe(false);
    expect(canAddEmployee(paid, team(50))).toBe(true);
  });

  it('grandfathered: above-cap employees stay, adding stays blocked', () => {
    expect(canAddEmployee(free, team(8))).toBe(false);
    expect(countActiveEmployees(team(8))).toBe(8); // nobody removed
  });
});

describe('reducer cap enforcement', () => {
  const stateWith = (n) => ({ ...emptyData(), employees: team(n) });
  const save = (employee, cap) => ({ type: 'employee/save', employee, employeeCap: cap });

  it('rejects a new active employee at the cap (same state returned)', () => {
    const s = stateWith(5);
    expect(reducer(s, save(emp('new'), 5))).toBe(s);
  });

  it('allows adding below the cap and with no cap', () => {
    expect(reducer(stateWith(4), save(emp('new'), 5)).employees).toHaveLength(5);
    expect(reducer(stateWith(9), save(emp('new'), Infinity)).employees).toHaveLength(10);
    expect(reducer(stateWith(9), { type: 'employee/save', employee: emp('new') }).employees).toHaveLength(10);
  });

  it('editing an existing employee is never blocked by the cap', () => {
    const s = stateWith(6);
    const next = reducer(s, save({ ...s.employees[0], salary: 9999 }, 5));
    expect(next.employees[0].salary).toBe(9999);
  });

  it('reactivating an inactive employee at the cap is rejected', () => {
    const s = { ...emptyData(), employees: [...team(5), emp('off', { active: false })] };
    expect(reducer(s, save(emp('off', { active: true }), 5))).toBe(s);
    // ...but saving them still inactive is fine
    expect(reducer(s, save(emp('off', { active: false, salary: 5 }), 5)).employees.find((e) => e.id === 'off').salary).toBe(5);
  });

  it('restoring a was-active employee at the cap is rejected; was-inactive is fine', () => {
    const s = { ...emptyData(), employees: [...team(5), emp('gone', { deletedAt: 9, active: false, wasActive: true }), emp('gone2', { deletedAt: 9, active: false, wasActive: false })] };
    expect(reducer(s, { type: 'employee/restore', id: 'gone', employeeCap: 5 })).toBe(s);
    const next = reducer(s, { type: 'employee/restore', id: 'gone2', employeeCap: 5 });
    expect(next.employees.find((e) => e.id === 'gone2').deletedAt).toBe(0);
  });
});

describe('localStorage mirror', () => {
  const memory = () => {
    const m = {};
    return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = v; }, removeItem: (k) => { delete m[k]; } };
  };

  it('round-trips uid + record', () => {
    const st = memory();
    const rec = makeTrialRecord('a@b.com', NOW);
    saveMirror('uid1', rec, st);
    expect(loadMirror(st)).toEqual({ uid: 'uid1', record: rec });
  });

  it('returns null for missing/corrupt mirror and clears on invalid save', () => {
    const st = memory();
    expect(loadMirror(st)).toBeNull();
    saveMirror('uid1', makeTrialRecord('a@b.com', NOW), st);
    saveMirror(null, null, st);
    expect(loadMirror(st)).toBeNull();
  });
});
