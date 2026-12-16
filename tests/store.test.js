import { describe, it, expect } from 'vitest';
import { reducer, sanitize, emptyData, load, save, demoData, backupKey } from '../src/lib/store.js';
import { monthCsv } from '../src/lib/csv.js';
import { monthSummary } from '../src/lib/calc.js';

const base = () => ({ ...emptyData(), employees: [{ id: 'a', name: 'Ali', role: '', phone: '', address: '', nationalId: '', salary: 2000, active: true, createdAt: 1 }] });
const memory = () => { const m = {}; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = v; } }; };

describe('reducer', () => {
  it('adds and removes an advance', () => {
    let s = reducer(base(), { type: 'advance/add', advance: { id: 'x', empId: 'a', date: '2026-11-03', amount: 200 } });
    expect(s.advances).toHaveLength(1);
    s = reducer(s, { type: 'advance/remove', id: 'x' });
    expect(s.advances).toHaveLength(0);
  });
  it('rejects advances and deletions in a paid month', () => {
    let s = reducer(base(), { type: 'advance/add', advance: { id: 'x', empId: 'a', date: '2026-11-03', amount: 200 } });
    s = reducer(s, { type: 'payout/add', empId: 'a', month: '2026-11', salary: 2000, amount: 1800, paidAt: '2026-11-30' });
    const s2 = reducer(s, { type: 'advance/add', advance: { id: 'y', empId: 'a', date: '2026-11-20', amount: 50 } });
    expect(s2).toBe(s);
    expect(reducer(s, { type: 'advance/remove', id: 'x' })).toBe(s);
    const s3 = reducer(s, { type: 'payout/undo', empId: 'a', month: '2026-11' });
    expect(s3.payouts).toHaveLength(0);
  });
  it('cannot pay the same month twice', () => {
    let s = reducer(base(), { type: 'payout/add', empId: 'a', month: '2026-11', salary: 2000, amount: 2000, paidAt: '2026-11-30' });
    s = reducer(s, { type: 'payout/add', empId: 'a', month: '2026-11', salary: 2000, amount: 2000, paidAt: '2026-11-30' });
    expect(s.payouts).toHaveLength(1);
  });
  it('deleting an employee soft-deletes and keeps their records', () => {
    let s = reducer(base(), { type: 'advance/add', advance: { id: 'x', empId: 'a', date: '2026-11-03', amount: 200 } });
    s = reducer(s, { type: 'employee/remove', id: 'a' });
    expect(s.employees).toHaveLength(1);
    expect(s.advances).toHaveLength(1);
    expect(s.employees[0].deletedAt).toBeGreaterThan(0);
  });
});

describe('storage and import validation', () => {
  it('round-trips through storage', () => {
    const st = memory();
    const d = demoData('2026-11');
    save(d, st);
    expect(load(st).employees).toHaveLength(4);
  });
  it('rejects malformed backups', () => {
    expect(() => sanitize(null)).toThrow();
    expect(() => sanitize({ employees: [], advances: [] })).toThrow();
    expect(() => sanitize({ ...base(), advances: [{ id: 'x', empId: 'ghost', date: '2026-11-03', amount: 1 }] })).toThrow();
    expect(() => sanitize({ ...base(), advances: [{ id: 'x', empId: 'a', date: 'yesterday', amount: 1 }] })).toThrow();
    expect(() => sanitize({ ...base(), advances: [{ id: 'x', empId: 'a', date: '2026-11-03', amount: -5 }] })).toThrow();
  });
  it('falls back to empty data on corrupt storage', () => {
    const st = memory();
    st.setItem('mizan-hero-chicken-v1', '{oops');
    expect(load(st).employees).toEqual([]);
  });
  it('strips non-digits from national id', () => {
    const d = sanitize({ ...base(), employees: [{ ...base().employees[0], nationalId: '2990-1010 123456' }] });
    expect(d.employees[0].nationalId).toBe('29901010123456');
  });
});

describe('csv export', () => {
  it('neutralises formula injection and never includes the national id', () => {
    const d = base();
    d.employees[0].name = '=HYPERLINK("x")';
    d.employees[0].nationalId = '29901010123456';
    const csv = monthCsv(monthSummary(d.employees, [], [], '2026-11'), 'en');
    expect(csv).toContain("\"'=HYPERLINK");
    expect(csv).not.toContain('29901010123456');
  });
});

describe('employment dates', () => {
  it('keeps valid dates and drops junk', () => {
    const d = sanitize({ version: 1, employees: [{ id: 'a', name: 'X', salary: 1, startDate: '2026-11-20', endDate: 'nope' }], advances: [], payouts: [] });
    expect(d.employees[0].startDate).toBe('2026-11-20');
    expect(d.employees[0].endDate).toBe('');
  });
  it('old data without dates still loads', () => {
    const d = sanitize({ version: 1, employees: [{ id: 'a', name: 'X', salary: 1 }], advances: [], payouts: [] });
    expect(d.employees[0].startDate).toBe('');
  });
});

