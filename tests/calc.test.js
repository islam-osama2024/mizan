import { describe, it, expect } from 'vitest';
import { money, parseAmount, addMonths, monthOf, employeeMonth, monthSummary, normalizeDigits, validNationalId } from '../src/lib/calc.js';

const emp = (id, salary, extra = {}) => ({ id, name: id, salary, active: true, ...extra });
const adv = (empId, date, amount, n = 0) => ({ id: `${empId}${date}${amount}${n}`, empId, date, amount, createdAt: n });

describe('money helpers', () => {
  it('avoids float drift', () => expect(money(0.1 + 0.2)).toBe(0.3));
  it('parses Arabic digits, separators and junk', () => {
    expect(parseAmount('٢٠٠')).toBe(200);
    expect(parseAmount('1,500.50')).toBe(1500.5);
    expect(parseAmount('12٫5')).toBe(12.5);
    expect(parseAmount('')).toBeNaN();
    expect(parseAmount('abc')).toBeNaN();
    expect(parseAmount('-5')).toBeNaN();
  });
  it('adds months across years', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(monthOf('2026-11-28')).toBe('2026-11');
  });
  it('validates national id', () => {
    expect(normalizeDigits('٢٩٩٠١٠١٠١٢٣٤٥٦')).toBe('29901010123456');
    expect(validNationalId('29901010123456')).toBe(true);
    expect(validNationalId('')).toBe(true);
    expect(validNationalId('123')).toBe(false);
  });
});

describe('the example from the spec: salary 2000, advance 200 then 300', () => {
  const e = emp('a', 2000);
  it('200 advance -> 1800 remaining', () => {
    const r = employeeMonth(e, [adv('a', '2026-11-03', 200)], [], '2026-11');
    expect(r.remaining).toBe(1800);
  });
  it('plus 300 -> 1500 remaining', () => {
    const r = employeeMonth(e, [adv('a', '2026-11-03', 200), adv('a', '2026-11-10', 300)], [], '2026-11');
    expect(r.advancesTotal).toBe(500);
    expect(r.remaining).toBe(1500);
  });
  it('advances from another month do not count', () => {
    const r = employeeMonth(e, [adv('a', '2026-10-30', 999)], [], '2026-11');
    expect(r.remaining).toBe(2000);
  });
  it('advances over the salary never produce a negative payout', () => {
    const r = employeeMonth(e, [adv('a', '2026-11-03', 2500)], [], '2026-11');
    expect(r.remaining).toBe(0);
    expect(r.overdrawn).toBe(500);
  });
});

describe('month summary and drawer total', () => {
  const emps = [emp('a', 2000), emp('b', 3000)];
  const advs = [adv('a', '2026-11-03', 200), adv('a', '2026-11-10', 300), adv('b', '2026-11-05', 500)];
  it('before paying anyone: drawer = advances only', () => {
    const s = monthSummary(emps, advs, [], '2026-11');
    expect(s.totalSalaries).toBe(5000);
    expect(s.totalAdvances).toBe(1000);
    expect(s.totalRemaining).toBe(4000);
    expect(s.drawerOut).toBe(1000);
    expect(s.stillDue).toBe(4000);
  });
  it('after paying a: drawer = advances + a remaining', () => {
    const payouts = [{ id: 'p', empId: 'a', month: '2026-11', salary: 2000, amount: 1500, paidAt: '2026-11-30' }];
    const s = monthSummary(emps, advs, payouts, '2026-11');
    expect(s.drawerOut).toBe(1000 + 1500);
    expect(s.stillDue).toBe(2500);
    expect(s.paidCount).toBe(1);
    expect(s.allPaid).toBe(false);
  });
  it('after paying everyone the month is closed and drawer = total salaries', () => {
    const payouts = [
      { id: 'p1', empId: 'a', month: '2026-11', salary: 2000, amount: 1500, paidAt: '2026-11-30' },
      { id: 'p2', empId: 'b', month: '2026-11', salary: 3000, amount: 2500, paidAt: '2026-11-30' },
    ];
    const s = monthSummary(emps, advs, payouts, '2026-11');
    expect(s.allPaid).toBe(true);
    expect(s.drawerOut).toBe(5000);
    expect(s.stillDue).toBe(0);
  });
  it('a paid month keeps its snapshot when the salary changes later', () => {
    const payouts = [{ id: 'p', empId: 'a', month: '2026-11', salary: 2000, amount: 1500, paidAt: '2026-11-30' }];
    const raised = [emp('a', 5000), emp('b', 3000)];
    const r = employeeMonth(raised[0], advs, payouts, '2026-11');
    expect(r.salary).toBe(2000);
    expect(r.remaining).toBe(1500);
    expect(employeeMonth(raised[0], advs, payouts, '2026-12').salary).toBe(5000);
  });
  it('archived employees only show in months where they have activity', () => {
    const e2 = [emp('a', 2000, { active: false })];
    expect(monthSummary(e2, advs, [], '2026-12').rows).toHaveLength(0);
    expect(monthSummary(e2, advs, [], '2026-11').rows).toHaveLength(1);
  });
});

