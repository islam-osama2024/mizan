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
  it('counts inclusively: 20th to 25th is 6 days', () => expect(daysWorked('2026-11-20', '2026-11-25', '2026-12-01')).toBe(6));
  it('same day is 1', () => expect(daysWorked('2026-11-20', '2026-11-20', '2026-12-01')).toBe(1));
  it('counts to today when there is no end date', () => expect(daysWorked('2026-11-20', '', '2026-11-28')).toBe(8));
  it('crosses months and leap years', () => {
    expect(daysWorked('2026-10-30', '2026-11-02', '2027-01-01')).toBe(4);
    expect(daysWorked('2028-02-27', '2028-03-01', '2028-03-02')).toBe(4);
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
  it('days inside a month: 20th to 25th inclusive is 6', () => expect(monthDaysWorked(d({ startDate: '2026-11-20', endDate: '2026-11-25' }), '2026-11', '2026-12-05')).toBe(6));
  it('clips to the month for ranges that span months', () => {
    const e = d({ startDate: '2026-10-25', endDate: '2026-11-05' });
    expect(monthDaysWorked(e, '2026-10', '2026-12-01')).toBe(7);
    expect(monthDaysWorked(e, '2026-11', '2026-12-01')).toBe(5);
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
    expect(m.days).toBe(6);
    expect(m.salary).toBe(900);
    expect(m.advancesTotal).toBe(200);
    expect(m.remaining).toBe(700);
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
    expect(m.days).toBe(11);
    expect(m.absent).toBe(2);
    expect(m.paidDays).toBe(9);
    expect(m.salary).toBe(900);
  });
  it('absence cannot exceed days worked', () => {
    const m = employeeMonth(d(), [], [], '2026-11', '2026-12-01', [x('d', 99, 0)]);
    expect(m.paidDays).toBe(0);
    expect(m.salary).toBe(0);
  });
  it('incentive is added to pay, then advances are deducted', () => {
    const m = employeeMonth(d(), [adv('d', '2026-11-05', 200)], [], '2026-11', '2026-12-01', [x('d', 2, 150)]);
    expect(m.salary).toBe(1050);
    expect(m.remaining).toBe(850);
  });
  it('incentive also works for monthly employees', () => {
    const m = employeeMonth(emp('m', 2000), [adv('m', '2026-11-05', 500)], [], '2026-11', '2026-11-28', [x('m', 0, 300)]);
    expect(m.salary).toBe(2300);
    expect(m.remaining).toBe(1800);
  });
  it('monthly employees lose salary/30 per absent day', () => {
    const m = employeeMonth(emp('m', 2000), [], [], '2026-11', '2026-11-28', [x('m', 3, 0)]);
    expect(m.salary).toBe(1800);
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
    expect(m.paidDays).toBe(10);
    expect(m.salary).toBe(1000);
  });
  it('leave plus absence cannot exceed days worked', () => {
    const m = employeeMonth(d, [], [], '2026-11', '2026-12-01', [{ id: 'x', empId: 'd', month: '2026-11', absentDays: 8, leaveDays: 9, bonus: 0 }]);
    expect(m.leave).toBe(3);
  });
});

describe('monthly absence', () => {
  const e = { id: 'm', name: 'm', salary: 3000, payType: 'monthly', active: true };
  it('deducts salary/30 per absent day', () => {
    const m = employeeMonth(e, [], [], '2026-11', '2026-11-28', [{ id: 'x', empId: 'm', month: '2026-11', absentDays: 2, leaveDays: 0, bonus: 0 }]);
    expect(m.days).toBe(28); expect(m.paidDays).toBe(26); expect(m.deduction).toBe(200); expect(m.salary).toBe(2800);
  });
  it('then advances come off the reduced salary (3000-200-300=2500)', () => {
    const m = employeeMonth(e, [{ id: 'a', empId: 'm', date: '2026-11-05', amount: 300, createdAt: 1 }], [], '2026-11', '2026-11-28', [{ id: 'x', empId: 'm', month: '2026-11', absentDays: 2, leaveDays: 0, bonus: 0 }]);
    expect(m.remaining).toBe(2500);
  });
  it('past month counts all calendar days; no absence changes nothing', () => {
    const m = employeeMonth(e, [], [], '2026-10', '2026-11-28', []);
    expect(m.days).toBe(31); expect(m.salary).toBe(3000);
  });
});

