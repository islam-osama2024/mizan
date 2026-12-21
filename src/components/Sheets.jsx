import { useRef, useState } from 'react';
import billing from '../billing.config.js';
import { Sheet, Field, Icon } from './ui.jsx';
import { useApp } from '../context.js';
import { canAddEmployee } from '../lib/subscription.js';
import { parseAmount, todayISO, monthOf, advanceClosedMonths, uid, normalizeDigits, validNationalId } from '../lib/calc.js';

export function AdvanceSheet({ empId, onClose }) {
  const { t, data, dispatch, toast, fmt, month } = useApp();
  const list = data.employees.filter((e) => e.active || e.id === empId);
  const [emp, setEmp] = useState(empId || (list.length === 1 ? list[0].id : ''));
  const [amount, setAmount] = useState('');
  const defaultDate = monthOf(todayISO()) === month ? todayISO() : `${month}-01`;
  const [date, setDate] = useState(defaultDate);
  const [note, setNote] = useState('');
  const [installments, setInstallments] = useState('1');
  const submitted = useRef(false);
  const [errs, setErrs] = useState({});

  const submit = (e) => {
    e.preventDefault();
    if (submitted.current) return;
    const er = {};
    const n = parseAmount(amount);
    if (!emp) er.emp = t.errEmployee;
    if (!(n > 0)) er.amount = t.errAmount;
    if (!date) er.date = t.errDate;
    const inst = Math.max(1, Math.min(24, parseInt(installments, 10) || 1));
    if (!er.emp && date && advanceClosedMonths({ empId: emp, date, installments: inst }, data.payouts).length) er.date = t.monthLocked;
    setErrs(er);
    if (Object.keys(er).length) return;
    submitted.current = true;
    dispatch({ type: 'advance/add', advance: { id: uid(), empId: emp, date, amount: n, note: note.trim(), installments: inst } });
    toast(`${t.advAdded}: ${fmt.money(n)}`);
    onClose();
  };

  return (
    <Sheet title={t.logAdvance} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        {!empId && (
          <Field label={t.employee} error={errs.emp} id="f-emp">
            <select id="f-emp" value={emp} onChange={(e) => setEmp(e.target.value)} data-autofocus>
              <option value="">—</option>
              {list.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
          </Field>
        )}
        <Field label={t.amount} hint={fmt.currency} error={errs.amount} id="f-amount">
          <input id="f-amount" className="big-input" inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" data-autofocus={empId ? true : undefined} />
        </Field>
        <Field label={t.date} error={errs.date} id="f-date">
          <input id="f-date" type="date" dir="ltr" value={date} onChange={(e) => setDate(e.target.value)} />
          {date && <p className="hint-line">{`${fmt.weekday(date)} ${fmt.dateFull(date)}`}</p>}
        </Field>
        <Field label={t.installments} hint={t.installmentsHint} id="f-inst">
          <input id="f-inst" type="number" min="1" max="24" inputMode="numeric" value={installments} onChange={(e) => setInstallments(e.target.value)} />
        </Field>
        <Field label={t.note} hint={t.optional} id="f-note">
          <input id="f-note" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <div className="row-actions">
          <button type="button" className="btn ghost" onClick={onClose}>{t.cancel}</button>
          <button type="submit" className="btn primary">{t.save}</button>
        </div>
      </form>
    </Sheet>
  );
}

export function EmployeeSheet({ empId, onClose, onDeleted }) {
  const { t, data, dispatch, toast, confirm, month, plan, go } = useApp();
  const existing = data.employees.find((e) => e.id === empId);
  const [name, setName] = useState(existing?.name || '');
  const [role, setRole] = useState(existing?.role || '');
  const [phone, setPhone] = useState(existing?.phone || '');
  const [payType, setPayType] = useState(existing?.payType || 'monthly');
  const [dailyWage, setDailyWage] = useState(existing?.dailyWage ? String(existing.dailyWage) : '');
  const [salary, setSalary] = useState(existing ? String(existing.salary) : '');
  const [weekOff, setWeekOff] = useState(existing?.weekOff ?? '');
  const [attendance, setAttendance] = useState(existing?.attendance || 'auto');
  const [address, setAddress] = useState(existing?.address || '');
  const [nid, setNid] = useState(existing?.nationalId || '');
  const [startDate, setStartDate] = useState(existing?.startDate || '');
  const [endDate, setEndDate] = useState(existing?.endDate || '');
  const [active, setActive] = useState(existing ? existing.active : true);
  const [errs, setErrs] = useState({});
  const [salaryFrom, setSalaryFrom] = useState(month);

  const submit = (e) => {
    e.preventDefault();
    const er = {};
    const s = parseAmount(salary);
    if (!name.trim()) er.name = t.errName;
    const dw = parseAmount(dailyWage);
    if (payType === 'monthly' && !(s > 0)) er.salary = t.errSalary;
    if (payType === 'daily' && !(dw > 0)) er.daily = t.errDaily;
    if (payType === 'daily' && !startDate) er.start = t.errStartNeeded;
    const nidDigits = normalizeDigits(nid);
    if (!validNationalId(nidDigits)) er.nid = t.errNationalId;
    if (nidDigits && data.employees.some((x) => x.id !== existing?.id && x.nationalId === nidDigits)) er.nid = t.errNationalId;
    setErrs(er);
    if (Object.keys(er).length) return;
    // Free-plan cap: adding (or reactivating) beyond the cap goes to pricing.
    const becomesActive = active !== false && (!existing || existing.active === false) && !existing?.deletedAt;
    if (becomesActive && !canAddEmployee(plan, data.employees)) {
      toast(t.capReached(billing.freeEmployeeCap));
      onClose();
      go('/upgrade');
      return;
    }
    dispatch({ type: 'employee/save', salaryFromMonth: salaryFrom, employee: { id: existing?.id || uid(), name: name.trim(), role: role.trim(), phone: phone.trim(), address: address.trim(), nationalId: nidDigits, salary: payType === 'monthly' ? s : 0, payType, dailyWage: payType === 'daily' ? dw : 0, startDate, endDate, active, weekOff: weekOff === '' ? null : Number(weekOff), attendance } });
    toast(t.empSaved);
    onClose();
  };

  const remove = async () => {
    if (await confirm(t.confirmDeleteEmp(existing.name), { danger: true, label: t.delete })) {
      dispatch({ type: 'employee/remove', id: existing.id });
      toast(t.empDeleted);
      onClose();
      onDeleted?.();
    }
  };

  return (
    <Sheet title={existing ? t.editEmployee : t.addEmployee} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <Field label={t.name} error={errs.name} id="e-name">
          <input id="e-name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} autoComplete="off" data-autofocus />
        </Field>
        <div className="seg paytype" role="group" aria-label={t.payType}>
          <button type="button" aria-pressed={payType === 'monthly'} onClick={() => setPayType('monthly')}>{t.payMonthly}</button>
          <button type="button" aria-pressed={payType === 'daily'} onClick={() => setPayType('daily')}>{t.payDaily}</button>
        </div>
        <div className="two">
          {payType === 'monthly' ? (
            <Field label={t.monthlySalary} hint={useApp().fmt.currency} error={errs.salary} id="e-salary">
              <input id="e-salary" inputMode="decimal" value={salary} onChange={(e) => setSalary(e.target.value)} autoComplete="off" />
            </Field>
          ) : (
            <Field label={t.dailyWage} hint={useApp().fmt.currency} error={errs.daily} id="e-daily">
              <input id="e-daily" inputMode="decimal" value={dailyWage} onChange={(e) => setDailyWage(e.target.value)} autoComplete="off" />
            </Field>
          )}
          <Field label={t.role} hint={t.optional} id="e-role">
            <input id="e-role" value={role} maxLength={80} onChange={(e) => setRole(e.target.value)} />
          </Field>
        </div>
        {existing && <Field label={t.salaryFrom} id="e-salfrom"><input id="e-salfrom" type="month" dir="ltr" value={salaryFrom} onChange={(e) => setSalaryFrom(e.target.value)} /></Field>}
        <Field label={t.phone} hint={t.optional} id="e-phone">
          <input id="e-phone" type="tel" inputMode="tel" value={phone} maxLength={30} onChange={(e) => setPhone(e.target.value)} />
        </Field>
        <Field label={t.address} hint={t.optional} id="e-addr">
          <input id="e-addr" value={address} maxLength={200} onChange={(e) => setAddress(e.target.value)} autoComplete="off" />
        </Field>
        <div className="two">
          <Field label={t.startDate} error={errs.start} id="e-start">
            <input id="e-start" type="date" dir="ltr" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </Field>
          <Field label={t.endDate} error={errs.end} id="e-end">
            <input id="e-end" type="date" dir="ltr" value={endDate} min={startDate || undefined} onChange={(e) => setEndDate(e.target.value)} />
          </Field>
        </div>
        <p className="muted small date-note">{t.endDateHint}</p>
        <Field label={t.weekOff} hint={t.optional} id="e-woff">
          <select id="e-woff" value={weekOff} onChange={(e) => setWeekOff(e.target.value)}>
            <option value="">{t.noWeekOff}</option>
            {[6, 0, 1, 2, 3, 4, 5].map((d) => <option key={d} value={d}>{t.weekdays[d]}</option>)}
          </select>
        </Field>
        <div className="seg paytype" role="group" aria-label={t.attendance}>
          <button type="button" aria-pressed={attendance === 'auto'} onClick={() => setAttendance('auto')}>{t.attModeAuto}</button>
          <button type="button" aria-pressed={attendance === 'mark'} onClick={() => setAttendance('mark')}>{t.attModeMark}</button>
        </div>
        <Field label={t.nationalId} hint={`${t.nationalIdHint}, ${t.optional}`} error={errs.nid} id="e-nid">
          <input id="e-nid" inputMode="numeric" autoComplete="off" maxLength={20} dir="ltr" className="mono" value={nid} onChange={(e) => setNid(e.target.value)} />
        </Field>
        <p className="muted privacy"><Icon name="lock" size={14} /> {t.privateNote}</p>
        {existing && (
          <label className="switch">
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
            <span>{t.activeEmp}</span>
          </label>
        )}
        <div className="row-actions">
          {existing && <button type="button" className="btn danger-ghost" onClick={remove}>{t.delete}</button>}
          <button type="button" className="btn ghost" onClick={onClose}>{t.cancel}</button>
          <button type="submit" className="btn primary">{t.save}</button>
        </div>
      </form>
    </Sheet>
  );
}
