import { useMemo, useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Icon, Chevron, Logo, CountUp, Field } from './ui.jsx';
import { PlanBanner } from './Subscription.jsx';
import { useApp } from '../context.js';
import { renderPayslip, sharePayslip } from '../lib/payslip.js';
import { monthSummary, employeeMonth, addMonths, monthOf, todayISO, payoutFor, daysWorked, parseAmount, isWeekOff } from '../lib/calc.js';

const initials = (name) => name.trim().split(/\s+/).slice(0, 2).map((w) => [...w][0]).join('');

export function MonthBar() {
  const { t, month, setMonth, fmt } = useApp();
  const cur = monthOf(todayISO());
  return (
    <div className="monthbar">
      <button className="icon-btn" onClick={() => setMonth(addMonths(month, -1))} aria-label={t.prevMonth}>
        <Icon name="chevron" className="chev-flip" />
      </button>
      <div className="month-title" aria-live="polite">
        <strong>{fmt.monthLabel(month)}</strong>
        {month !== cur && <button className="link" onClick={() => setMonth(cur)}>{t.thisMonth}</button>}
      </div>
      <button className="icon-btn" onClick={() => setMonth(addMonths(month, 1))} aria-label={t.nextMonth}>
        <Icon name="chevron" className="flip-rtl" />
      </button>
    </div>
  );
}

function Stat({ label, value, tone }) {
  return (
    <div className={`stat ${tone || ''}`}>
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
    </div>
  );
}

