import { describe, it, expect } from 'vitest';
import { reportData } from '../src/lib/report.js';

const emp = (id, name, salary) => ({ id, name, role: '', salary, payType: 'monthly', active: true });
const data = {
  employees: [emp('a', 'Ali', 2000), emp('b', 'Bob', 3000)],
  advances: [
    { id: '1', empId: 'a', date: '2026-11-05', amount: 300, note: '' },
    { id: '2', empId: 'b', date: '2026-11-06', amount: 900, note: '' },
    { id: '3', empId: 'b', date: '2026-11-20', amount: 100, note: '' },
    { id: '4', empId: 'a', date: '2026-10-05', amount: 200, note: '' },
  ],
  payouts: [], extras: [],
};
describe('reportData', () => {
  const r = reportData(data, '2026-11', '2026-11-28');
  it('ranks by advances', () => {
    expect(r.ranking.map((x) => x.name)).toEqual(['Bob', 'Ali']);
    expect(r.ranking[0].advances).toBe(1000);
  });
  it('splits the month', () => {
    expect(r.split.map((s) => s.value)).toEqual([1300, 0, 3700]);
  });
  it('compares with last month', () => {
    const adv = r.compare.find((c) => c.key === 'totalAdvances');
    expect(adv.cur).toBe(1300); expect(adv.prev).toBe(200); expect(adv.delta).toBe(1100); expect(adv.pct).toBe(550);
    expect(r.hasPrev).toBe(true);
  });
  it('handles an empty previous month', () => {
    expect(reportData(data, '2026-09', '2026-11-28').hasPrev).toBe(false);
  });
});
