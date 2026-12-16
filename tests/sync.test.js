import { describe, it, expect } from 'vitest';
import { emptyMirror, mirrorFromData, diff, applyChanges, dataFromMirror, mergeFirstConnect } from '../src/lib/sync.js';

const E = (id, name, createdAt = 1) => ({ id, name, role: '', phone: '', address: '', nationalId: '', salary: 100, active: true, createdAt });
const A = (id, empId) => ({ id, empId, date: '2026-11-03', amount: 10, note: '', createdAt: 1 });
const D = (employees = [], advances = [], payouts = []) => ({ version: 1, employees, advances, payouts });

describe('sync diff', () => {
  it('writes only what changed', () => {
    const d1 = D([E('a', 'Ali')], [A('x', 'a')]);
    const m = mirrorFromData(d1);
    expect(diff(m, d1)).toEqual({ sets: [], deletes: [] });
    const d2 = D([E('a', 'Ali'), E('b', 'Bob')], [A('x', 'a')]);
    const r = diff(m, d2);
    expect(r.sets.map((s) => s.id)).toEqual(['b']);
    expect(r.deletes).toEqual([]);
  });
  it('detects edits and deletions', () => {
    const m = mirrorFromData(D([E('a', 'Ali')], [A('x', 'a')]));
    const r = diff(m, D([E('a', 'Ali Hassan')], []));
    expect(r.sets.map((s) => s.id)).toEqual(['a']);
    expect(r.deletes).toEqual([{ col: 'advances', id: 'x' }]);
  });
  it('ignores server timestamp fields', () => {
    const m = applyChanges(emptyMirror(), [{ type: 'added', col: 'employees', id: 'a', data: { ...E('a', 'Ali'), updatedAt: { seconds: 1 } } }]);
    expect(diff(m, D([E('a', 'Ali')]))).toEqual({ sets: [], deletes: [] });
  });
});

describe('remote changes', () => {
  it('applies add/modify/remove and orders employees stably', () => {
    let m = applyChanges(emptyMirror(), [
      { type: 'added', col: 'employees', id: 'b', data: E('b', 'Bob', 2) },
      { type: 'added', col: 'employees', id: 'a', data: E('a', 'Ali', 1) },
    ]);
    expect(dataFromMirror(m).employees.map((e) => e.id)).toEqual(['a', 'b']);
    m = applyChanges(m, [{ type: 'removed', col: 'employees', id: 'a', data: {} }]);
    expect(dataFromMirror(m).employees.map((e) => e.id)).toEqual(['b']);
  });
});

describe('first connect merge', () => {
  it('keeps cloud data and adds local-only records', () => {
    const cloud = D([E('a', 'Ali')], [A('x', 'a')]);
    const local = D([E('a', 'Ali'), E('b', 'Bob')], [A('y', 'b')]);
    const m = mergeFirstConnect(cloud, local);
    expect(m.employees.map((e) => e.id).sort()).toEqual(['a', 'b']);
    expect(m.advances.map((x) => x.id).sort()).toEqual(['x', 'y']);
  });
  it('drops orphan records', () => {
    const m = mergeFirstConnect(D(), D([], [A('y', 'ghost')]));
    expect(m.advances).toEqual([]);
  });
});

describe('cloud sanitize', () => {
  it('drops corrupt cloud records instead of crashing', async () => {
    const { dataFromMirror, emptyMirror } = await import('../src/lib/sync.js');
    const m = emptyMirror();
    m.employees.a = { id: 'a', name: 'Ali', salary: 2000, active: true, createdAt: 1 };
    m.advances.bad = { id: 'bad', empId: 'a', date: '2026-02-30', amount: 50 };
    m.advances.ok = { id: 'ok', empId: 'a', date: '2026-11-03', amount: 50 };
    const d = dataFromMirror(m);
    expect(d.advances.map((a) => a.id)).toEqual(['ok']);
  });
});