export function Home() {
  const { t, data, month, fmt, go, confirm, dispatch, toast, openEmployee, loadDemo, config } = useApp();
  const s = useMemo(() => monthSummary(data.employees, data.advances, data.payouts, month, todayISO(), data.extras), [data, month]);

  const closeMonth = async () => {
    const open = s.rows.filter((r) => !r.paid);
    if (!open.length) return;
    const total = open.reduce((a, r) => a + r.remaining, 0);
    if (await confirm(t.confirmPayAll(open.length, fmt.money(total)), { label: t.closeMonth })) {
      open.forEach((r) => dispatch({ type: 'payout/add', empId: r.emp.id, month, salary: r.salary, amount: r.remaining, paidAt: todayISO(), days: r.days ?? 0, absent: r.absent, bonus: r.bonus, leave: r.leave, prorated: r.prorated ?? undefined, deduction: r.deduction }));
      toast(t.paidToast);
    }
  };

  if (!data.employees.some((e) => !e.deletedAt)) {
    return (
      <>
        <PlanBanner />
        <section className="empty">
          <div className="empty-art" aria-hidden="true"><Logo logo={config.logo} /></div>
          <h2>{t.noEmployees}</h2>
          <p>{t.noEmployeesHint}</p>
          <div className="stack">
            <button className="btn primary" onClick={() => openEmployee(null)}><Icon name="plus" size={18} /> {t.addEmployee}</button>
            {config.allowDemoData && <button className="btn ghost" onClick={loadDemo}>{t.loadDemo}</button>}
          </div>
        </section>
      </>
    );
  }

  return (
    <>
      <PlanBanner />
      <div className="layout"><div className="col-a">
      <MonthBar />
      <section className="hero" aria-label={t.outOfDrawer}>
        <div className="hero-top">
          <span className="hero-label"><Icon name="wallet" size={18} /> {t.outOfDrawer}</span>
          <span className="hero-hint">{t.outOfDrawerHint}</span>
        </div>
        <div className="hero-amount"><CountUp value={s.drawerOut} format={fmt.money} /></div>
        <div className="hero-split">
          <div><span>{t.advances}</span><b><CountUp value={s.totalAdvances} format={fmt.money} /></b></div>
          <div><span>{t.paidDone}</span><b><CountUp value={s.paidRemaining} format={fmt.money} /></b></div>
          <div className="gold"><span>{t.stillDue}</span><b><CountUp value={s.stillDue} format={fmt.money} /></b></div>
        </div>
      </section>

      <div className="stats">
        <Stat label={t.totalSalaries} value={<CountUp value={s.totalSalaries} format={fmt.money} />} />
        <Stat label={t.totalAdvances} value={<CountUp value={s.totalAdvances} format={fmt.money} />} />
        <Stat label={t.totalRemaining} value={<CountUp value={s.totalRemaining} format={fmt.money} />} tone="good" />
      </div>

      </div><div className="col-b">
      <div className="section-head first">
        <h2>{t.team}</h2>
        <span className="muted">{t.paidOf(fmt.num(s.paidCount), fmt.num(s.rows.length))}</span>
      </div>

      <ul className="cards">
        {s.rows.map((r, i) => (
          <li key={r.emp.id} style={{ '--i': i }}>
            <button className="emp-card" onClick={() => go(`/e/${r.emp.id}`)} aria-label={`${r.emp.name}, ${t.remaining} ${fmt.money(r.remaining)}`}>
              <span className={`avatar ${r.paid ? 'paid' : ''}`} aria-hidden="true">{r.paid ? <Icon name="check" size={20} /> : initials(r.emp.name)}</span>
              <span className="emp-main">
                <span className="emp-name">{r.emp.name}{!r.emp.active && <em className="tag">{t.archived}</em>}</span>
                <span className="emp-sub">{r.emp.role || '\u00A0'}</span>
                <span className="bar" role="presentation"><i style={{ width: `${r.usedPct}%` }} className={r.overdrawn ? 'over' : ''} /></span>
                <span className="emp-line">
                  <span>{t.advances} {fmt.money(r.advancesTotal)}</span>
                  <span>{t.salary} {fmt.money(r.salary)}</span>
                  <span className="emp-days">{t.workedShort(fmt.num(r.paidDays), fmt.num(r.absent))}</span>
                </span>
              </span>
              <span className="emp-rest">
                <small>{t.remaining}</small>
                <b className={r.paid ? 'done' : ''}>{fmt.money(r.remaining)}</b>
                {r.paid && <small className="done">{t.paidDone}</small>}
              </span>
              <Chevron />
            </button>
          </li>
        ))}
      </ul>

      {s.rows.length > 0 && (
        s.allPaid ? (
          <p className="closed-note"><Icon name="lock" size={18} /> {t.monthClosed}</p>
        ) : (
          <button className="btn gold wide" onClick={closeMonth}><Icon name="check" size={18} /> {t.closeMonth}</button>
        )
      )}
      </div></div>
    </>
  );
}

function Employment({ emp }) {
  const { t, fmt } = useApp();
  if (!emp.startDate) return null;
  const today = todayISO();
  const days = daysWorked(emp.startDate, emp.endDate, today);
  const full = (iso) => fmt.dateFull(iso);
  return (
    <section className="employment" aria-label={t.employment}>
      <div className="emp-range">
        <div><span>{t.startDate}</span><b>{full(emp.startDate)}</b></div>
        <i aria-hidden="true" />
        <div><span>{t.endDate}</span><b>{emp.endDate ? full(emp.endDate) : t.present}</b></div>
      </div>
      <div className="emp-days"><b>{fmt.num(days)}</b><span>{t.daysWorked}</span></div>
      <p className="muted small">{emp.endDate ? t.daysHowEnded : t.daysHowOngoing}</p>
    </section>
  );
}

