import { describe, it, expect } from 'vitest';
import { sanitize, load, reducer } from '../src/lib/store.js';
import { employeeMonth, advanceClosedMonths } from '../src/lib/calc.js';
import config from '../brand.config.js';

// Shape written by older versions: no extras/audit collections, advances
// without installments/note/createdAt, employees without the newer fields,
// and a payout without the frozen breakdown.
const legacy = () => ({
  version: 1,
  employees: [{ id: 'a', name: 'Ali', salary: 3000, active: true }],
  advances: [
    { id: 'x', empId: 'a', date: '2026-11-05', amount: 500 },
    { id: 'y', empId: 'a', date: '2026-12-05', amount: 300 },
  ],
  payouts: [{ id: 'p', empId: 'a', month: '2026-12', salary: 3000, amount: 2700, paidAt: '2026-12-31' }],
});

describe('advance deduction', () => {
  it('deducts the advance from the salary of its month only', () => {
    const d = sanitize(legacy());
    const nov = employeeMonth(d.employees[0], d.advances, d.payouts, '2026-11', '2026-11-29', d.extras);
    expect(nov.salary).toBe(3000);
    expect(nov.advancesTotal).toBe(500);
    expect(nov.remaining).toBe(2500);
  });

  it('an installment reaching into a paid month is a closed-month conflict', () => {
    const d = sanitize(legacy());
    const candidate = { id: 'z', empId: 'a', date: '2026-11-20', amount: 900, installments: 2 };
    // November itself is open, but the second installment lands in paid December.
    expect(advanceClosedMonths(candidate, d.payouts)).toEqual(['2026-12']);
    expect(reducer(d, { type: 'advance/add', advance: candidate })).toBe(d);
    const oneShot = { ...candidate, installments: 1 };
    expect(advanceClosedMonths(oneShot, d.payouts)).toEqual([]);
    expect(reducer(d, { type: 'advance/add', advance: oneShot }).advances).toHaveLength(3);
  });
});

describe('legacy data migration keeps every existing number', () => {
  it('defaults the missing fields without touching amounts', () => {
    const d = sanitize(legacy());
    expect(d.extras).toEqual([]);
    expect(d.audit).toEqual([]);
    expect(d.advances[0]).toMatchObject({ amount: 500, note: '', installments: 1, createdAt: 0 });
    expect(d.employees[0]).toMatchObject({ payType: 'monthly', dailyWage: 0, weekOff: null, attendance: 'auto', deletedAt: 0, salaryHistory: [] });
  });

  it('migrated legacy data computes exactly like the explicit modern shape', () => {
    const migrated = sanitize(legacy());
    const modern = sanitize({
      version: 1,
      employees: [{ id: 'a', name: 'Ali', role: '', phone: '', address: '', nationalId: '', startDate: '', endDate: '', createdAt: 0, salary: 3000, payType: 'monthly', dailyWage: 0, weekOff: null, attendance: 'auto', active: true, deletedAt: 0, wasActive: true, salaryHistory: [] }],
      advances: [
        { id: 'x', empId: 'a', date: '2026-11-05', amount: 500, note: '', installments: 1, createdAt: 0 },
        { id: 'y', empId: 'a', date: '2026-12-05', amount: 300, note: '', installments: 1, createdAt: 0 },
      ],
      payouts: [{ id: 'p', empId: 'a', month: '2026-12', salary: 3000, amount: 2700, paidAt: '2026-12-31' }],
      extras: [],
      audit: [],
    });
    expect(migrated).toEqual(modern);
    for (const month of ['2026-11', '2026-12', '2027-01']) {
      const a = employeeMonth(migrated.employees[0], migrated.advances, migrated.payouts, month, '2027-01-15', migrated.extras);
      const b = employeeMonth(modern.employees[0], modern.advances, modern.payouts, month, '2027-01-15', modern.extras);
      expect([a.salary, a.advancesTotal, a.carryIn, a.remaining, a.overdrawn])
        .toEqual([b.salary, b.advancesTotal, b.carryIn, b.remaining, b.overdrawn]);
    }
    // The closed December stays frozen at the paid snapshot.
    const dec = employeeMonth(migrated.employees[0], migrated.advances, migrated.payouts, '2026-12', '2027-01-15', migrated.extras);
    expect(dec.salary).toBe(3000);
    expect(dec.remaining).toBe(2700);
  });

  it('legacy JSON in storage loads through migration, numbers intact', () => {
    const m = { [config.storageKey]: JSON.stringify(legacy()) };
    const storage = { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = v; } };
    const d = load(storage);
    expect(d.advances.map((a) => a.amount)).toEqual([500, 300]);
    expect(employeeMonth(d.employees[0], d.advances, d.payouts, '2026-11', '2026-11-29', d.extras).remaining).toBe(2500);
  });
});
