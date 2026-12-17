// Full backup: every collection plus the shop preferences, in one JSON
// envelope. Older backups (the raw data object, no envelope) still import.
import { sanitize } from './store.js';
import { cell } from './csv.js';

export const BACKUP_KIND = 'mizan-full-backup';

/** Only the preferences that belong to the shop, not to this device. */
export function sanitizePrefs(raw) {
  if (!raw || typeof raw !== 'object') return null;
  return {
    lang: raw.lang === 'en' ? 'en' : 'ar',
    theme: ['auto', 'light', 'dark'].includes(raw.theme) ? raw.theme : 'auto',
    shopName: String(raw.shopName ?? '').slice(0, 80),
  };
}

export function makeBackup(data, prefs, exportedAt = new Date().toISOString()) {
  return {
    app: 'mizan',
    kind: BACKUP_KIND,
    version: 1,
    exportedAt,
    // Lenient duplicates so exporting never fails on data the app itself
    // is already holding; import below is equally lenient so a backup the
    // app produced can always be restored.
    data: sanitize(data, { lenientDuplicates: true }),
    prefs: sanitizePrefs(prefs),
  };
}

/** Parse an exported backup file. Returns { data, prefs|null }. */
export function parseBackup(text) {
  const raw = JSON.parse(text);
  // Lenient only about duplicate national IDs: the app can already hold
  // them (legacy/cloud data), export allows them, so restore must too.
  // Every other check (impossible dates, duplicate payout/id) stays strict.
  if (raw && typeof raw === 'object' && raw.kind === BACKUP_KIND && raw.data) {
    return { data: sanitize(raw.data, { lenientDuplicates: true }), prefs: sanitizePrefs(raw.prefs) };
  }
  // Legacy backup: the raw data object exported by older versions.
  return { data: sanitize(raw, { lenientDuplicates: true }), prefs: null };
}

const row = (values) => values.map(cell).join(',');

/** Every record in the app as one CSV, section by section. */
export function fullCsv(data) {
  const d = sanitize(data, { lenientDuplicates: true });
  const nameOf = (id) => d.employees.find((e) => e.id === id)?.name || '';
  const lines = [];
  lines.push(row(['section', 'employees']));
  lines.push(row(['id', 'name', 'role', 'phone', 'address', 'nationalId', 'startDate', 'endDate', 'salary', 'payType', 'dailyWage', 'weekOff', 'attendance', 'active', 'deletedAt', 'wasActive', 'salaryHistory']));
  for (const e of d.employees) {
    lines.push(row([e.id, e.name, e.role, e.phone, e.address, e.nationalId, e.startDate, e.endDate, e.salary, e.payType, e.dailyWage, e.weekOff ?? '', e.attendance, e.active, e.deletedAt || '', e.wasActive !== false, JSON.stringify(e.salaryHistory)]));
  }
  lines.push(row(['section', 'advances']));
  lines.push(row(['id', 'empId', 'employee', 'date', 'amount', 'installments', 'note', 'createdAt']));
  for (const a of d.advances) lines.push(row([a.id, a.empId, nameOf(a.empId), a.date, a.amount, a.installments, a.note, a.createdAt]));
  lines.push(row(['section', 'payouts']));
  lines.push(row(['id', 'empId', 'employee', 'month', 'salary', 'amount', 'paidAt', 'days', 'absent', 'bonus', 'leave', 'prorated', 'deduction']));
  for (const p of d.payouts) lines.push(row([p.id, p.empId, nameOf(p.empId), p.month, p.salary, p.amount, p.paidAt, p.days ?? '', p.absent ?? '', p.bonus ?? '', p.leave ?? '', p.prorated ?? '', p.deduction ?? '']));
  lines.push(row(['section', 'extras']));
  lines.push(row(['id', 'empId', 'employee', 'month', 'absentDays', 'leaveDays', 'bonus', 'absentDates', 'presentDates']));
  for (const x of d.extras) lines.push(row([x.id, x.empId, nameOf(x.empId), x.month, x.absentDays, x.leaveDays, x.bonus, x.absentDates.join(' '), x.presentDates.join(' ')]));
  lines.push(row(['section', 'audit']));
  lines.push(row(['id', 'at', 'action', 'detail']));
  for (const a of d.audit) lines.push(row([a.id, a.at, a.action, a.detail]));
  return '\uFEFF' + lines.join('\r\n');
}
