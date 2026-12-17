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

/** Salary/daily wage in force for a month, from salaryHistory effective dates. */
export function effectivePay(emp, month) {
  const hist = [...(emp.salaryHistory || [])].filter((h) => h && h.fromMonth).sort((a, b) => (a.fromMonth < b.fromMonth ? -1 : 1));
  if (!hist.length) return { salary: Number(emp.salary) || 0, dailyWage: Number(emp.dailyWage) || 0, payType: emp.payType === 'daily' ? 'daily' : 'monthly' };
  let cur = hist[0];
  for (const h of hist) if (h.fromMonth <= month) cur = h;
  return { salary: Number(cur.salary) || 0, dailyWage: Number(cur.dailyWage) || 0, payType: cur.payType === 'daily' ? 'daily' : 'monthly' };
}

/** Portion of an advance deducted in a given month (installments support). */
export function advancePortion(a, month) {
  const n = Math.max(1, Math.min(24, Math.round(Number(a.installments) || 1)));
  const start = monthOf(a.date);
  let idx = 0;
  for (let m = start; m < month && idx <= n; m = addMonths(m, 1)) idx++;
  if (month < start || idx >= n) return 0;
  const per = money(a.amount / n);
  return idx === n - 1 ? money(a.amount - per * (n - 1)) : per;
}
export const advanceMonths = (a) => {
  const n = Math.max(1, Math.min(24, Math.round(Number(a.installments) || 1)));
  return Array.from({ length: n }, (_, i) => addMonths(monthOf(a.date), i));
};

/** Months an advance would deduct from that are already paid/closed. */
export const advanceClosedMonths = (a, payouts) =>
  advanceMonths(a).filter((m) => payoutFor(payouts, a.empId, m));

/**
 * Summary of one employee for one month.
 * - Open month: computed live from salary and advances.
 * - Paid month: frozen from the payout snapshot, so later salary
 *   changes never rewrite history.
 */
export function employeeMonth(emp, advances, payouts, month, today = todayISO(), extras = [], carryIn = null) {
  const list = advances
    .filter((a) => a.empId === emp.id && advancePortion(a, month) > 0)
    .map((a) => ({ ...a, portion: advancePortion(a, month) }))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.createdAt - a.createdAt));
  const payout = payoutFor(payouts, emp.id, month);
  const advancesTotal = money(list.reduce((s, a) => s + a.portion, 0));
  const pay0 = effectivePay(emp, month);
  const daily = pay0.payType === 'daily';
  const ex = extras.find((x) => x.empId === emp.id && x.month === month);
  const rawDays = daily || emp.startDate ? monthDaysWorked(emp, month, today) : monthDaysFromFirst(month, today);
  // Monthly staff with an end date but no start date: counted days (and so
  // the attendance dates) stop at the end date, otherwise absences after
  // leaving would be deducted again from the already pro-rated salary.
  const days = !daily && !emp.startDate && emp.endDate ? Math.min(rawDays, employmentDaysInMonth(emp, month)) : rawDays;
  const dates = countedDates(emp, month, days);
  const off = dates.filter((d) => isWeekOff(emp, d));
  const markMode = emp.attendance === 'mark';
  const absentList = dates.filter((d) => !isWeekOff(emp, d) && (markMode ? !(ex?.presentDates || []).includes(d) : (ex?.absentDates || []).includes(d)));
  const dated = markMode || (ex?.absentDates || []).length > 0;
  const calcAbsent = markMode ? absentList.length : (ex?.absentDays ?? 0) + absentList.length;
  const absent = Math.min(payout?.absent ?? calcAbsent, days);
  const leave = Math.min(payout?.leave ?? ex?.leaveDays ?? 0, Math.max(0, days - absent - (daily ? off.length : 0)));
  // Weekly day off is paid for monthly staff, unpaid for daily-wage staff.
  const paidDays = Math.max(0, days - absent - (daily ? off.length : 0));
  const pay = pay0;
  const fullSalary = pay.salary;
  // Monthly pay is bounded by the employment dates: a month entirely before
  // the start or after the end earns nothing (not a phantom full salary),
  // a partial month pro-rates by days/30, and a fully covered month --
  // February included -- earns the full salary.
  const overlap = employmentDaysInMonth(emp, month);
  const monthLen = dayNum(nextMonthStart(month)) - dayNum(month + '-01');
  // Day-count rule restored to the pre-PR #7 form: pro-rate by the counted
  // days (inclusive of start and end, capped at the end date above). The
  // employment-overlap bounds stay, so a month outside the employment
  // period still earns nothing instead of a phantom full salary.
  const prorated = daily ? fullSalary : overlap === 0 ? 0 : overlap < monthLen ? money(fullSalary * Math.min(30, days) / 30) : fullSalary;
  const allWorkingAbsent = !daily && days > 0 && absent >= Math.max(1, days - off.length);
  const bonus = money(payout?.bonus ?? ex?.bonus ?? 0);
  // Paid month breakdown stays frozen with the payout snapshot: editing the
  // employment dates afterwards must not rewrite the salary row next to the
  // frozen amount paid. Legacy payouts without a stored breakdown derive it
  // from the frozen salary so the rows still add up to what was paid.
  const frozenDeduction = payout && !daily ? money(payout.deduction ?? (fullSalary / 30) * absent) : null;
  const frozenProrated = payout && !daily ? money(payout.prorated ?? (payout.salary - bonus + frozenDeduction)) : null;
  const deduction = daily ? 0 : payout ? frozenDeduction : allWorkingAbsent ? prorated : Math.min(prorated, money((fullSalary / 30) * absent));
  const base = daily ? money(pay.dailyWage * paidDays) : money(prorated - deduction);
  const salary = payout ? payout.salary : money(base + bonus);
  const carried = carryIn === null ? carryOver(emp, advances, payouts, month, today, extras) : carryIn;
  const remaining = payout ? payout.amount : money(Math.max(0, salary - advancesTotal - carried));
  const overdrawn = money(Math.max(0, advancesTotal + carried - salary));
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
    prorated: daily ? null : payout ? frozenProrated : prorated,
    leave,
    paidDays,
    base,
    bonus,
    dailyWage: daily ? pay.dailyWage : null,
    effectiveSalary: fullSalary,
    advances: list,
    advancesTotal,
    carryIn: carried,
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
      (e.active && !e.deletedAt) ||
      payouts.some((p) => p.empId === e.id && p.month === month) ||
      advances.some((a) => a.empId === e.id && advancePortion(a, month) > 0),
  );
}