describe('monthly mid-month starter', () => {
  const e = { id: 'm', name: 'm', salary: 3500, payType: 'monthly', active: true, startDate: '2026-11-20' };
  const ex = [{ id: 'x', empId: 'm', month: '2026-11', absentDays: 2, leaveDays: 0, bonus: 0 }];
  it('pro-rates a mid-month start: 11 of 30 days, minus 2 absent days', () => {
    const m = employeeMonth(e, [], [], '2026-11', '2026-11-29', ex);
    expect(m.days).toBe(9); expect(m.paidDays).toBe(7); expect(m.deduction).toBeCloseTo(233.33, 2);
    expect(m.prorated).toBe(1050); expect(m.salary).toBeCloseTo(816.67, 2);
  });
  it('pro-rates leaving mid-month and keeps a closed month frozen', () => {
    const leaving = { ...e, startDate: '2026-01-01', endDate: '2026-11-15' };
    expect(employeeMonth(leaving, [], [], '2026-11', '2026-12-01', []).salary).toBe(1750);
    const payout = [{ id: 'p', empId: 'm', month: '2026-11', salary: 3500, amount: 3500, paidAt: '2026-11-30' }];
    expect(employeeMonth(e, [], payout, '2026-11', '2026-12-01', []).salary).toBe(3500);
  });
  it('caps absence at days counted', () => {
    const m = employeeMonth(e, [], [], '2026-11', '2026-11-29', [{ ...ex[0], absentDays: 50 }]);
    expect(m.absent).toBe(9);
  });
});

describe('attendance', () => {
  // Nov 2026: 1st is Sunday, Fridays are 6, 13, 20, 27.
  const base = { id: 'a', name: 'a', salary: 3000, payType: 'monthly', active: true, startDate: '2026-11-01', weekOff: 5 };
  const ex = (o) => [{ id: 'x', empId: 'a', month: '2026-11', absentDays: 0, leaveDays: 0, bonus: 0, absentDates: [], presentDates: [], ...o }];
  it('weekly off day marked absent is not deducted; other absent days are (3000/30 x 2 = 200)', () => {
    const m = employeeMonth(base, [], [], '2026-11', '2026-11-29', ex({ absentDates: ['2026-11-06', '2026-11-11', '2026-11-14'] }));
    expect(m.days).toBe(28); expect(m.absent).toBe(2); expect(m.deduction).toBe(200); expect(m.salary).toBe(2800); expect(m.offCount).toBe(4);
  });
  it('mark mode: unmarked days are absent, weekly off is free', () => {
    const e = { ...base, attendance: 'mark' };
    const present = [];
    for (let d = 1; d <= 28; d++) present.push(`2026-11-${String(d).padStart(2, '0')}`);
    const m = employeeMonth(e, [], [], '2026-11', '2026-11-29', ex({ presentDates: present.filter((d) => d !== '2026-11-10' && d !== '2026-11-11') }));
    expect(m.absent).toBe(2); expect(m.salary).toBe(2800);
  });
  it('mark mode with nothing marked: all non-off days absent', () => {
    const m = employeeMonth({ ...base, attendance: 'mark' }, [], [], '2026-11', '2026-11-29', []);
    expect(m.absent).toBe(24);
  });
  it('daily employee: wage x (days - absent)', () => {
    const d = { id: 'd', name: 'd', salary: 0, payType: 'daily', dailyWage: 100, startDate: '2026-11-01', weekOff: 5, active: true };
    const m = employeeMonth(d, [], [], '2026-11', '2026-11-11', ex({ empId: 'd', absentDates: ['2026-11-03', '2026-11-06'] }));
    expect(m.days).toBe(10); expect(m.absent).toBe(1); expect(m.salary).toBe(800);
  });
});

