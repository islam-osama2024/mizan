import { describe, it, expect } from 'vitest';
import { employeeMonth } from '../src/lib/calc.js';

// Combined edge cases: the four situations asked for (mid-month start,
// leaving before month end, an advance, a month outside the employment
// period) exercised together with absence, bonus and carry-over, so the
// numbers are pinned end to end. No production code changes in this file.
const adv = (empId, date, amount, extra = {}) => ({ id: `x-${date}-${amount}`, empId, date, amount, createdAt: 1, ...extra });
const ex = (empId, month, extra = {}) => [{ id: `${empId}_${month}`, empId, month, absentDays: 0, leaveDays: 0, bonus: 0, absentDates: [], presentDates: [], ...extra }];

describe('edge: started mid-month, with absence, bonus and an advance', () => {
  const e = { id: 'a', name: 'a', salary: 3000, payType: 'monthly', active: true, startDate: '2026-11-10', weekOff: 5 };
  it('10th to month end: 21 counted days, pro-rated, then absence/bonus/advance', () => {
    const m = employeeMonth(e, [adv('a', '2026-11-12', 400)], [], '2026-11', '2026-12-17', ex('a', '2026-11', { absentDays: 2, bonus: 150 }));
    expect(m.days).toBe(21);
    expect(m.prorated).toBe(2100); // 21/30 of 3000
    expect(m.deduction).toBe(200); // 2 absent days at 3000/30
    expect(m.salary).toBe(2050); // 2100 - 200 + 150 bonus
    expect(m.advancesTotal).toBe(400);
    expect(m.remaining).toBe(1650);
  });
  it('the month before starting earns nothing', () => {
    const m = employeeMonth(e, [], [], '2026-10', '2026-12-17', []);
    expect(m.days).toBe(0);
    expect(m.salary).toBe(0);
    expect(m.remaining).toBe(0);
  });
});

describe('edge: left before month end, advance bigger than the pro-rated salary', () => {
  const e = { id: 'b', name: 'b', salary: 3000, payType: 'monthly', active: true, startDate: '2026-01-01', endDate: '2026-11-20', weekOff: 5 };
  const advances = [adv('b', '2026-11-05', 2500)];
  it('final month pro-rates to the 20th and the excess advance is owed, not negative pay', () => {
    const m = employeeMonth(e, advances, [], '2026-11', '2026-12-17', []);
    expect(m.days).toBe(20);
    expect(m.salary).toBe(2000);
    expect(m.remaining).toBe(0);
    expect(m.overdrawn).toBe(500);
  });
  it('months after leaving earn nothing and the debt stays carried, unchanged', () => {
    for (const month of ['2026-12', '2027-01']) {
      const m = employeeMonth(e, advances, [], month, '2027-01-15', []);
      expect(m.salary).toBe(0);
      expect(m.carryIn).toBe(500);
      expect(m.remaining).toBe(0);
      expect(m.overdrawn).toBe(500);
    }
  });
});

describe('edge: advance boundaries', () => {
  const e = { id: 'c', name: 'c', salary: 2000, payType: 'monthly', active: true, startDate: '2026-11-01' };
  it('an advance exactly equal to the salary leaves exactly zero, nothing carried', () => {
    const m = employeeMonth(e, [adv('c', '2026-11-03', 2000)], [], '2026-11', '2026-11-29', []);
    expect(m.salary).toBe(2000);
    expect(m.remaining).toBe(0);
    expect(m.overdrawn).toBe(0);
  });
  it('an advance dated before the start date still deducts from the first salary', () => {
    const advances = [adv('c', '2026-10-03', 500)];
    const oct = employeeMonth(e, advances, [], '2026-10', '2026-12-17', []);
    expect(oct.salary).toBe(0); // outside the employment period
    expect(oct.overdrawn).toBe(500);
    const nov = employeeMonth(e, advances, [], '2026-11', '2026-12-17', []);
    expect(nov.salary).toBe(2000);
    expect(nov.carryIn).toBe(500);
    expect(nov.remaining).toBe(1500);
  });
  it('installments crossing the year deduct evenly and then stop', () => {
    const g = { id: 'g', name: 'g', salary: 1000, payType: 'monthly', active: true };
    const advances = [adv('g', '2026-12-05', 2400, { installments: 3 })];
    for (const month of ['2026-12', '2027-01', '2027-02']) {
      const m = employeeMonth(g, advances, [], month, '2027-03-15', []);
      expect(m.advancesTotal).toBe(800);
      expect(m.remaining).toBe(200);
    }
    const mar = employeeMonth(g, advances, [], '2027-03', '2027-03-15', []);
    expect(mar.advancesTotal).toBe(0);
    expect(mar.remaining).toBe(1000);
  });
});

describe('edge: same-day employment and daily wage inside a partial month', () => {
  it('monthly, start = end: one counted day = salary/30', () => {
    const e = { id: 'd', name: 'd', salary: 3000, payType: 'monthly', active: true, startDate: '2026-11-15', endDate: '2026-11-15', weekOff: 5 };
    const m = employeeMonth(e, [], [], '2026-11', '2026-12-17', []);
    expect(m.days).toBe(1);
    expect(m.salary).toBe(100);
  });
  it('daily, 10th to 20th: Fridays unpaid, one absence, advance deducted', () => {
    const e = { id: 'e', name: 'e', salary: 0, payType: 'daily', dailyWage: 100, active: true, startDate: '2026-11-10', endDate: '2026-11-20', weekOff: 5 };
    const m = employeeMonth(e, [adv('e', '2026-11-12', 300)], [], '2026-11', '2026-12-17', ex('e', '2026-11', { absentDays: 1 }));
    expect(m.days).toBe(11);
    expect(m.paidDays).toBe(8); // 11 - 2 Fridays - 1 absent
    expect(m.salary).toBe(800);
    expect(m.remaining).toBe(500);
  });
});

describe('edge: leap February', () => {
  it('a fully covered leap February pays the full salary', () => {
    const e = { id: 'f', name: 'f', salary: 3000, payType: 'monthly', active: true, startDate: '2028-02-01' };
    const m = employeeMonth(e, [], [], '2028-02', '2028-03-01', []);
    expect(m.days).toBe(29);
    expect(m.salary).toBe(3000);
  });
  it('starting on 29 February counts one day', () => {
    const e = { id: 'f', name: 'f', salary: 3000, payType: 'monthly', active: true, startDate: '2028-02-29' };
    const m = employeeMonth(e, [], [], '2028-02', '2028-03-01', []);
    expect(m.days).toBe(1);
    expect(m.salary).toBe(100);
  });
});
