import { useCallback, useEffect, useState } from 'react';
import billing from '../billing.config.js';
import { useApp } from '../context.js';
import { Field, Icon } from './ui.jsx';
import * as cloud from '../lib/cloud.js';
import { activationRecord, resolvePlan } from '../lib/subscription.js';

const planName = (t, plan) => ({ free: t.planFree, trial: t.planTrial, monthly: t.planMonthly, yearly: t.planYearly })[plan] || t.planFree;
const fmtDate = (lang, ms) => new Date(ms).toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

function CopyBtn({ value, label }) {
  const { t, toast } = useApp();
  const copy = async () => {
    try { await navigator.clipboard.writeText(value); toast(t.copied); } catch { /* clipboard unavailable */ }
  };
  return (
    <button type="button" className="btn ghost small" onClick={copy} aria-label={`${t.copy} ${label || value}`}>
      <Icon name="copy" size={16} /> {t.copy}
    </button>
  );
}

/** One-line summary of the current plan, shared by Settings + Upgrade. */
function PlanStatus() {
  const { t, lang, plan } = useApp();
  return (
    <div className="plan-status">
      <span className={`plan-chip ${plan.status}`}><Icon name="star" size={14} /> {planName(t, plan.plan)}</span>
      {plan.status === 'free' && <span className="muted">{t.planFreeDesc(billing.freeEmployeeCap)}</span>}
      {(plan.status === 'trial' || plan.status === 'paid') && (
        <span className="muted">{t.daysLeft(plan.daysLeft)} · {t.expiresOn(fmtDate(lang, plan.expiresAt))}</span>
      )}
      {plan.status === 'expired' && <span className="muted">{t.expiredNote}</span>}
    </div>
  );
}

/** Slim banner on Home: free-plan / trial-ending nudge. Hidden for paid. */
export function PlanBanner() {
  const { t, plan, cloudState, go } = useApp();
  if (!cloud.cloudEnabled) return null;
  if (plan.status === 'trial' && plan.daysLeft <= 3) {
    return (
      <div className="plan-banner" role="status">
        <Icon name="star" size={18} />
        <span>{t.trialBanner(plan.daysLeft)}</span>
        <button className="btn gold small" onClick={() => go('/upgrade')}>{t.viewPlans}</button>
      </div>
    );
  }
  if (plan.status === 'free' || plan.status === 'expired') {
    return (
      <div className="plan-banner" role="status">
        <Icon name="cloud" size={18} />
        <span>{t.freeBanner(billing.freeEmployeeCap)}</span>
        <button className="btn gold small" onClick={() => go(cloudState.user ? '/upgrade' : '/auth')}>{t.tryFree}</button>
      </div>
    );
  }
  return null;
}

/** Settings panel: current plan, upgrade entry, account id. */
export function PlanPanel() {
  const { t, plan, cloudState, go } = useApp();
  if (!cloud.cloudEnabled) return null;
  const user = cloudState.user;
  return (
    <section className="panel">
      <h2><Icon name="star" size={18} /> {t.planTitle}</h2>
      <p className="muted">{t.currentPlan}</p>
      <PlanStatus />
      {!user && <p className="muted">{t.trialNote(billing.trialDays)}</p>}
      <div className="stack">
        {!user && <button className="btn primary" onClick={() => go('/auth')}>{t.signIn} / {t.signUp}</button>}
        <button className="btn gold" onClick={() => go('/upgrade')}>{t.upgrade}</button>
      </div>
      {user && (
        <div className="account-id">
          <span className="muted">{t.yourAccount}: <b dir="ltr">{user.email || ''}</b></span>
          <span className="muted">{t.accountId}: <code dir="ltr">{user.uid}</code></span>
          <CopyBtn value={user.uid} label={t.accountId} />
        </div>
      )}
    </section>
  );
}

