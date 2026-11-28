import { useMemo, useState, useEffect } from 'react';
import { useApp } from '../context.js';
import { MonthBar } from './Views.jsx';
import { reportData } from '../lib/report.js';
import { Icon } from './ui.jsx';

const COLORS = { advances: '#c9a24a', paidRemaining: '#16794a', stillDue: '#8fb9a0' };

function Donut({ parts, total, centerLabel, centerValue }) {
  const R = 70, C = 2 * Math.PI * R;
  const [go, setGo] = useState(false);
  useEffect(() => { const id = requestAnimationFrame(() => setGo(true)); return () => cancelAnimationFrame(id); }, []);
  let off = 0;
  return (
    <svg viewBox="0 0 180 180" className="donut" role="img" aria-label={centerLabel}>
      <circle cx="90" cy="90" r={R} fill="none" stroke="var(--surface-2)" strokeWidth="26" />
      {total > 0 && parts.filter((p) => p.value > 0).map((p) => {
        const len = (p.value / total) * C;
        const el = (
          <circle key={p.key} cx="90" cy="90" r={R} fill="none" stroke={COLORS[p.key]} strokeWidth="26" strokeLinecap="butt"
            strokeDasharray={`${go ? Math.max(0, len - 2) : 0} ${C}`} strokeDashoffset={-off} transform="rotate(-90 90 90)"
            style={{ transition: 'stroke-dasharray 1s cubic-bezier(.3,.9,.3,1)' }} />
        );
        off += len;
        return el;
      })}
      <text x="90" y="84" textAnchor="middle" className="donut-l">{centerLabel}</text>
      <text x="90" y="108" textAnchor="middle" className="donut-v">{centerValue}</text>
    </svg>
  );
}

function Rank({ item, i, max, fmt, t }) {
  const [go, setGo] = useState(false);
  useEffect(() => { const id = setTimeout(() => setGo(true), 80 + i * 90); return () => clearTimeout(id); }, [i]);
  const w = max > 0 ? Math.max(item.advances > 0 ? 4 : 0, (item.advances / max) * 100) : 0;
  return (
    <li className="rank-row">
      <span className={`rank-n n${i + 1}`}>{fmt.num(i + 1)}</span>
      <div className="rank-main">
        <div className="rank-top"><b>{item.name}</b><span>{fmt.money(item.advances)}</span></div>
        <div className="rank-bar"><i style={{ width: go ? `${w}%` : '0%' }} /></div>
        <small className="muted">{t.advancesCount(item.count)}</small>
      </div>
    </li>
  );
}

function Compare({ c, fmt, t }) {
  const max = Math.max(c.cur, c.prev, 1);
  const up = c.delta > 0;
  const label = c.pct === null ? t.newThisMonth : c.delta === 0 ? '0%' : `${up ? '▲' : '▼'} ${fmt.num(Math.abs(c.pct))}%`;
  return (
    <div className="cmp">
      <div className="cmp-head"><span>{t[c.key]}</span><span className={`chip ${c.delta === 0 ? '' : up ? 'up' : 'down'}`}>{label}</span></div>
      <div className="cmp-line"><small>{t.thisMonth}</small><div className="cmp-bar"><i className="now" style={{ width: `${(c.cur / max) * 100}%` }} /></div><b>{fmt.num(c.cur)}</b></div>
      <div className="cmp-line"><small>{t.lastMonth}</small><div className="cmp-bar"><i className="was" style={{ width: `${(c.prev / max) * 100}%` }} /></div><b>{fmt.num(c.prev)}</b></div>
    </div>
  );
}

export default function Report() {
  const { t, data, month, fmt } = useApp();
  const r = useMemo(() => reportData(data, month), [data, month]);
  const maxAdv = Math.max(0, ...r.ranking.map((x) => x.advances));
  const empty = r.cur.rows.length === 0;
  return (
    <>
      <MonthBar />
      <h1 className="page-title"><Icon name="chart" size={24} /> {t.report}</h1>
      {empty ? <p className="muted pad">{t.reportEmpty}</p> : (
        <div className="layout">
          <div className="col-a">
            <section className="rcard">
              <h2>{t.whereMoneyGoes}</h2>
              <div className="donut-wrap">
                <Donut parts={r.split} total={r.cur.totalSalaries} centerLabel={t.totalSalaries} centerValue={fmt.num(r.cur.totalSalaries)} />
                <ul className="legend">
                  {r.split.map((p) => (
                    <li key={p.key}><i style={{ background: COLORS[p.key] }} /><span>{t[`split_${p.key}`]}</span><b>{fmt.money(p.value)}</b></li>
                  ))}
                  {r.bonusTotal > 0 && <li className="note"><span>{t.bonusIncluded(fmt.money(r.bonusTotal))}</span></li>}
                </ul>
              </div>
            </section>
            <section className="rcard">
              <h2>{t.vsLastMonth}</h2>
              {r.hasPrev ? r.compare.map((c) => <Compare key={c.key} c={c} fmt={fmt} t={t} />) : <p className="muted">{t.noLastMonth}</p>}
            </section>
          </div>
          <div className="col-b">
            <section className="rcard">
              <h2>{t.mostAdvances}</h2>
              {maxAdv === 0 ? <p className="muted">{t.noAdvances}</p> : (
                <ol className="rank">{r.ranking.map((it, i) => <Rank key={it.id} item={it} i={i} max={maxAdv} fmt={fmt} t={t} />)}</ol>
              )}
            </section>
          </div>
        </div>
      )}
    </>
  );
}
