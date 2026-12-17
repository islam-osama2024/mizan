import { describe, it, expect } from 'vitest';
import { sanitize } from '../src/lib/store.js';
import { makeBackup, parseBackup, fullCsv, BACKUP_KIND } from '../src/lib/backup.js';
import { employeeMonth } from '../src/lib/calc.js';

const full = () => sanitize({
  version: 1,
  employees: [
    { id: 'a', name: 'Ali', role: 'cashier', phone: '0100', nationalId: '29901010123456', salary: 3000, startDate: '2026-11-10', weekOff: 5, salaryHistory: [{ fromMonth: '0000-01', salary: 3000, dailyWage: 0, payType: 'monthly' }] },
    { id: 'b', name: '=HYPERLINK("x")', salary: 0, payType: 'daily', dailyWage: 100, startDate: '2026-11-01', deletedAt: 123, active: false, wasActive: true },
  ],
  advances: [{ id: 'x', empId: 'a', date: '2026-11-12', amount: 600, installments: 2, note: 'rent', createdAt: 7 }],
  payouts: [{ id: 'p', empId: 'a', month: '2026-10', salary: 3000, amount: 3000, paidAt: '2026-10-31', days: 31, absent: 0, bonus: 0, leave: 0, prorated: 3000, deduction: 0 }],
  extras: [{ id: 'a_2026-11', empId: 'a', month: '2026-11', absentDays: 1, leaveDays: 0, bonus: 200, absentDates: [], presentDates: [] }],
  audit: [{ id: 'au1', at: 42, action: 'advance/add', detail: '600' }],
});
const prefs = { lang: 'en', theme: 'dark', shopName: 'Hero Chicken', localOnly: true };

describe('full JSON backup', () => {
  it('round-trips every collection and the shop prefs exactly', () => {
    const data = full();
    const file = JSON.stringify(makeBackup(data, prefs, '2026-12-17T00:00:00.000Z'));
    const restored = parseBackup(file);
    expect(restored.data).toEqual(data);
    // Device-only prefs (localOnly) are not part of the shop backup.
    expect(restored.prefs).toEqual({ lang: 'en', theme: 'dark', shopName: 'Hero Chicken' });
    expect(JSON.parse(file).kind).toBe(BACKUP_KIND);
  });

  it('restored data computes the same numbers as before the backup', () => {
    const data = full();
    const restored = parseBackup(JSON.stringify(makeBackup(data, prefs))).data;
    for (const month of ['2026-10', '2026-11', '2026-12']) {
      const before = employeeMonth(data.employees[0], data.advances, data.payouts, month, '2026-12-17', data.extras);
      const after = employeeMonth(restored.employees[0], restored.advances, restored.payouts, month, '2026-12-17', restored.extras);
      expect([after.salary, after.advancesTotal, after.carryIn, after.remaining, after.overdrawn])
        .toEqual([before.salary, before.advancesTotal, before.carryIn, before.remaining, before.overdrawn]);
    }
    // November: started on the 10th (21 counted days = 2100), 1 absent day
    // (-100), bonus 200, first of 2 advance installments (-300).
    const nov = employeeMonth(restored.employees[0], restored.advances, restored.payouts, '2026-11', '2026-12-17', restored.extras);
    expect(nov.salary).toBe(2200);
    expect(nov.remaining).toBe(1900);
  });

  it('still imports a legacy raw-data backup, with no prefs to apply', () => {
    const legacy = { version: 1, employees: [{ id: 'a', name: 'Ali', salary: 3000 }], advances: [{ id: 'x', empId: 'a', date: '2026-11-05', amount: 500 }], payouts: [] };
    const restored = parseBackup(JSON.stringify(legacy));
    expect(restored.prefs).toBeNull();
    expect(restored.data.advances[0]).toMatchObject({ amount: 500, installments: 1 });
    expect(employeeMonth(restored.data.employees[0], restored.data.advances, [], '2026-11', '2026-11-29', []).remaining).toBe(2500);
  });

  it('round-trips duplicate national IDs the app itself exported', () => {
    const data = full();
    data.employees[1].nationalId = data.employees[0].nationalId;
    const file = JSON.stringify(makeBackup(data, prefs));
    const restored = parseBackup(file);
    expect(restored.data).toEqual(data);
    expect(restored.data.employees.map((e) => e.nationalId)).toEqual(['29901010123456', '29901010123456']);
    // Legacy raw backups with the same duplicate restore too.
    expect(parseBackup(JSON.stringify(data)).data).toEqual(data);
  });

  it('rejects invalid files and invalid records inside an envelope', () => {
    expect(() => parseBackup('{oops')).toThrow();
    expect(() => parseBackup(JSON.stringify({ kind: BACKUP_KIND, data: { employees: [] } }))).toThrow();
    const bad = makeBackup(full(), prefs);
    bad.data.advances[0].date = '2026-02-30';
    expect(() => parseBackup(JSON.stringify(bad))).toThrow();
  });
});

describe('full CSV export', () => {
  it('contains every collection and record, including trash and audit', () => {
    const csv = fullCsv(full());
    for (const section of ['employees', 'advances', 'payouts', 'extras', 'audit']) {
      expect(csv).toContain(`"section","${section}"`);
    }
    expect(csv).toContain('"Ali"');
    expect(csv).toContain('"29901010123456"'); // full backup: national id included
    expect(csv).toContain('"rent"');
    expect(csv).toContain('"2026-10"');
    expect(csv).toContain('"advance/add"');
    expect(csv).toContain('"123"'); // soft-deleted employee kept, with deletedAt
    expect(csv).toContain('"wasActive"');
    expect(csv).toContain('"123","true"'); // restore knows he was active before deletion
    expect(csv).toContain('salaryHistory');
  });

  it('neutralises spreadsheet formula injection', () => {
    expect(fullCsv(full())).toContain('"\'=HYPERLINK');
  });
});
