// Pure money logic. No React, no DOM. Fully unit-tested.

/** Round to 2 decimals without float drift (e.g. 0.1 + 0.2). */
export const money = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

export const monthOf = (isoDate) => String(isoDate).slice(0, 7);

export const addMonths = (month, delta) => {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};

export const todayISO = (now = new Date()) => {
  const p = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
};

/** Parse user text like "1,500.5" or Arabic digits "٢٠٠" into a number, or NaN. */
export const parseAmount = (text) => {
  if (typeof text === 'number') return text;
  const latin = String(text ?? '')
    .replace(/[\u0660-\u0669]/g, (d) => d.charCodeAt(0) - 0x660)
    .replace(/[\u06F0-\u06F9]/g, (d) => d.charCodeAt(0) - 0x6f0)
    .replace(/\u066B/g, '.')
    .replace(/[,\u066C\s]/g, '');
  if (latin === '' || !/^\d*\.?\d+$/.test(latin)) return NaN;
  return money(parseFloat(latin));
};

/** Digits only, Arabic digits converted. Returns '' when not given. */
export const normalizeDigits = (text) =>
  String(text ?? '')
    .replace(/[\u0660-\u0669]/g, (d) => d.charCodeAt(0) - 0x660)
    .replace(/[\u06F0-\u06F9]/g, (d) => d.charCodeAt(0) - 0x6f0)
    .replace(/\D/g, '');

/** Egyptian national ID: 14 digits. Empty is allowed (optional field). */
export const validNationalId = (v) => v === '' || /^\d{14}$/.test(v);

export const payoutFor = (payouts, empId, month) =>
  payouts.find((p) => p.empId === empId && p.month === month) || null;

/**
 * Summary of one employee for one month.
 * - Open month: computed live from salary and advances.
 * - Paid month: frozen from the payout snapshot, so later salary
 *   changes never rewrite history.
 */
export function employeeMonth(emp, advances, payouts, month, today = todayISO(), extras = []) {
  const list = advances
    .filter((a) => a.empId === emp.id && monthOf(a.date) === month)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.createdAt - a.createdAt));
  const payout = payoutFor(payouts, emp.id, month);
  const advancesTotal = money(list.reduce((s, a) => s + a.amount, 0));
  const daily = emp.payType === 'daily';
  const ex = extras.find((x) => x.empId === emp.id && x.month === month);
  const days = daily || emp.startDate ? monthDaysWorked(emp, month, today) : monthDaysFromFirst(month, today);
  const dates = countedDates(emp, month, days);
  const off = dates.filter((d) => isWeekOff(emp, d));
  const markMode = emp.attendance === 'mark';
  const absentList = dates.filter((d) => !isWeekOff(emp, d) && (markMode ? !(ex?.presentDates || []).includes(d) : (ex?.absentDates || []).includes(d)));
  const dated = markMode || (ex?.absentDates || []).length > 0;
  const calcAbsent = markMode ? absentList.length : (ex?.absentDays ?? 0) + absentList.length;
  const absent = Math.min(payout?.absent ?? calcAbsent, days);
  const leave = Math.min(payout?.leave ?? ex?.leaveDays ?? 0, Math.max(0, days - absent));
  const paidDays = Math.max(0, days - absent);
  const deduction = daily ? 0 : Math.min(emp.salary, money(((Number(emp.salary) || 0) / 30) * absent));
  const bonus = money(payout?.bonus ?? ex?.bonus ?? 0);
  const base = daily ? money((Number(emp.dailyWage) || 0) * paidDays) : money(emp.salary - deduction);
  const salary = payout ? payout.salary : money(base + bonus);
  const remaining = payout ? payout.amount : money(Math.max(0, salary - advancesTotal));
  const overdrawn = money(Math.max(0, advancesTotal - salary));
  return {
    emp,
    salary,
    daily,
    days,
    absent,
    dates,
    offCount: off.length,
    absentList,
    dated,
    deduction,
    leave,
    paidDays,
    base,
    bonus,
    dailyWage: daily ? Number(emp.dailyWage) || 0 : null,
    advances: list,
    advancesTotal,
    remaining,
    overdrawn,
    paid: !!payout,
    paidAt: payout ? payout.paidAt : null,
    usedPct: salary > 0 ? Math.min(100, Math.round((advancesTotal / salary) * 100)) : 0,
  };
}