function Profile({ emp }) {
  const { t } = useApp();
  const [shown, setShown] = useState(false);
  useEffect(() => { setShown(false); }, [emp.id]);
  useEffect(() => { if (!shown) return; const h = setTimeout(() => setShown(false), 15000); return () => clearTimeout(h); }, [shown]);
  if (!emp.address && !emp.nationalId && !emp.phone) return null;
  const id = emp.nationalId;
  const masked = id ? '\u2022'.repeat(Math.max(0, id.length - 4)) + id.slice(-4) : '';
  return (
    <section className="profile" aria-label={t.profile}>
      {emp.phone && <div><span>{t.phone}</span><a href={`tel:${emp.phone}`} dir="ltr">{emp.phone}</a></div>}
      {emp.address && <div><span>{t.address}</span><b>{emp.address}</b></div>}
      {id && (
        <div>
          <span>{t.nationalId}</span>
          <b className="mono" dir="ltr">{shown ? id : masked}</b>
          <button className="link" aria-pressed={shown} onClick={() => setShown((v) => !v)}>{shown ? t.hide : t.reveal}</button>
        </div>
      )}
    </section>
  );
}

function Attendance({ emp, m }) {
  const { t, month, dispatch, data, lang } = useApp();
  const ex = (data.extras || []).find((x) => x.empId === emp.id && x.month === month);
  const mark = emp.attendance === 'mark';
  const key = mark ? 'presentDates' : 'absentDates';
  const marked = new Set(ex?.[key] || []);
  const counted = new Set(m.dates);
  const [y, mo] = month.split('-').map(Number);
  const total = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const lead = new Date(Date.UTC(y, mo - 1, 1)).getUTCDay();
  const wd = new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en', { weekday: 'narrow', timeZone: 'UTC' });
  const heads = [0, 1, 2, 3, 4, 5, 6].map((i) => wd.format(new Date(Date.UTC(2026, 0, 4 + i))));
  const absentSet = new Set(m.absentList);
  const toggle = (iso) => {
    const next = new Set(marked);
    if (next.has(iso)) next.delete(iso); else next.add(iso);
    dispatch({ type: 'extra/set', empId: emp.id, month, absentDays: ex?.absentDays || 0, leaveDays: ex?.leaveDays || 0, bonus: ex?.bonus || 0, absentDates: mark ? ex?.absentDates || [] : [...next], presentDates: mark ? [...next] : ex?.presentDates || [] });
  };
  if (m.dates.length === 0) return null;
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push(<i key={'b' + i} />);
  for (let d = 1; d <= total; d++) {
    const iso = `${month}-${String(d).padStart(2, '0')}`;
    const isCounted = counted.has(iso);
    const off = isCounted && isWeekOff(emp, iso);
    const cls = !isCounted ? 'na' : off ? 'off' : absentSet.has(iso) ? 'abs' : 'ok';
    cells.push(<button key={iso} type="button" className={`cal-d ${cls}`} disabled={!isCounted || off || m.paid} onClick={() => toggle(iso)} aria-label={`${iso} ${cls}`}>{d}</button>);
  }
  return (
    <section className="adjust cal" aria-label={t.attendance}>
      <h3>{t.attendance}</h3>
      <p className="muted small">{mark ? t.attMarkHint : t.attAutoHint}</p>
      {mark && m.absent >= 5 && <p className="banner" role="alert">{t.attWarn(m.absent)}</p>}
      <div className="cal-grid">{heads.map((h, i) => <b key={'h' + i}>{h}</b>)}{cells}</div>
      <div className="cal-legend"><span><i className="ok" /> {t.attPresent}</span><span><i className="abs" /> {t.attAbsent}</span>{emp.weekOff !== null && emp.weekOff !== undefined && <span><i className="off" /> {t.attOff}</span>}</div>
      <p className="hint-line">{t.attSummary(fmt0(m.paidDays), fmt0(m.absent), fmt0(m.offCount))}</p>
    </section>
  );
}
const fmt0 = (n) => String(n);

