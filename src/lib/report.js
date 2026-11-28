import { monthSummary, addMonths, monthOf, todayISO } from './calc.js';

const pct = (cur, prev) => (prev > 0 ? Math.round(((cur - prev) / prev) * 100) : cur > 0 ? null : 0);

/** Everything the report screen draws, for one month and the month before it. */
export function reportData(data, month, today = todayISO()) {
  const prevMonth = addMonths(month, -1);
  const pm = data.advances.filter((a) => monthOf(a.date) === prevMonth);
  const cur = monthSummary(data.employees, data.advances, data.payouts, month, today, data.extras);
  const prev = monthSummary(data.employees, data.advances, data.payouts, addMonths(month, -1), today, data.extras);
  const ranking = cur.rows
    .map((r) => ({ id: r.emp.id, name: r.emp.name, advances: r.advancesTotal, count: r.advances.length, salary: r.salary }))
    .sort((a, b) => b.advances - a.advances || a.name.localeCompare(b.name));
  const bonusTotal = cur.rows.reduce((s, r) => s + r.bonus, 0);
  const split = [
    { key: 'advances', value: cur.totalAdvances },
    { key: 'paidRemaining', value: cur.paidRemaining },
    { key: 'stillDue', value: cur.stillDue },
  ];
  const compare = [
    { key: 'totalSalaries', cur: cur.totalSalaries, prev: prev.totalSalaries },
    { key: 'totalAdvances', cur: cur.totalAdvances, prev: prev.totalAdvances },
    { key: 'drawerOut', cur: cur.drawerOut, prev: prev.drawerOut },
  ].map((c) => ({ ...c, delta: c.cur - c.prev, pct: pct(c.cur, c.prev) }));
  return { cur, prev, ranking, split, compare, bonusTotal, hasPrev: pm.length > 0 || data.payouts.some((p) => p.month === prevMonth) };
}
