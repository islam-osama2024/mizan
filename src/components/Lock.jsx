import { useEffect, useState } from 'react';
import { Field, Icon, Logo, Wordmark } from './ui.jsx';
import { useApp } from '../context.js';
import { verifyLock, recoverLock, biometricsAvailable, biometricRegistered, unlockWithBiometric } from '../lib/lock.js';
import * as cloud from '../lib/cloud.js';

// Device-lock screen. Paths in: biometric (fingerprint/Face ID, when
// registered on this device), username + lock password, or recovery
// ("forgot the lock password?") — sign in with the owner's Firebase
// account to prove ownership; on success the device lock is removed
// and the user enters signed in. While this screen is up, App pauses
// cloud sync and trial auto-start.
export default function LockScreen({ onUnlock }) {
  const { t, config, toast } = useApp();
  const [mode, setMode] = useState('unlock'); // 'unlock' | 'recover'
  const [user, setUser] = useState('');
  const [pw, setPw] = useState('');
  const [email, setEmail] = useState('');
  const [acctPw, setAcctPw] = useState('');
  const [err, setErr] = useState('');
  const [errs, setErrs] = useState({});
  const [busy, setBusy] = useState(false);
  const [bio, setBio] = useState(false);

  useEffect(() => {
    let dead = false;
    if (biometricRegistered()) {
      biometricsAvailable().then((ok) => { if (!dead) setBio(ok); }).catch(() => {});
    }
    return () => { dead = true; };
  }, []);

  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    const ok = await verifyLock(user, pw);
    setBusy(false);
    if (ok) onUnlock(); else setErr(t.lockWrong);
  };

  const unlockBio = async () => {
    setBusy(true); setErr('');
    try {
      if (await unlockWithBiometric()) { onUnlock(); return; }
      setErr(t.lockBioFail);
    } catch {
      setErr(t.lockBioFail);
    }
    setBusy(false);
  };

  const recover = async (signInFn) => {
    setBusy(true); setErr('');
    try {
      await recoverLock(signInFn, cloud.signOut);
      toast(t.lockRecoverDone);
      onUnlock();
    } catch (e) {
      setErr(e?.code === 'lock/owner-mismatch' ? t.lockRecoverOwnerMismatch : (t.authErr[e?.code] || t.authErr.default));
    }
    setBusy(false);
  };
  const recoverEmail = (e) => {
    e.preventDefault();
    const er = {};
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) er.email = t.errEmail;
    if (acctPw.length < 6) er.pw = t.errPassword;
    setErrs(er);
    if (!Object.keys(er).length) recover(() => cloud.signIn(email.trim(), acctPw));
  };
  const toRecover = () => { setMode('recover'); setErr(''); setErrs({}); };
  const toUnlock = () => { setMode('unlock'); setErr(''); setErrs({}); };

  return (
    <div className="auth">
      <div className="auth-card">
        <div className="empty-art" aria-hidden="true"><Logo logo={config.logo} /></div>
        <h1 className="auth-wm"><Wordmark config={config} size="xl" /></h1>
        {mode === 'unlock' ? (
          <>
            <p className="muted"><b>{t.lockTitle}</b></p>
            {bio && (
              <>
                <button type="button" className="btn primary wide0" disabled={busy} onClick={unlockBio}>
                  <Icon name="shield" size={18} /> {t.lockBioUnlock}
                </button>
                <div className="or"><span>{t.or}</span></div>
              </>
            )}
            <form onSubmit={submit} noValidate>
              <Field label={t.username} id="l-user"><input id="l-user" autoComplete="username" dir="ltr" autoCapitalize="none" value={user} onChange={(e) => setUser(e.target.value)} /></Field>
              <Field label={t.password} id="l-pw"><input id="l-pw" type="password" autoComplete="current-password" dir="ltr" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
              {err && <p className="err" role="alert">{err}</p>}
              <button type="submit" className="btn primary" disabled={busy}>{t.signIn}</button>
              {cloud.cloudEnabled && (
                <button type="button" className="link center" onClick={toRecover} disabled={busy}>{t.lockForgot}</button>
              )}
            </form>
          </>
        ) : (
          <>
            <p className="muted"><b>{t.lockRecoverTitle}</b></p>
            <p className="muted">{t.lockRecoverHint}</p>
            <form onSubmit={recoverEmail} noValidate>
              <Field label={t.email} error={errs.email} id="r-email">
                <input id="r-email" type="email" inputMode="email" autoComplete="username" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} />
              </Field>
              <Field label={t.password} error={errs.pw} id="r-pw">
                <input id="r-pw" type="password" autoComplete="current-password" dir="ltr" value={acctPw} onChange={(e) => setAcctPw(e.target.value)} />
              </Field>
              {err && <p className="err" role="alert">{err}</p>}
              <button type="submit" className="btn primary" disabled={busy}>{t.signIn}</button>
            </form>
            <div className="or"><span>{t.or}</span></div>
            <button className="btn ghost wide0" disabled={busy} onClick={() => recover(cloud.signInGoogle)}>{t.google}</button>
            <button type="button" className="link center" onClick={toUnlock} disabled={busy}>{t.back}</button>
          </>
        )}
        <p className="muted privacy center"><Icon name="lock" size={14} /> {t.dataOnDevice}</p>
      </div>
    </div>
  );
}
