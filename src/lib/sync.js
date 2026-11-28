// Pure sync helpers (no Firebase imports) so they can be unit-tested.
// Cloud layout: users/{uid}/{employees|advances|payouts}/{id}  (one doc per record)
// One doc per record means two devices editing different records never collide.

export const COLLECTIONS = ['employees', 'advances', 'payouts'];
export const emptyMirror = () => ({ employees: {}, advances: {}, payouts: {} });

const stable = (o) => JSON.stringify(o, Object.keys(o).sort());
const clean = (o) => {
  const c = { ...o };
  delete c.updatedAt;
  return c;
};

export function mirrorFromData(data) {
  const m = emptyMirror();
  for (const col of COLLECTIONS) for (const r of data[col]) m[col][r.id] = clean(r);
  return m;
}

/** What must be written/deleted so the cloud matches `data`. */
export function diff(mirror, data) {
  const sets = [];
  const deletes = [];
  for (const col of COLLECTIONS) {
    const seen = new Set();
    for (const r of data[col]) {
      seen.add(r.id);
      const prev = mirror[col][r.id];
      if (!prev || stable(prev) !== stable(clean(r))) sets.push({ col, id: r.id, obj: clean(r) });
    }
    for (const id of Object.keys(mirror[col])) if (!seen.has(id)) deletes.push({ col, id });
  }
  return { sets, deletes };
}

export function applyChanges(mirror, changes) {
  const next = { employees: { ...mirror.employees }, advances: { ...mirror.advances }, payouts: { ...mirror.payouts } };
  for (const c of changes) {
    if (c.type === 'removed') delete next[c.col][c.id];
    else next[c.col][c.id] = { ...clean(c.data), id: c.id };
  }
  return next;
}

export function dataFromMirror(mirror) {
  const employees = Object.values(mirror.employees).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0) || String(a.name).localeCompare(String(b.name)));
  const advances = Object.values(mirror.advances);
  const payouts = Object.values(mirror.payouts);
  return { version: 1, employees, advances, payouts };
}

/** First time this device meets this cloud account: keep both sides. */
export function mergeFirstConnect(cloudData, localData) {
  const out = { version: 1, employees: [...cloudData.employees], advances: [...cloudData.advances], payouts: [...cloudData.payouts] };
  for (const col of COLLECTIONS) {
    const ids = new Set(out[col].map((r) => r.id));
    for (const r of localData[col]) if (!ids.has(r.id)) out[col].push(r);
  }
  // Drop records whose employee does not exist
  const emp = new Set(out.employees.map((e) => e.id));
  out.advances = out.advances.filter((a) => emp.has(a.empId));
  out.payouts = out.payouts.filter((p) => emp.has(p.empId));
  return out;
}

export const chunk = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));