/** Which employees appear in a month: active ones, plus anyone with activity. */
export function employeesForMonth(employees, advances, payouts, month) {
  return employees.filter(
    (e) =>
      e.active ||
      payouts.some((p) => p.empId === e.id && p.month === month) ||
      advances.some((a) => a.empId === e.id && monthOf(a.date) === month),
  );
}

/**
 * Month totals.
 * drawerOut = advances already handed out + remaining salaries already paid.
 * stillDue  = remaining salaries not paid yet.
 */
export function monthSummary(employees, advances, payouts, month, today = todayISO(), extras = []) {
  const rows = employeesForMonth(employees, advances, payouts, month).map((e) =>
    employeeMonth(e, advances, payouts, month, today, extras),
  );
  const totalSalaries = money(rows.reduce((s, r) => s + r.salary, 0));
  const totalAdvances = money(rows.reduce((s, r) => s + r.advancesTotal, 0));
  const paidRemaining = money(rows.filter((r) => r.paid).reduce((s, r) => s + r.remaining, 0));
  const stillDue = money(rows.filter((r) => !r.paid).reduce((s, r) => s + r.remaining, 0));
  return {
    rows,
    totalSalaries,
    totalAdvances,
    totalRemaining: money(paidRemaining + stillDue),
    paidRemaining,
    stillDue,
    drawerOut: money(totalAdvances + paidRemaining),
    paidCount: rows.filter((r) => r.paid).length,
    allPaid: rows.length > 0 && rows.every((r) => r.paid),
  };
}

export const uid = () =>
  (globalThis.crypto?.randomUUID?.() ?? `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

export const validISODate = (v) => v === '' || (/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + 'T00:00:00Z')));
const dayNum = (iso) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d) / 86400000; };
/**
 * Days worked, counted as end minus start (the start day counts, the end day does not):
 * 20th to 25th = 5 days. With no end date it counts up to today. Information only,
 * it never changes salary math. Returns null with no start date, 0 if the range is backwards.
 */
export function daysWorked(startDate, endDate, today) {
  if (!startDate || !validISODate(startDate)) return null;
  const end = endDate && validISODate(endDate) ? endDate : today;
  return Math.max(0, Math.round(dayNum(end) - dayNum(startDate)));
}

const nextMonthStart = (month) => addMonths(month, 1) + '-01';
/**
 * Days a daily-wage employee worked inside one month: the overlap of
 * [start, end) with the month (start day counts, end day does not).
 * With no end date it counts up to today. No start date means 0.
 */
/** Monthly staff: calendar days counted from the 1st (up to today for the current month). Salary day = salary / 30. */
export function monthDaysFromFirst(month, today) {
  const [y, m] = month.split('-').map(Number);
  const total = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cur = monthOf(today);
  if (month < cur) return total;
  if (month > cur) return 0;
  return Math.min(total, Number(today.slice(8, 10)));
}

const isoOf = (n) => new Date(n * 86400000).toISOString().slice(0, 10);
export const weekdayOf = (iso) => new Date(iso + 'T00:00:00Z').getUTCDay();
export const isWeekOff = (emp, iso) => emp.weekOff !== null && emp.weekOff !== undefined && emp.weekOff !== '' && weekdayOf(iso) === Number(emp.weekOff);
/** The dates that count as working days this month (same range as the days count). */
export function countedDates(emp, month, days) {
  if (!days) return [];
  const monthStart = month + '-01';
  const from = emp.startDate && emp.startDate > monthStart ? emp.startDate : monthStart;
  const out = [];
  for (let i = 0; i < days; i++) out.push(isoOf(dayNum(from) + i));
  return out;
}

export function monthDaysWorked(emp, month, today) {
  if (!emp.startDate) return 0;
  const monthStart = month + '-01';
  const from = emp.startDate > monthStart ? emp.startDate : monthStart;
  const limit = nextMonthStart(month);
  let to = emp.endDate || today;
  if (to > limit) to = limit;
  return Math.max(0, Math.round(dayNum(to) - dayNum(from)));
}