function Adjustments({ emp, m }) {
  const { t, month, dispatch } = useApp();
  const { data } = useApp();
  const ex = (data.extras || []).find((x) => x.empId === emp.id && x.month === month);
  const [absent, setAbsent] = useState(String(ex?.absentDays || ''));
  const [leave, setLeave] = useState(String(ex?.leaveDays || ''));
  const [bonus, setBonus] = useState(ex?.bonus ? String(ex.bonus) : '');
  useEffect(() => { setAbsent(String(ex?.absentDays || '')); setLeave(String(ex?.leaveDays || '')); setBonus(ex?.bonus ? String(ex.bonus) : ''); }, [emp.id, month, ex?.absentDays, ex?.leaveDays, ex?.bonus]);
  const commit = () => {
    const a = Math.min(Math.round(parseAmount(absent)) || 0, m.days ?? 0);
    const l = Math.min(Math.round(parseAmount(leave)) || 0, Math.max(0, (m.days ?? 0) - a));
    const b = parseAmount(bonus) || 0;
    dispatch({ type: 'extra/set', empId: emp.id, month, absentDays: m.dated ? 0 : a, leaveDays: l, bonus: b, absentDates: ex?.absentDates || [], presentDates: ex?.presentDates || [] });
  };
  return (
    <section className="adjust" aria-label={t.adjustments}>
      <div className="two">
        {(
          <Field label={t.leaveDays} hint={t.leaveHint} id="x-leave">
            <input id="x-leave" inputMode="numeric" value={leave} disabled={m.paid} onChange={(e) => setLeave(e.target.value)} onBlur={commit} placeholder="0" />
          </Field>
        )}
        {!m.dated && (
          <Field label={t.absentDays} id="x-absent">
            <input id="x-absent" inputMode="numeric" value={absent} disabled={m.paid} onChange={(e) => setAbsent(e.target.value)} onBlur={commit} placeholder="0" />
          </Field>
        )}
        <Field label={t.bonus} hint={t.optional} id="x-bonus">
          <input id="x-bonus" inputMode="decimal" value={bonus} disabled={m.paid} onChange={(e) => setBonus(e.target.value)} onBlur={commit} placeholder="0" />
        </Field>
      </div>
      {m.paid && <p className="muted small">{t.closedMonthNote}</p>}
    </section>
  );
}

