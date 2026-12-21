import { useState } from 'react';
import billing from '../billing.config.js';
import { Field, Icon, Logo, Wordmark } from './ui.jsx';
import { useApp } from '../context.js';
import * as cloud from '../lib/cloud.js';

// Sign-in screen (#/auth). The app stays fully usable signed-out on
// the free tier; this screen is only for sync + subscription, and a
// first sign-in auto-starts the free trial.
export default function AuthScreen() {
  const { t, config, go, toast } = useApp();
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [errs, setErrs] = useState({});
  const [formErr, setFormErr] = useState('');

  const run = async (fn, after) => {
    setBusy(true); setFormErr('');
    try { await fn(); after?.(); } catch (e) { setFormErr(t.authErr[e?.code] || t.authErr.default); }
    setBusy(false);
  };
  const validate = (needPw = true) => {
    const er = {};
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) er.email = t.errEmail;
    if (needPw && pw.length < 6) er.pw = t.errPassword;
    setErrs(er);
    return !Object.keys(er).length;
  };
  const submit = (kind) => (e) => { e?.preventDefault?.(); if (validate()) run(() => (kind === 'in' ? cloud.signIn(email.trim(), pw) : cloud.signUp(email.trim(), pw)), () => go('/settings')); };
  const reset = () => { if (validate(false)) run(async () => { await cloud.resetPassword(email.trim()); toast(t.resetSent); }); };

  return (
    <div className="auth">
      <div className="auth-card">
        <div className="empty-art" aria-hidden="true"><Logo logo={config.logo} /></div>
        <h1 className="auth-wm"><Wordmark config={config} size="xl" /></h1>
        <p className="muted"><b>{t.authTitle}</b></p>
        <p className="muted">{t.authHint}</p>
        <p className="muted">{t.trialNote(billing.trialDays)}</p>
        <form onSubmit={submit('in')} noValidate>
          <Field label={t.email} error={errs.email} id="a-email">
            <input id="a-email" type="email" inputMode="email" autoComplete="username" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Field label={t.password} error={errs.pw} id="a-pw">
            <input id="a-pw" type="password" autoComplete="current-password" dir="ltr" value={pw} onChange={(e) => setPw(e.target.value)} />
          </Field>
          {formErr && <p className="err" role="alert">{formErr}</p>}
          <div className="stack">
            <button type="submit" className="btn primary" disabled={busy}>{t.signIn}</button>
            <button type="button" className="btn ghost" disabled={busy} onClick={submit('up')}>{t.signUp}</button>
          </div>
          <button type="button" className="link center" onClick={reset} disabled={busy}>{t.forgot}</button>
        </form>
        <div className="or"><span>{t.or}</span></div>
        <button className="btn ghost wide0" disabled={busy} onClick={() => run(cloud.signInGoogle, () => go('/settings'))}>{t.google}</button>
        <button className="link center" onClick={() => go('/')}>{t.localOnly}</button>
        <p className="muted privacy center"><Icon name="lock" size={14} /> {t.dataOnDevice}</p>
      </div>
    </div>
  );
}
