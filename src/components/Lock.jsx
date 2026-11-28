import { useState } from 'react';
import { Field, Icon, Logo, Wordmark } from './ui.jsx';
import { useApp } from '../context.js';
import { verifyLock } from '../lib/lock.js';

export default function LockScreen({ onUnlock }) {
  const { t, config } = useApp();
  const [user, setUser] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    const ok = await verifyLock(user, pw);
    setBusy(false);
    if (ok) onUnlock(); else setErr(t.lockWrong);
  };
  return (
    <div className="auth">
      <div className="auth-card">
        <div className="empty-art" aria-hidden="true"><Logo logo={config.logo} /></div>
        <h1 className="auth-wm"><Wordmark config={config} size="xl" /></h1>
        <p className="muted"><b>{t.lockTitle}</b></p>
        <form onSubmit={submit} noValidate>
          <Field label={t.username} id="l-user"><input id="l-user" autoComplete="username" dir="ltr" autoCapitalize="none" value={user} onChange={(e) => setUser(e.target.value)} /></Field>
          <Field label={t.password} id="l-pw"><input id="l-pw" type="password" autoComplete="current-password" dir="ltr" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
          {err && <p className="err" role="alert">{err}</p>}
          <button type="submit" className="btn primary" disabled={busy}>{t.signIn}</button>
        </form>
        <p className="muted privacy center"><Icon name="lock" size={14} /> {t.dataOnDevice}</p>
      </div>
    </div>
  );
}