describe('user examples: prorate, weekly off, carryover', () => {
  it('monthly starter 20 Nov, salary 3500, no absence = 1050 not 3500', () => {
    const e = { id: 'm', name: 'm', salary: 3500, payType: 'monthly', active: true, startDate: '2026-11-20' };
    expect(employeeMonth(e, [], [], '2026-11', '2026-11-29', []).salary).toBe(1050);
  });
  it('daily wage: weekly Friday off is unpaid, monthly off is paid', () => {
    // 1-10 Nov 2026 inclusive is 10 days with Friday 6th off and 1 absent day = 8 paid days.
    const d = { id: 'd', name: 'd', salary: 0, payType: 'daily', dailyWage: 100, startDate: '2026-11-01', endDate: '2026-11-10', weekOff: 5, active: true };
    const m = employeeMonth(d, [], [], '2026-11', '2026-12-01', [{ id: 'x', empId: 'd', month: '2026-11', absentDays: 1, leaveDays: 0, bonus: 0 }]);
    expect(m.paidDays).toBe(8); expect(m.salary).toBe(800);
    const monthly = { id: 'm', name: 'm', salary: 3000, payType: 'monthly', weekOff: 5, active: true };
    expect(employeeMonth(monthly, [], [], '2026-11', '2026-11-29', []).salary).toBe(3000);
  });
  it('advance over salary carries into the next month', () => {
    const e = emp('a', 2000);
    const advs = [adv('a', '2026-11-03', 2500)];
    expect(employeeMonth(e, advs, [], '2026-11', '2026-11-29', []).overdrawn).toBe(500);
    const dec = employeeMonth(e, advs, [], '2026-12', '2026-12-15', []);
    expect(dec.carryIn).toBe(500); expect(dec.remaining).toBe(1500);
  });
});

describe('installments, february cap, salary effective date', () => {
  it('advance installments deduct per month with remainder last', () => {
    const e = emp('a', 3000);
    const advs = [{ id: 'x', empId: 'a', date: '2026-11-05', amount: 1000, installments: 3, createdAt: 1 }];
    expect(employeeMonth(e, advs, [], '2026-11', '2026-11-29', []).advancesTotal).toBe(333.33);
    expect(employeeMonth(e, advs, [], '2026-12', '2026-12-15', []).advancesTotal).toBe(333.33);
    expect(employeeMonth(e, advs, [], '2027-01', '2027-01-15', []).advancesTotal).toBe(333.34);
    expect(employeeMonth(e, advs, [], '2027-02', '2027-02-15', []).advancesTotal).toBe(0);
  });
  it('full absence in February leaves no salary', () => {
    const e = { id: 'f', name: 'f', salary: 3000, payType: 'monthly', active: true };
    const m = employeeMonth(e, [], [], '2026-02', '2026-03-01', [{ id: 'x', empId: 'f', month: '2026-02', absentDays: 28, leaveDays: 0, bonus: 0 }]);
    expect(m.salary).toBe(0);
  });
  it('salary change applies from its effective month only', () => {
    const e = { id: 's', name: 's', salary: 4000, payType: 'monthly', active: true, salaryHistory: [{ fromMonth: '0000-01', salary: 3000, dailyWage: 0, payType: 'monthly' }, { fromMonth: '2026-12', salary: 4000, dailyWage: 0, payType: 'monthly' }] };
    expect(employeeMonth(e, [], [], '2026-11', '2026-11-29', []).salary).toBe(3000);
    expect(employeeMonth(e, [], [], '2026-12', '2026-12-15', []).salary).toBe(4000);
  });
});

describe('pay type history', () => {
  it('earlier month stays monthly after switching to daily later', () => {
    const e = { id: 'p', name: 'p', salary: 0, dailyWage: 100, payType: 'daily', active: true, startDate: '2026-11-01', salaryHistory: [{ fromMonth: '0000-01', salary: 3000, dailyWage: 0, payType: 'monthly' }, { fromMonth: '2026-12', salary: 0, dailyWage: 100, payType: 'daily' }] };
    expect(employeeMonth(e, [], [], '2026-11', '2026-11-29', []).salary).toBe(3000);
  });
});

