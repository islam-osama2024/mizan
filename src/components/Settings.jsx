import { useEffect, useRef, useState } from 'react';
import billing from '../billing.config.js';
import { setupLock, verifyLock, removeLock, lockInfo, bindLockOwner, biometricsAvailable, registerBiometric, removeBiometric } from '../lib/lock.js';
import { cloudEnabled, signOut } from '../lib/cloud.js';
import { canAddEmployee } from '../lib/subscription.js';
import { Field, Icon, Logo, Wordmark } from './ui.jsx';
import { PlanPanel, AdminPanel } from './Subscription.jsx';
import { useApp } from '../context.js';
import { emptyData } from '../lib/store.js';
import { makeBackup, parseBackup, fullCsv } from '../lib/backup.js';
import { monthSummary, todayISO } from '../lib/calc.js';
import { monthCsv } from '../lib/csv.js';

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function Settings() {
  const { t, lang, setLang, cloudState, prefs, setTheme, setShopName, applyPrefs, data, dispatch, toast, confirm, month, installPrompt, doInstall, config, plan, go } = useApp();
  const file = useRef(null);

  const exportJson = () => download(`${config.storageKey}-backup-${todayISO()}.json`, JSON.stringify(makeBackup(data, prefs), null, 2), 'application/json');
  const exportFullCsv = () => download(`mizan-all-data-${todayISO()}.csv`, fullCsv(data), 'text/csv;charset=utf-8');
  const exportCsv = () => download(`report-${month}.csv`, monthCsv(monthSummary(data.employees, data.advances, data.payouts, month, todayISO(), data.extras), lang), 'text/csv;charset=utf-8');

  const onFile = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    let parsed;
    try {
      if (f.size > 5_000_000) throw new Error('big');
      parsed = parseBackup(await f.text());
    } catch {
      toast(t.importFail, { kind: 'error' });
      return;
    }
    if (await confirm(t.importConfirm + (cloudState.user ? ' ' + t.importCloudNote : ''), { danger: true, label: t.importJson })) {
      dispatch({ type: 'replace', data: parsed.data });
      if (parsed.prefs) applyPrefs(parsed.prefs);
      toast(t.importOk);
    }
  };

  const wipe = async () => {
    if (await confirm(t.wipeConfirm + (cloudState.user ? ' ' + t.wipeCloudNote : ''), { danger: true, label: t.wipe })) {
      dispatch({ type: 'replace', data: emptyData() });
    }
  };

  return (
    <>
      <div className="section-head big-head"><h1>{t.settings}</h1></div>

      {installPrompt && (
        <button className="install" onClick={doInstall}>
          <Icon name="download" /> <span><b>{t.install}</b><small>{t.installHint}</small></span>
        </button>
      )}

      <LockPanel />
      <section className="panel">
        <h2><Icon name="cloud" size={18} /> {t.syncTitle}</h2>
        {!cloudEnabled && <p className="muted">{t.syncOff}</p>}
        {cloudEnabled && cloudState.user && (
          <>
            <p className="muted">{t.syncOn(cloudState.user.email || '')}</p>
            <p className={`sync-pill ${cloudState.sync}`}><i /> {t.syncStatus[cloudState.sync]}</p>
            <button className="btn ghost" onClick={signOut}>{t.signOut}</button>
          </>
        )}
        {cloudEnabled && !cloudState.user && <button className="btn primary" onClick={() => go('/auth')}>{t.useCloud}</button>}
      </section>

      <PlanPanel />
      <AdminPanel />

      <section className="panel">
        <Field label={t.shopName} id="s-shop"><input id="s-shop" maxLength={80} value={prefs.shopName || ''} placeholder={config.businessName[lang]} onChange={(e) => setShopName(e.target.value)} /></Field>
        <h2>{t.language}</h2>
        <div className="seg" role="group" aria-label={t.language}>
          <button aria-pressed={lang === 'ar'} onClick={() => setLang('ar')}>العربية</button>
          <button aria-pressed={lang === 'en'} onClick={() => setLang('en')}>English</button>
        </div>
        <h2>{t.theme}</h2>
        <div className="seg" role="group" aria-label={t.theme}>
          {[['auto', t.themeAuto], ['light', t.themeLight], ['dark', t.themeDark]].map(([k, l]) => (
            <button key={k} aria-pressed={prefs.theme === k} onClick={() => setTheme(k)}>{l}</button>
          ))}
        </div>
      </section>

      <section className="panel">
        <h2>{t.backup}</h2>
        <p className="muted">{t.backupHint}</p>
        <p className="muted privacy"><Icon name="lock" size={14} /> {t.backupSensitive}</p>
        <div className="stack">
          <button className="btn ghost" onClick={exportJson}><Icon name="download" size={18} /> {t.exportJson}</button>
          <button className="btn ghost" onClick={() => file.current?.click()}><Icon name="upload" size={18} /> {t.importJson}</button>
          <button className="btn ghost" onClick={exportFullCsv}><Icon name="download" size={18} /> {t.exportFullCsv}</button>
          <button className="btn ghost" onClick={exportCsv}><Icon name="download" size={18} /> {t.exportCsv}</button>
          <input ref={file} type="file" accept="application/json,.json" hidden onChange={onFile} aria-label={t.importJson} />
        </div>
      </section>

      <section className="panel">
        <h2>{t.trash}</h2>
        {data.employees.filter((e) => e.deletedAt).length === 0 ? <p className="muted">{t.trashEmpty}</p> : data.employees.filter((e) => e.deletedAt).map((e) => (
          <div key={e.id} className="row-actions"><span>{e.name}</span><button className="btn ghost" onClick={() => {
            if (e.wasActive !== false && !canAddEmployee(plan, data.employees)) { toast(t.capReached(billing.freeEmployeeCap)); go('/upgrade'); return; }
            dispatch({ type: 'employee/restore', id: e.id });
          }}>{t.restore}</button></div>
        ))}
        <h2>{t.auditLog}</h2>
        {(data.audit || []).slice(-20).reverse().map((a) => <p key={a.id} className="muted small">{new Date(a.at).toLocaleString()} · {a.action} {a.detail}</p>)}
      </section>

      <section className="panel">
        <h2>{t.danger}</h2>
        <button className="btn danger-ghost" onClick={wipe}><Icon name="trash" size={18} /> {t.wipe}</button>
      </section>

      <footer className="about">
        <div className="about-logo" aria-hidden="true"><Logo logo={config.logo} /></div>
        <Wordmark config={config} size="lg" />
        <span>{config.tagline[lang]}</span>
        <span>{prefs.shopName || config.businessName[lang]}</span>
        <p><Icon name="shield" size={16} /> {t.aboutText}</p>
        <small className="build" dir="ltr">build {typeof __BUILD__ === 'string' ? __BUILD__ : 'dev'}</small>
        {config.credit.show && <p className="credit">{config.credit.text}</p>}
      </footer>
    </>
  );
}