describe('pay type', () => {
  it('keeps daily wage for daily employees and defaults to monthly', () => {
    const d = sanitize({ version: 1, employees: [{ id: 'a', name: 'X', salary: 0, payType: 'daily', dailyWage: 150 }, { id: 'b', name: 'Y', salary: 1000 }], advances: [], payouts: [] });
    expect(d.employees[0].payType).toBe('daily');
    expect(d.employees[0].dailyWage).toBe(150);
    expect(d.employees[1].payType).toBe('monthly');
    expect(d.employees[1].dailyWage).toBe(0);
  });
});

describe('extras (absence and incentive)', () => {
  const base = () => sanitize({ version: 1, employees: [{ id: 'a', name: 'X', salary: 1000 }], advances: [], payouts: [] });
  it('old data without extras loads as empty', () => expect(base().extras).toEqual([]));
  it('set, update and clear', () => {
    let s = reducer(base(), { type: 'extra/set', empId: 'a', month: '2026-11', absentDays: 2, bonus: 100 });
    expect(s.extras).toHaveLength(1);
    s = reducer(s, { type: 'extra/set', empId: 'a', month: '2026-11', absentDays: 0, bonus: 250 });
    expect(s.extras).toHaveLength(1);
    expect(s.extras[0].bonus).toBe(250);
    s = reducer(s, { type: 'extra/set', empId: 'a', month: '2026-11', absentDays: 0, bonus: 0 });
    expect(s.extras).toHaveLength(0);
  });
  it('a closed month rejects changes', () => {
    const s0 = { ...base(), payouts: [{ id: 'p', empId: 'a', month: '2026-11', salary: 1000, amount: 1000, paidAt: '2026-11-30' }] };
    expect(reducer(s0, { type: 'extra/set', empId: 'a', month: '2026-11', absentDays: 0, bonus: 50 })).toBe(s0);
  });
  it('survives sanitize and soft delete', () => {
    let s = reducer(base(), { type: 'extra/set', empId: 'a', month: '2026-11', absentDays: 1, bonus: 10 });
    expect(sanitize(JSON.parse(JSON.stringify(s))).extras).toHaveLength(1);
    s = reducer(s, { type: 'employee/remove', id: 'a' });
    expect(s.extras).toHaveLength(1);
  });
});

describe('internal backup and csv extras', () => {
  it('keeps the previous good copy before overwriting and recovers from it', () => {
    const st = memory();
    const first = base();
    save(first, st);
    const second = base(); second.employees[0].name = 'Changed';
    save(second, st);
    expect(JSON.parse(st.getItem(backupKey())).employees[0].name).toBe('Ali');
    st.setItem('mizan-hero-chicken-v1', '{corrupt');
    expect(load(st).employees[0].name).toBe('Ali');
  });
  it('csv figures match the screen when extras are passed', () => {
    const d = base(); d.employees[0].salary = 3000;
    d.advances = [{ id: 'a', empId: 'a', date: '2026-11-05', amount: 300, createdAt: 1 }];
    d.extras = [{ id: 'a_2026-11', empId: 'a', month: '2026-11', absentDays: 2, leaveDays: 0, bonus: 300, absentDates: [], presentDates: [] }];
    const summary = monthSummary(d.employees, d.advances, d.payouts, '2026-11', '2026-11-29', d.extras);
    expect(summary.rows[0].salary).toBe(3100);
    expect(summary.rows[0].remaining).toBe(2800);
    const csv = monthCsv(summary, 'en');
    expect(csv).toContain('3100');
    expect(csv).toContain('2800');
  });
});

describe('import validation, soft delete, audit', () => {
  it('rejects impossible dates and duplicate payout/national id', () => {
    const d = base();
    expect(() => sanitize({ ...d, advances: [{ id: 'x', empId: 'a', date: '2026-02-30', amount: 10 }] })).toThrow();
    expect(() => sanitize({ ...d, payouts: [
      { id: 'p1', empId: 'a', month: '2026-11', salary: 1, amount: 1, paidAt: '2026-11-30' },
      { id: 'p2', empId: 'a', month: '2026-11', salary: 1, amount: 1, paidAt: '2026-11-30' },
    ] })).toThrow();
    expect(() => sanitize({ ...d, employees: [...d.employees, { ...d.employees[0], id: 'b', nationalId: '12345678901234' }, { ...d.employees[0], id: 'c', nationalId: '12345678901234' }] })).toThrow();
  });
  it('soft delete keeps history and restore brings employee back, with audit entries', () => {
    let st = { ...base(), advances: [{ id: 'x', empId: 'a', date: '2026-11-03', amount: 100, createdAt: 1 }] };
    st = reducer(st, { type: 'employee/remove', id: 'a' });
    expect(st.employees[0].deletedAt).toBeGreaterThan(0);
    expect(st.advances).toHaveLength(1);
    st = reducer(st, { type: 'employee/restore', id: 'a' });
    expect(st.employees[0].deletedAt).toBe(0);
    expect(st.audit.map((a) => a.action)).toEqual(['employee/remove', 'employee/restore']);
  });
});