import { daysWorked, validISODate } from '../src/lib/calc.js';
describe('days worked', () => {
  it('counts end minus start: 20th to 25th is 5 days', () => expect(daysWorked('2026-11-20', '2026-11-25', '2026-12-01')).toBe(5));
  it('same day is 0', () => expect(daysWorked('2026-11-20', '2026-11-20', '2026-12-01')).toBe(0));
  it('counts to today when there is no end date', () => expect(daysWorked('2026-11-20', '', '2026-11-28')).toBe(8));
  it('crosses months and leap years', () => {
    expect(daysWorked('2026-10-30', '2026-11-02', '2027-01-01')).toBe(3);
    expect(daysWorked('2028-02-27', '2028-03-01', '2028-03-02')).toBe(3);
  });
  it('null without a start, 0 if backwards', () => {
    expect(daysWorked('', '', '2026-11-28')).toBeNull();
    expect(daysWorked('2026-11-25', '2026-11-20', '2026-11-28')).toBe(0);
  });
  it('validates ISO dates', () => {
    expect(validISODate('')).toBe(true);
    expect(validISODate('2026-02-30x')).toBe(false);
    expect(validISODate('2026-11-20')).toBe(true);
  });
});

import { monthDaysWorked } from '../src/lib/calc.js';
describe('daily wage employees', () => {
  const d = (extra) => ({ id: 'd', name: 'd', salary: 0, payType: 'daily', dailyWage: 150, active: true, ...extra });
  it('days inside a month: 20th to 25th is 5', () => expect(monthDaysWorked(d({ startDate: '2026-11-20', endDate: '2026-11-25' }), '2026-11', '2026-12-05')).toBe(5));
  it('clips to the month for ranges that span months', () => {
    const e = d({ startDate: '2026-10-25', endDate: '2026-11-05' });
    expect(monthDaysWorked(e, '2026-10', '2026-12-01')).toBe(7);
    expect(monthDaysWorked(e, '2026-11', '2026-12-01')).toBe(4);
    expect(monthDaysWorked(e, '2026-12', '2026-12-01')).toBe(0);
  });
  it('ongoing: full past months, up to today in the current month', () => {
    const e = d({ startDate: '2026-10-10' });
    expect(monthDaysWorked(e, '2026-10', '2026-11-28')).toBe(22);
    expect(monthDaysWorked(e, '2026-11', '2026-11-28')).toBe(27);
  });
  it('no start date means 0 days', () => expect(monthDaysWorked(d({}), '2026-11', '2026-11-28')).toBe(0));
  it('pay = days x daily wage, advances still deducted', () => {
    const e = d({ startDate: '2026-11-20', endDate: '2026-11-25' });
    const m = employeeMonth(e, [adv('d', '2026-11-22', 200)], [], '2026-11', '2026-12-01');
    expect(m.days).toBe(5);
    expect(m.salary).toBe(750);
    expect(m.advancesTotal).toBe(200);
    expect(m.remaining).toBe(550);
  });
  it('a paid month stays frozen even if the wage changes later', () => {
    const e = d({ startDate: '2026-11-20', endDate: '2026-11-25', dailyWage: 999 });
    const m = employeeMonth(e, [], [{ id: 'p', empId: 'd', month: '2026-11', salary: 750, amount: 750, paidAt: '2026-11-30' }], '2026-11', '2026-12-01');
    expect(m.salary).toBe(750);
  });
  it('monthly employees are unchanged', () => {
    const m = employeeMonth(emp('m', 2000), [adv('m', '2026-11-05', 200), adv('m', '2026-11-09', 300)], [], '2026-11', '2026-11-28');
    expect(m.salary).toBe(2000);
    expect(m.remaining).toBe(1500);
  });
});