/** Advance overdrawn in earlier months, carried into this month. */
export function carryOver(emp, advances, payouts, month, today = todayISO(), extras = []) {
  const months = [...new Set([
    ...advances.filter((a) => a.empId === emp.id).flatMap((a) => advanceMonths(a)),
    ...payouts.filter((p) => p.empId === emp.id).map((p) => p.month),
  ])].filter((m) => m < month).sort();
  if (!months.length) return 0;
  let carry = 0;
  for (let m = months[0]; m < month; m = addMonths(m, 1)) {
    carry = employeeMonth(emp, advances, payouts, m, today, extras, carry).overdrawn;
  }
  return carry;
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
 * Days worked, inclusive of both the start and end dates:
 * 20th to 25th = 6 days, same day = 1. With no end date it counts
 * through yesterday. Returns null with no start date, 0 if backwards.
 */
export function daysWorked(startDate, endDate, today) {
  if (!startDate || !validISODate(startDate)) return null;
  const hasEnd = endDate && validISODate(endDate);
  const end = hasEnd ? endDate : today;
  const diff = Math.round(dayNum(end) - dayNum(startDate));
  if (diff < 0) return 0;
  return hasEnd ? diff + 1 : diff;
}

/** Calendar days of employment overlapping a month, both ends inclusive.
 *  No start/end date means the whole month. Used to pro-rate monthly pay. */
export function employmentDaysInMonth(emp, month) {
  const monthStart = month + '-01';
  const monthEnd = isoOf(dayNum(nextMonthStart(month)) - 1);
  const from = emp.startDate && emp.startDate > monthStart ? emp.startDate : monthStart;
  const to = emp.endDate && emp.endDate < monthEnd ? emp.endDate : monthEnd;
  return Math.max(0, Math.round(dayNum(to) - dayNum(from)) + 1);
}

const nextMonthStart = (month) => addMonths(month, 1) + '-01';
/**
 * Days worked inside one month: the overlap of [start, end] with the
 * month, both ends inclusive. With no end date it counts through
 * yesterday (today is not worked yet). No start date means 0.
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
  const limit = isoOf(dayNum(nextMonthStart(month)) - 1);
  let to = emp.endDate || isoOf(dayNum(today) - 1);
  if (to > limit) to = limit;
  const diff = Math.round(dayNum(to) - dayNum(from));
  return diff < 0 ? 0 : diff + 1;
}