describe('employment bounds (Codex PR #3 review)', () => {
  const e = { id: 'b', name: 'b', salary: 3000, payType: 'monthly', active: true, startDate: '2026-01-01', endDate: '2026-11-25', weekOff: 5 };
  it('month after leaving earns nothing, not a full salary', () => {
    expect(employeeMonth(e, [], [], '2026-12', '2026-12-16', []).salary).toBe(0);
  });
  it('month before starting earns nothing', () => {
    const f = { ...e, startDate: '2027-02-01', endDate: '' };
    expect(employeeMonth(f, [], [], '2027-01', '2027-01-31', []).salary).toBe(0);
  });
  it('partial final month still pro-rates, full February pays in full', () => {
    expect(employeeMonth(e, [], [], '2026-11', '2026-12-16', []).salary).toBe(2500);
    expect(employeeMonth(e, [], [], '2026-02', '2026-03-01', []).salary).toBe(3000);
  });
  it('paid month breakdown stays frozen if dates are edited later', () => {
    const payouts = [{ id: 'p', empId: 'b', month: '2026-11', salary: 2500, amount: 2500, paidAt: '2026-11-30', days: 25, absent: 0, bonus: 0, leave: 0, prorated: 2500, deduction: 0 }];
    const edited = { ...e, endDate: '2026-10-31' };
    const m = employeeMonth(edited, [], payouts, '2026-11', '2026-12-16', []);
    expect(m.salary).toBe(2500);
    expect(m.prorated).toBe(2500);
    const legacy = employeeMonth(edited, [], [{ ...payouts[0], prorated: undefined, deduction: undefined }], '2026-11', '2026-12-16', []);
    expect(legacy.prorated).toBe(2500);
  });
  it('end date without start date bounds attendance to the employment overlap', () => {
    const noStart = { ...e, startDate: '' };
    const after = [{ id: 'x', empId: 'b', month: '2026-11', absentDays: 0, leaveDays: 0, bonus: 0, absentDates: ['2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30'] }];
    const m = employeeMonth(noStart, [], [], '2026-11', '2026-12-16', after);
    expect(m.days).toBe(25);
    expect(m.absent).toBe(0);
    expect(m.salary).toBe(2500);
    const before = [{ ...after[0], absentDates: ['2026-11-24', '2026-11-25'] }];
    expect(employeeMonth(noStart, [], [], '2026-11', '2026-12-16', before).salary).toBe(2300);
    const dec = employeeMonth(noStart, [], [], '2026-12', '2026-12-16', []);
    expect(dec.days).toBe(0);
    expect(dec.salary).toBe(0);
  });
  it('carried advance is exposed for the breakdown', () => {
    const advs = [{ id: 'x', empId: 'b', date: '2026-10-05', amount: 3500, createdAt: 1 }];
    const m = employeeMonth(e, advs, [], '2026-11', '2026-12-16', []);
    expect(m.carryIn).toBe(500);
    expect(m.remaining).toBe(2000);
  });
});

describe('day-count rule restored, employment bounds kept (salary 3000, Nov 2026)', () => {
  const base = { id: 'r', name: 'r', salary: 3000, payType: 'monthly', active: true, weekOff: 5 };
  it('starts on the 10th and leaves on the 20th: 11 counted days = 1100', () => {
    const m = employeeMonth({ ...base, startDate: '2026-11-10', endDate: '2026-11-20' }, [], [], '2026-11', '2026-12-17', []);
    expect(m.days).toBe(11); expect(m.salary).toBe(1100);
  });
  it('hired after the month starts (20th): 11 counted days = 1100, month before = 0', () => {
    const e = { ...base, startDate: '2026-11-20' };
    const m = employeeMonth(e, [], [], '2026-11', '2026-12-17', []);
    expect(m.days).toBe(11); expect(m.salary).toBe(1100);
    expect(employeeMonth(e, [], [], '2026-10', '2026-12-17', []).salary).toBe(0);
  });
  it('leaves before the month ends (20th, no start date): 20 counted days = 2000, month after = 0', () => {
    const e = { ...base, endDate: '2026-11-20' };
    const m = employeeMonth(e, [], [], '2026-11', '2026-12-17', []);
    expect(m.days).toBe(20); expect(m.salary).toBe(2000);
    expect(employeeMonth(e, [], [], '2026-12', '2026-12-17', []).salary).toBe(0);
  });
});