function LockPanel() {
  const { t, toast, lockEnabled, refreshLock, lockNow, cloudState } = useApp();
  const [user, setUser] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [bioAvail, setBioAvail] = useState(false);
  const [busy, setBusy] = useState(false);
  const [, bump] = useState(0);
  const on = lockEnabled();
  const info = on ? lockInfo() : null;
  const acct = cloudState.user;

  useEffect(() => {
    let dead = false;
    biometricsAvailable().then((ok) => { if (!dead) setBioAvail(ok); }).catch(() => {});
    return () => { dead = true; };
  }, []);

  const refresh = () => { bump((n) => n + 1); refreshLock(); };
  const enable = async (e) => {
    e.preventDefault();
    if (!user.trim()) return setErr(t.errUser);
    if (pw.length < 6) return setErr(t.errPassword);
    await setupLock(user, pw, acct); setUser(''); setPw(''); setErr(''); refresh(); toast(t.lockSaved);
  };
  const disable = async () => {
    const p = window.prompt(t.password);
    if (p === null) return;
    const u = window.prompt(t.username);
    if (u !== null && (await verifyLock(u, p))) { removeLock(); refresh(); } else toast(t.lockWrong);
  };
  const bind = () => { if (bindLockOwner(acct)) { refresh(); toast(t.lockBoundDone); } };
  const bioOn = async () => {
    setBusy(true);
    try { await registerBiometric(); refresh(); toast(t.lockBioSaved); }
    catch { toast(t.lockBioFail, { kind: 'error' }); }
    setBusy(false);
  };
  const bioOff = () => { removeBiometric(); refresh(); toast(t.lockBioRemoved); };
  return (
    <section className="panel">
      <h2>{t.lockSection}</h2>
      <p className="muted">{t.lockHelp}</p>
      {on ? (
        <div className="stack">
          <p><Icon name="lock" size={16} /> {t.lockOn}</p>
          {info?.ownerEmail
            ? <p className="muted">{t.lockBoundTo(info.ownerEmail)}</p>
            : acct && <button className="btn ghost" onClick={bind}>{t.lockBind}</button>}
          {(bioAvail || info?.biometric) && (
            info?.biometric ? (
              <>
                <p><Icon name="shield" size={16} /> {t.lockBioOn}</p>
                <button className="btn ghost" disabled={busy} onClick={bioOff}>{t.lockBioOff}</button>
              </>
            ) : (
              <>
                <p className="muted">{t.lockBioHint}</p>
                <button className="btn ghost" disabled={busy} onClick={bioOn}>{t.lockBioEnable}</button>
              </>
            )
          )}
          <button className="btn ghost" onClick={lockNow}>{t.lockNow}</button>
          <button className="btn ghost" onClick={disable}>{t.lockOff}</button>
        </div>
      ) : (
        <form onSubmit={enable} noValidate>
          <Field label={t.username} id="s-user"><input id="s-user" dir="ltr" autoCapitalize="none" autoComplete="off" value={user} onChange={(e) => setUser(e.target.value)} /></Field>
          <Field label={t.password} id="s-pw"><input id="s-pw" type="password" dir="ltr" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
          {err && <p className="err" role="alert">{err}</p>}
          <button type="submit" className="btn primary">{t.lockSet}</button>
        </form>
      )}
      <p className="muted">{t.lockNote}</p>
    </section>
  );
}