describe('absence and incentive', () => {
  const d = (extra) => ({ id: 'd', name: 'd', salary: 0, payType: 'daily', dailyWage: 100, startDate: '2026-11-01', endDate: '2026-11-11', active: true, ...extra });
  const x = (empId, absentDays, bonus) => ({ id: `${empId}_2026-11`, empId, month: '2026-11', absentDays, bonus });
  it('absence days come off the days worked, not off the count itself', () => {
    const m = employeeMonth(d(), [], [], '2026-11', '2026-12-01', [x('d', 2, 0)]);
    expect(m.days).toBe(10);
    expect(m.absent).toBe(2);
    expect(m.paidDays).toBe(8);
    expect(m.salary).toBe(800);
  });
  it('absence cannot exceed days worked', () => {
    const m = employeeMonth(d(), [], [], '2026-11', '2026-12-01', [x('d', 99, 0)]);
    expect(m.paidDays).toBe(0);
    expect(m.salary).toBe(0);
  });
  it('incentive is added to pay, then advances are deducted', () => {
    const m = employeeMonth(d(), [adv('d', '2026-11-05', 200)], [], '2026-11', '2026-12-01', [x('d', 2, 150)]);
    expect(m.salary).toBe(950);
    expect(m.remaining).toBe(750);
  });
  it('incentive also works for monthly employees', () => {
    const m = employeeMonth(emp('m', 2000), [adv('m', '2026-11-05', 500)], [], '2026-11', '2026-11-28', [x('m', 0, 300)]);
    expect(m.salary).toBe(2300);
    expect(m.remaining).toBe(1800);
  });
  it('absence is ignored for monthly employees', () => {
    const m = employeeMonth(emp('m', 2000), [], [], '2026-11', '2026-11-28', [x('m', 3, 0)]);
    expect(m.salary).toBe(2000);
  });
  it('a paid month stays frozen even if extras change', () => {
    const p = [{ id: 'p', empId: 'd', month: '2026-11', salary: 950, amount: 950, paidAt: '2026-11-30', days: 10, absent: 2, bonus: 150 }];
    const m = employeeMonth(d(), [], p, '2026-11', '2026-12-01', [x('d', 0, 0)]);
    expect(m.salary).toBe(950);
    expect(m.bonus).toBe(150);
    expect(m.absent).toBe(2);
  });
});

describe('leave days', () => {
  const d = { id: 'd', name: 'd', salary: 0, payType: 'daily', dailyWage: 100, startDate: '2026-11-01', endDate: '2026-11-11', active: true };
  it('paid leave is recorded and does not reduce pay', () => {
    const m = employeeMonth(d, [], [], '2026-11', '2026-12-01', [{ id: 'x', empId: 'd', month: '2026-11', absentDays: 1, leaveDays: 2, bonus: 0 }]);
    expect(m.leave).toBe(2);
    expect(m.paidDays).toBe(9);
    expect(m.salary).toBe(900);
  });
  it('leave plus absence cannot exceed days worked', () => {
    const m = employeeMonth(d, [], [], '2026-11', '2026-12-01', [{ id: 'x', empId: 'd', month: '2026-11', absentDays: 8, leaveDays: 9, bonus: 0 }]);
    expect(m.leave).toBe(2);
  });
});
