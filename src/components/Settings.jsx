import { useRef } from 'react';
import { cloudEnabled, signOut } from '../lib/cloud.js';
import { Icon, Logo } from './ui.jsx';
import { useApp } from '../context.js';
import { sanitize, emptyData } from '../lib/store.js';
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
  const { t, lang, setLang, cloudState, setLocalOnly, prefs, setTheme, data, dispatch, toast, confirm, month, installPrompt, doInstall, config } = useApp();
  const file = useRef(null);

  const exportJson = () => download(`${config.storageKey}-backup-${todayISO()}.json`, JSON.stringify(data, null, 2), 'application/json');
  const exportCsv = () => download(`report-${month}.csv`, monthCsv(monthSummary(data.employees, data.advances, data.payouts, month), lang), 'text/csv;charset=utf-8');

  const onFile = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    let parsed;
    try {
      if (f.size > 5_000_000) throw new Error('big');
      parsed = sanitize(JSON.parse(await f.text()));
    } catch {
      toast(t.importFail, { kind: 'error' });
      return;
    }
    if (await confirm(t.importConfirm + (cloudState.user ? ' ' + t.importCloudNote : ''), { danger: true, label: t.importJson })) {
      dispatch({ type: 'replace', data: parsed });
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
        {cloudEnabled && !cloudState.user && <button className="btn primary" onClick={() => setLocalOnly(false)}>{t.useCloud}</button>}
      </section>

      <section className="panel">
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
          <button className="btn ghost" onClick={exportCsv}><Icon name="download" size={18} /> {t.exportCsv}</button>
          <input ref={file} type="file" accept="application/json,.json" hidden onChange={onFile} aria-label={t.importJson} />
        </div>
      </section>

      <section className="panel">
        <h2>{t.danger}</h2>
        <button className="btn danger-ghost" onClick={wipe}><Icon name="trash" size={18} /> {t.wipe}</button>
      </section>

      <footer className="about">
        <div className="about-logo" aria-hidden="true"><Logo logo={config.logo} /></div>
        <b className="brand-name big">{config.appName[lang]}</b>
        <span>{config.tagline[lang]}</span>
        <span>{config.businessName[lang]}</span>
        <p><Icon name="shield" size={16} /> {t.aboutText}</p>
        {config.credit.show && <p className="credit">{config.credit.text}</p>}
      </footer>
    </>
  );
}