/** Pricing + payment screen (#/upgrade). */
export function UpgradeScreen() {
  const { t, lang, plan, cloudState, go } = useApp();
  const [selected, setSelected] = useState('yearly');
  const user = cloudState.user;
  const yearlySaving = billing.plans.monthly.price * 12 - billing.plans.yearly.price;
  const proofText = t.proofMsg(`${planName(t, selected)} — ${billing.plans[selected].price} ${lang === 'ar' ? 'جنيه' : 'EGP'}`, user?.email);
  const waLink = `https://wa.me/${billing.payment.whatsapp}?text=${encodeURIComponent(proofText)}`;

  const card = (key, title, price, per, desc, badge) => (
    <button
      type="button"
      key={key}
      className={`plan-card ${selected === key ? 'selected' : ''} ${key === 'yearly' ? 'featured' : ''}`}
      aria-pressed={selected === key}
      onClick={() => setSelected(key)}
    >
      {badge && <span className="plan-badge">{badge}</span>}
      <span className="plan-card-title">{title}</span>
      <span className="plan-price"><b>{price}</b> <small>{per}</small></span>
      <span className="muted">{desc}</span>
      {plan.plan === key && <span className="tag">{t.currentPlan}</span>}
    </button>
  );

  return (
    <>
      <div className="section-head big-head"><h1>{t.upgradeTitle}</h1></div>

      <section className="panel">
        <p className="muted">{t.currentPlan}</p>
        <PlanStatus />
        <p className="muted">{t.trialNote(billing.trialDays)}</p>
      </section>

      <div className="plan-grid">
        {card('free', t.planFree, 0, lang === 'ar' ? 'جنيه' : 'EGP', t.planFreeDesc(billing.freeEmployeeCap))}
        {card('monthly', t.planMonthly, billing.plans.monthly.price, t.perMonth, t.planPaidDesc)}
        {card('yearly', t.planYearly, billing.plans.yearly.price, t.perYear, `${t.planPaidDesc} · ${t.saveYearly(yearlySaving)}`, t.bestValue)}
      </div>

      {!user && (
        <section className="panel">
          <p className="muted">{t.signInFirst}</p>
          <button className="btn primary wide0" onClick={() => go('/auth')}>{t.signIn} / {t.signUp}</button>
        </section>
      )}

      <section className="panel">
        <h2><Icon name="wallet" size={18} /> {t.payTitle}</h2>
        <p className="muted">{t.paySteps}</p>
        <div className="pay-row">
          <span><b>{t.vodafoneCash}</b><br /><span dir="ltr" className="pay-value">{billing.payment.vodafoneCash}</span></span>
          <CopyBtn value={billing.payment.vodafoneCash} label={t.vodafoneCash} />
        </div>
        <div className="pay-row">
          <span><b>{t.instapay}</b><br /><span dir="ltr" className="pay-value">{billing.payment.instapayAddress}</span></span>
          <span className="pay-actions">
            <CopyBtn value={billing.payment.instapayAddress} label={t.instapay} />
            <a className="btn ghost small" href={billing.payment.instapayLink} target="_blank" rel="noreferrer">{t.openInstapay}</a>
          </span>
        </div>
        <a className="btn gold wide" href={waLink} target="_blank" rel="noreferrer">
          <Icon name="phone" size={18} /> {t.sendProof}
        </a>
        {user && (
          <div className="account-id">
            <span className="muted">{t.yourAccount}: <b dir="ltr">{user.email || ''}</b></span>
            <span className="muted">{t.accountId}: <code dir="ltr">{user.uid}</code></span>
            <CopyBtn value={user.uid} label={t.accountId} />
          </div>
        )}
      </section>
    </>
  );
}

/**
 * Owner-only panel: list subscribers and activate/renew by UID.
 * Renders only when the signed-in UID equals billing.adminUid
 * (null until Eslam sets it, so it never shows by default).
 * Firestore rules enforce the same restriction server-side.
 */
export function AdminPanel() {
  const { t, lang, cloudState, toast } = useApp();
  const [subs, setSubs] = useState(null);
  const [uid, setUid] = useState('');
  const [email, setEmail] = useState('');
  const [months, setMonths] = useState(12);
  const [busy, setBusy] = useState(false);
  const isAdmin = !!billing.adminUid && cloudState.user?.uid === billing.adminUid;

  const load = useCallback(async () => {
    try { setSubs(await cloud.listSubscriptions()); } catch { setSubs([]); }
  }, []);
  useEffect(() => { if (isAdmin) load(); }, [isAdmin, load]);

  if (!isAdmin) return null;

  const activate = async (targetUid, m, targetEmail) => {
    const id = (targetUid || '').trim();
    if (!id || busy) return;
    setBusy(true);
    try {
      const existing = await cloud.getSubscription(id);
      await cloud.activateSubscription(id, activationRecord(existing, m, Date.now(), (targetEmail || '').trim()));
      toast(t.adminDone);
      setUid(''); setEmail('');
      await load();
    } catch {
      toast(t.adminFail, { kind: 'error' });
    }
    setBusy(false);
  };

  return (
    <section className="panel">
      <h2><Icon name="shield" size={18} /> {t.adminTitle}</h2>
      <h3>{t.adminSubscribers}</h3>
      {subs === null && <p className="muted">…</p>}
      {subs?.length === 0 && <p className="muted">{t.adminNone}</p>}
      {subs?.map(({ uid: id, record }) => {
        const p = resolvePlan(record);
        return (
          <div key={id} className="sub-row">
            <span className="sub-main">
              <b dir="ltr">{record.email || id}</b>
              <small className="muted">
                {planName(t, record.plan)} · {t.planStatus[p.status]} · {t.expiresOn(fmtDate(lang, record.expiresAt))}
                {p.daysLeft > 0 ? ` · ${t.daysLeft(p.daysLeft)}` : ''}
              </small>
              <code dir="ltr" className="muted small">{id}</code>
            </span>
            <span className="pay-actions">
              <button className="btn ghost small" disabled={busy} onClick={() => activate(id, 1, record.email)}>+{t.adminMonths1}</button>
              <button className="btn ghost small" disabled={busy} onClick={() => activate(id, 12, record.email)}>+{t.adminMonths12}</button>
            </span>
          </div>
        );
      })}
      <button className="btn ghost" onClick={load} disabled={busy}>{t.adminLoad}</button>

      <h3>{t.adminActivate}</h3>
      <Field label={t.accountId} hint={t.adminUidHint} id="adm-uid">
        <input id="adm-uid" dir="ltr" autoCapitalize="none" autoComplete="off" value={uid} onChange={(e) => setUid(e.target.value)} />
      </Field>
      <Field label={t.email} hint={t.adminEmailHint} id="adm-email">
        <input id="adm-email" type="email" dir="ltr" autoCapitalize="none" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      <div className="seg" role="group" aria-label={t.adminActivate}>
        <button aria-pressed={months === 1} onClick={() => setMonths(1)}>{t.adminMonths1}</button>
        <button aria-pressed={months === 12} onClick={() => setMonths(12)}>{t.adminMonths12}</button>
      </div>
      <button className="btn primary wide0" disabled={busy || !uid.trim()} onClick={() => activate(uid, months, email)}>{t.adminActivate}</button>
    </section>
  );
}
