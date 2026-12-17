import { dict } from '../i18n.js';

export const cell = (v) => {
  let s = String(v ?? '');
  // Neutralise spreadsheet formula injection
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return `"${s.replace(/"/g, '""')}"`;
};

export function monthCsv(summary, lang) {
  const t = dict[lang];
  const lines = [t.csvHeader.map(cell).join(',')];
  for (const r of summary.rows) {
    lines.push([r.emp.name, r.emp.role, r.salary, r.advancesTotal, r.remaining, r.paid ? t.csvPaid : t.csvOpen, r.paidAt || ''].map(cell).join(','));
  }
  lines.push(['', '', summary.totalSalaries, summary.totalAdvances, summary.totalRemaining, '', ''].map(cell).join(','));
  return '\uFEFF' + lines.join('\r\n');
}