export function EmployeeDetail({ id }) {
  const { t, lang, config, data, month, fmt, go, dispatch, toast, confirm, openAdvance, openEmployee } = useApp();
  const emp = data.employees.find((e) => e.id === id);
  if (!emp) return <section className="empty"><p>—</p><button className="btn ghost" onClick={() => go('/')}>{t.back}</button></section>;
  const m = employeeMonth(emp, data.advances, data.payouts, month, todayISO(), data.extras);

  const pay = async () => {
    if (await confirm(t.confirmPay(emp.name, fmt.money(m.remaining)), { label: t.markPaid })) {
      dispatch({ type: 'payout/add', empId: emp.id, month, salary: m.salary, amount: m.remaining, paidAt: todayISO(), days: m.days ?? 0, absent: m.absent, bonus: m.bonus, leave: m.leave, prorated: m.prorated ?? undefined, deduction: m.deduction });
      toast(t.paidToast);
    }
  };
  const undoPay = () => {
    dispatch({ type: 'payout/undo', empId: emp.id, month });
    toast(t.undoneToast);
  };
  const removeAdv = (a) => {
    dispatch({ type: 'advance/remove', id: a.id });
    toast(t.advDeleted, { action: { label: t.undo, run: () => dispatch({ type: 'advance/add', advance: a }) } });
  };

  // Last 6 months
  const hist = [0, 1, 2, 3, 4, 5].map((i) => addMonths(month, -i)).map((mm) => ({ mm, r: employeeMonth(emp, data.advances, data.payouts, mm, todayISO(), data.extras) })).filter((h) => h.r.advancesTotal > 0 || h.r.paid || h.mm === month);

  const worked = m.salary - m.advancesTotal;
  const [slip, setSlip] = useState(null);
  const openSlip = async () => {
    setSlip({ busy: true });
    const blob = await renderPayslip({ m, month, lang, t, fmt, config, emp });
    setSlip({ blob, url: URL.createObjectURL(blob) });
  };
  const closeSlip = () => { if (slip?.url) URL.revokeObjectURL(slip.url); setSlip(null); };
  return (
    <>
      <div className="detail-top">
        <button className="icon-btn" onClick={() => go('/')} aria-label={t.back}><Icon name="chevron" className="chev-flip" /></button>
        <div className="detail-title">
          <h1>{emp.name}</h1>
          <span className="muted">{emp.role}</span>
        </div>
        <button className="icon-btn" onClick={() => openEmployee(emp.id)} aria-label={t.edit}><Icon name="edit" /></button>
      </div>
      <div className="layout"><div className="col-a">
      <Employment emp={emp} />
      <Profile emp={emp} />
      <MonthBar />
      <Adjustments emp={emp} m={m} />
      <Attendance emp={emp} m={m} />

      <section className="calc" aria-label={t.remaining}>
        <div className="calc-row"><span>{m.daily ? t.perDay : t.salary}{m.daily && <small> ({m.absent > 0 ? t.daysAbsent(fmt.num(m.days), fmt.num(m.absent), fmt.num(m.paidDays)) + ' ' : ''}{t.daysTimes(fmt.num(m.paidDays), fmt.money(m.dailyWage))})</small>}</span><b>{fmt.money(m.daily ? m.base : (m.prorated ?? m.effectiveSalary))}</b></div>
        {!m.daily && m.absent > 0 && <div className="calc-row minus"><span>{t.absentDays} <small>({fmt.money(m.effectiveSalary)} ÷ 30 × {fmt.num(m.absent)})</small></span><b>− {fmt.money(m.deduction)}</b></div>}
        <p className="hint-line">{t.workedLine(fmt.num(m.paidDays), fmt.num(m.absent), fmt.num(m.days))}</p>
        {m.leave > 0 && <p className="hint-line">{t.leaveLine(fmt.num(m.leave))}</p>}
        {m.bonus > 0 && <div className="calc-row plus"><span>{t.bonus}</span><b>+ {fmt.money(m.bonus)}</b></div>}
        <div className="calc-row minus"><span>{t.advances} <small>({t.advancesCount(m.advances.length)})</small></span><b>− {fmt.money(m.advancesTotal)}</b></div>
        {m.carryIn > 0 && <div className="calc-row minus"><span>{t.carriedAdvance}</span><b>− {fmt.money(m.carryIn)}</b></div>}
        <div className={`calc-total ${m.paid ? 'done' : ''}`}>
          <span>{m.paid ? t.paidDone : t.remaining}</span>
          <b><CountUp value={m.remaining} format={fmt.money} /></b>
        </div>
        <div className="bar big" role="presentation"><i style={{ width: `${m.usedPct}%` }} className={m.overdrawn ? 'over' : ''} /></div>
        {m.overdrawn > 0 && <p className="warn"><Icon name="alert" size={18} /> {t.overdrawn(fmt.money(m.overdrawn))}</p>}
        {worked >= 0 && !m.paid && m.advancesTotal > 0 && <p className="hint-line">{fmt.money(m.salary)} − {fmt.money(m.advancesTotal)} = {fmt.money(worked)}</p>}
        {m.paid ? (
          <div className="paid-row">
            <span><Icon name="check" size={18} /> {t.paidOn(fmt.date(m.paidAt))}</span>
            <button className="btn ghost small" onClick={undoPay}><Icon name="undo" size={16} /> {t.undoPaid}</button>
          </div>
        ) : (
          <button className="btn gold wide" onClick={pay}><Icon name="check" size={18} /> {t.markPaid} · {fmt.money(m.remaining)}</button>
        )}
      </section>
      <button className="btn ghost wide ps-btn" onClick={openSlip}><Icon name="share" size={18} /> {t.payslipBtn}</button>
      {slip && createPortal(
        <div className="ps-modal" role="dialog" aria-modal="true" aria-label={t.payslip} onClick={(e) => e.target === e.currentTarget && closeSlip()}>
          <div className="ps-card">
            {slip.busy ? <p className="muted pad">{t.payslipBusy}</p> : <img src={slip.url} alt={t.payslip} />}
            {slip.blob && (
              <div className="ps-actions">
                <button className="btn gold" onClick={async () => { const r = await sharePayslip(slip.blob, `${emp.name}-${month}`); if (r === 'downloaded') toast(t.payslipSave); }}><Icon name="share" size={18} /> {t.payslipShare}</button>
                <button className="btn ghost" onClick={closeSlip}>{t.close}</button>
              </div>
            )}
            <p className="muted ps-note">{t.payslipNote}</p>
          </div>
        </div>, document.body)}

      </div><div className="col-b">
      <div className="section-head">
        <h2>{t.advancesHistory}</h2>
        {!m.paid && <button className="btn primary small" onClick={() => openAdvance(emp.id)}><Icon name="plus" size={16} /> {t.addAdvance}</button>}
      </div>
      {m.advances.length === 0 ? (
        <p className="muted pad">{t.noAdvances}</p>
      ) : (
        <ul className="timeline">
          {m.advances.map((a) => (
            <li key={a.id}>
              <span className="dot" aria-hidden="true" />
              <div className="tl-main">
                <b>{fmt.money(a.amount)}</b>
                <span className="muted">{fmt.weekday(a.date)} {fmt.date(a.date)}{a.note ? ` · ${a.note}` : ''}</span>
              </div>
              {!m.paid && <button className="icon-btn danger-i" onClick={() => removeAdv(a)} aria-label={`${t.deleteAdv} ${fmt.money(a.amount)}`}><Icon name="trash" size={18} /></button>}
            </li>
          ))}
        </ul>
      )}

      {hist.length > 1 && (
        <>
          <div className="section-head"><h2>{t.history}</h2></div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>{t.month}</th><th>{t.hSalary}</th><th>{t.hAdv}</th><th>{t.hRest}</th></tr></thead>
              <tbody>
                {hist.map(({ mm, r }) => (
                  <tr key={mm} className={mm === month ? 'cur' : ''}>
                    <td>{fmt.monthShort(mm)} {mm.slice(0, 4)}</td>
                    <td>{fmt.num(r.salary)}</td><td>{fmt.num(r.advancesTotal)}</td>
                    <td>{fmt.num(r.remaining)} {r.paid && <Icon name="check" size={14} className="ok" />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      </div></div>
    </>
  );
}

export function Team() {
  const { t, data, fmt, go, openEmployee } = useApp();
  const list = data.employees.filter((e) => !e.deletedAt).sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name));
  return (
    <>
      <div className="section-head big-head">
        <h1>{t.team}</h1>
        <button className="btn primary small" onClick={() => openEmployee(null)}><Icon name="plus" size={16} /> {t.addEmployee}</button>
      </div>
      {list.length === 0 && <p className="muted pad">{t.noEmployeesHint}</p>}
      <ul className="cards">
        {list.map((e, i) => (
          <li key={e.id} style={{ '--i': i }}>
            <div className="emp-card plain">
              <button className="emp-hit" onClick={() => go(`/e/${e.id}`)}>
                <span className="avatar" aria-hidden="true">{initials(e.name)}</span>
                <span className="emp-main">
                  <span className="emp-name">{e.name}{!e.active && <em className="tag">{t.archived}</em>}</span>
                  <span className="emp-sub">{e.role || '\u00A0'}</span>
                </span>
                <span className="emp-rest"><small>{e.payType === 'daily' ? t.perDay : t.salary}</small><b>{fmt.money(e.payType === 'daily' ? e.dailyWage : e.salary)}</b></span>
              </button>
              <button className="icon-btn" onClick={() => openEmployee(e.id)} aria-label={`${t.edit} ${e.name}`}><Icon name="edit" /></button>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
