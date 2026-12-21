import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import config from '../brand.config.js';
import billing from './billing.config.js';
import { dict } from './i18n.js';
import { AppCtx } from './context.js';
import { load, save, reducer, loadPrefs, savePrefs, demoData } from './lib/store.js';
import { makeFormatters } from './lib/format.js';
import { monthOf, todayISO } from './lib/calc.js';
import { Icon, Logo, Toasts, Confirm, Wordmark, Splash } from './components/ui.jsx';
import { Home, EmployeeDetail, Team } from './components/Views.jsx';
import { AdvanceSheet, EmployeeSheet } from './components/Sheets.jsx';
import Settings from './components/Settings.jsx';
import AuthScreen from './components/Auth.jsx';
import { UpgradeScreen } from './components/Subscription.jsx';
import Report from './components/Report.jsx';
import LockScreen from './components/Lock.jsx';
import { lockEnabled, isUnlocked, relock, syncGateOpen } from './lib/lock.js';
import * as cloud from './lib/cloud.js';
import { emptyMirror, mirrorFromData, diff, applyChanges, dataFromMirror, mergeFirstConnect } from './lib/sync.js';
import { resolvePlan, makeTrialRecord, loadMirror, saveMirror, canAddEmployee } from './lib/subscription.js';

const parseHash = () => {
  const h = (location.hash || '#/').slice(1);
  const m = h.match(/^\/e\/(.+)$/);
  if (m) return { name: 'emp', id: decodeURIComponent(m[1]) };
  if (h === '/report') return { name: 'report' };
  if (h === '/team') return { name: 'team' };
  if (h === '/settings') return { name: 'settings' };
  if (h === '/upgrade') return { name: 'upgrade' };
  if (h === '/auth') return { name: 'auth' };
  return { name: 'home' };
};

export default function App() {
  const [data, dispatch] = useReducer(reducer, undefined, load);
  const [prefs, setPrefs] = useState(loadPrefs);
  const [route, setRoute] = useState(parseHash);
  const [month, setMonth] = useState(monthOf(todayISO()));
  const [toasts, setToasts] = useState([]);
  const [sheet, setSheet] = useState(null); // {kind:'adv'|'emp', id}
  const [dialog, setDialog] = useState(null);
  const [installPrompt, setInstallPrompt] = useState(null);
  const [storageOk, setStorageOk] = useState(true);
  const first = useRef(true);
  const [cloudState, setCloudState] = useState({ phase: cloud.cloudEnabled ? 'loading' : 'off', user: null, sync: 'synced' });
  const mirror = useRef(emptyMirror());
  const ready = useRef(false);
  const dataRef = useRef(data);
  dataRef.current = data;
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  const mainRef = useRef(null);
  const [unlocked, setUnlocked] = useState(isUnlocked());
  const locked = lockEnabled() && !unlocked;

  // ---- subscription -------------------------------------------------
  // The app is fully usable signed-out on the free tier. Signing in
  // auto-starts a 14-day trial (full features + sync); paid plans keep
  // sync on; expiry falls back to free without touching local data.
  const [sub, setSub] = useState({ uid: null, record: null, loaded: false });
  const [subMirror] = useState(loadMirror);
  const [nowTick, setNowTick] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  const uid = cloudState.user?.uid;
  const userEmail = cloudState.user?.email;
  const subRecord = uid
    ? (sub.uid === uid && sub.loaded ? sub.record : subMirror?.uid === uid ? subMirror.record : null)
    : null;
  const plan = resolvePlan(subRecord, nowTick);
  const planRef = useRef(plan);
  planRef.current = plan;
  // Cloud sync runs only on trial/paid plans, and never while the
  // device lock screen is up (no data flow until the owner unlocks).
  const syncUid = syncGateOpen({ locked, canSync: plan.canSync, uid }) ? uid : null;

  useEffect(() => {
    if (!cloud.cloudEnabled || !uid) {
      setSub({ uid: null, record: null, loaded: false });
      return;
    }
    // Locked: no subscription load, no trial auto-start, no sync.
    // Signing in on the recovery screen must not merge local data
    // into that account before ownership is proven and lock removed.
    if (locked) return;
    let dead = false;
    let un;
    let trialTried = false;
    const startTrial = async () => {
      if (trialTried || dead) return;
      trialTried = true;
      try { await cloud.createTrial(uid, makeTrialRecord(userEmail)); } catch { /* exists already, or rules pending */ }
    };
    // Server-confirmed absence is the safe moment to auto-start the
    // trial; a cache-only null must never overwrite a paid record.
    cloud.getSubscription(uid, { server: true })
      .then(async (record) => {
        if (dead) return;
        if (!record) {
          await startTrial();
          record = await cloud.getSubscription(uid).catch(() => null);
        }
        if (dead) return;
        setSub({ uid, record, loaded: true });
        if (record) saveMirror(uid, record);
      })
      .catch(() => { /* offline: the watcher below delivers when back */ });
    cloud.watchSubscription(uid, (record, meta) => {
      if (dead) return;
      if (!record && !meta.fromCache && !meta.pending) startTrial();
      setSub({ uid, record, loaded: true });
      if (record) saveMirror(uid, record);
    }, () => {}).then((u) => { if (dead) u(); else un = u; }).catch(() => {});
    return () => { dead = true; un?.(); };
    // userEmail is stable per uid; uid is the real dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, locked]);

  // ---- cloud sync -------------------------------------------------
  useEffect(() => {
    if (!cloud.cloudEnabled) return;
    let off;
    let cancelled = false;
    cloud.onAuth((user) => {
      setCloudState((s) => ({ ...s, phase: user ? 'in' : 'out', user }));
      if (!user) { ready.current = false; mirror.current = emptyMirror(); }
    }).then((u) => { if (cancelled) u(); else off = u; }).catch(() => setCloudState((s) => ({ ...s, phase: 'out', sync: 'error' })));
    return () => { cancelled = true; off?.(); };
  }, []);

  useEffect(() => {
    if (!syncUid) return;
    let un;
    let dead = false;
    ready.current = false;
    mirror.current = emptyMirror();
    const sync = (meta) => setCloudState((s) => ({ ...s, sync: meta.pending ? (navigator.onLine ? 'syncing' : 'offline') : meta.fromCache && !navigator.onLine ? 'offline' : 'synced' }));
    cloud.listen(
      syncUid,
      (changes, meta) => {
        mirror.current = applyChanges(mirror.current, changes);
        sync(meta);
        if (ready.current && changes.length) dispatch({ type: 'replace', data: dataFromMirror(mirror.current) });
      },
      () => {
        ready.current = true;
        const cloudData = dataFromMirror(mirror.current);
        const p = prefsRef.current;
        const next = p.syncedUid === syncUid ? cloudData : mergeFirstConnect(cloudData, dataRef.current);
        if (p.syncedUid !== syncUid) { const np = { ...p, syncedUid: syncUid }; setPrefs(np); savePrefs(np); }
        dispatch({ type: 'replace', data: next });
      },
      () => setCloudState((s) => ({ ...s, sync: 'error' })),
    ).then((u) => { if (dead) u(); else un = u; }).catch(() => setCloudState((s) => ({ ...s, sync: 'error' })));
    return () => { dead = true; ready.current = false; un?.(); };
  }, [syncUid]);

  // push local changes to the cloud
  useEffect(() => {
    if (!syncUid || !ready.current) return;
    const { sets, deletes } = diff(mirror.current, data);
    if (!sets.length && !deletes.length) return;
    for (const s of sets) mirror.current[s.col][s.id] = s.obj;
    for (const d of deletes) delete mirror.current[d.col][d.id];
    setCloudState((s) => ({ ...s, sync: 'syncing' }));
    cloud.write(syncUid, sets, deletes).then(() => setCloudState((s) => ({ ...s, sync: navigator.onLine ? 'synced' : 'offline' }))).catch(() => setCloudState((s) => ({ ...s, sync: 'error' })));
  }, [data, syncUid]);

  const [sysDark, setSysDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const on = (e) => setSysDark(e.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  const isDark = prefs.theme === 'dark' || (prefs.theme === 'auto' && sysDark);
  const lang = prefs.lang in dict ? prefs.lang : 'ar';
  const t = dict[lang];
  const fmt = useMemo(() => makeFormatters(lang), [lang]);

  // persist
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    setStorageOk(save(data));
  }, [data]);

  // html lang/dir/theme + browser theme color
  useEffect(() => {
    const el = document.documentElement;
    el.lang = lang; el.dir = t.dir;
    const dark = isDark;
    el.dataset.theme = prefs.theme;
    document.title = `${config.appName[lang]} · ${config.businessName[lang]}`;
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#0b1a12' : config.colors.primaryDark);
  }, [lang, prefs.theme, t.dir, isDark]);

  useEffect(() => {
    const on = () => { setRoute(parseHash()); mainRef.current?.focus?.({ preventScroll: true }); window.scrollTo(0, 0); };
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);

  useEffect(() => {
    const on = (e) => { e.preventDefault(); setInstallPrompt(e); };
    addEventListener('beforeinstallprompt', on);
    return () => removeEventListener('beforeinstallprompt', on);
  }, []);

  const go = useCallback((p) => { location.hash = p; }, []);
  const setLang = (l) => { const p = { ...prefs, lang: l }; setPrefs(p); savePrefs(p); };
  const setLocalOnly = (v) => { const p = { ...prefs, localOnly: v }; setPrefs(p); savePrefs(p); };
  const setTheme = (th) => { const p = { ...prefs, theme: th }; setPrefs(p); savePrefs(p); };
  const setShopName = (v) => { const p = { ...prefs, shopName: v }; setPrefs(p); savePrefs(p); };
  const applyPrefs = (patch) => { const p = { ...prefs, ...patch }; setPrefs(p); savePrefs(p); };

  // Already signed in? The auth screen has nothing to do.
  useEffect(() => {
    if (route.name === 'auth' && cloudState.user) go('/settings');
  }, [route.name, cloudState.user, go]);

  const toast = useCallback((text, opts = {}) => {
    const id = Math.random().toString(36).slice(2);
    setToasts((x) => [...x.slice(-2), { id, text, ...opts }]);
    setTimeout(() => setToasts((x) => x.filter((y) => y.id !== id)), opts.action ? 6000 : 3000);
  }, []);
  const onToastAction = (x) => { x.action.run(); setToasts((l) => l.filter((y) => y.id !== x.id)); };

  const confirm = useCallback((text, o = {}) => new Promise((res) => setDialog({ text, ...o, res })), []);
  const closeDialog = (v) => { dialog.res(v); setDialog(null); };

  // Every employee-adding action carries the plan cap into the reducer.
  const dispatchCapped = useCallback((action) => {
    if (action.type === 'employee/save' || action.type === 'employee/restore') {
      dispatch({ ...action, employeeCap: planRef.current.employeeCap });
    } else {
      dispatch(action);
    }
  }, []);

  const [, bump] = useState(0);
  const syncStatus = uid && !plan.canSync ? 'paused' : cloudState.sync;
  const ctx = {
    lockEnabled, refreshLock: () => { bump((n) => n + 1); setUnlocked(isUnlocked()); }, lockNow: () => { relock(); setUnlocked(false); },
    cloudState: { ...cloudState, sync: syncStatus }, setLocalOnly, t, lang, fmt, data, dispatch: dispatchCapped, month, setMonth, go, toast, confirm, prefs, setLang, setTheme, setShopName, applyPrefs, config,
    plan, subscription: subRecord,
    installPrompt,
    doInstall: async () => { installPrompt.prompt(); await installPrompt.userChoice; setInstallPrompt(null); },
    openAdvance: (id) => setSheet({ kind: 'adv', id }),
    openEmployee: (id) => {
      if (!id && !canAddEmployee(plan, data.employees)) {
        toast(t.capReached(billing.freeEmployeeCap));
        go('/upgrade');
        return;
      }
      setSheet({ kind: 'emp', id });
    },
    loadDemo: () => dispatch({ type: 'replace', data: demoData(month) }),
  };

  const tab = route.name === 'emp' ? 'home' : route.name === 'upgrade' || route.name === 'auth' ? 'settings' : route.name;
  const canAdd = !locked && data.employees.length > 0 && (route.name === 'home');
  const logo = <Logo logo={config.logo} />;

  return (
    <AppCtx.Provider value={ctx}>
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); mainRef.current?.focus(); }}>{t.skip}</a>
      <Splash config={config} lang={lang} />
      <header className="appbar">
        <h1 style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap" }}>{config.appName[lang]} - {config.tagline[lang]}</h1>
        <div className="brand">
          <span className="brand-logo" aria-hidden="true">{logo}</span>
          <span className="brand-text"><Wordmark config={config} /><small>{prefs.shopName || config.businessName[lang]} · {config.tagline[lang]}</small></span>
        </div>
        <div className="appbar-actions">
          {cloudState.user && <span className={`sync-dot ${syncStatus}`} title={t.syncStatus[syncStatus]} role="img" aria-label={t.syncStatus[syncStatus]} />}
          <button className="icon-btn on-dark" onClick={() => setTheme(isDark ? 'light' : 'dark')} aria-label={t.toggleTheme} aria-pressed={isDark}>
            <Icon name={isDark ? 'sun' : 'moon'} size={20} />
          </button>
        </div>
      </header>

      {!storageOk && <div className="banner" role="alert"><Icon name="alert" size={18} /> {t.storageFail}</div>}

      <main id="main" tabIndex={-1} ref={mainRef}>
        <div className="page" key={route.name + (route.id || '')}>
        {locked && <LockScreen onUnlock={() => setUnlocked(true)} />}
        {!locked && route.name === 'home' && <Home />}
        {!locked && route.name === 'emp' && <EmployeeDetail id={route.id} />}
        {!locked && route.name === 'report' && <Report />}
        {!locked && route.name === 'team' && <Team />}
        {!locked && route.name === 'settings' && <Settings />}
        {!locked && route.name === 'upgrade' && <UpgradeScreen />}
        {!locked && route.name === 'auth' && (cloudState.phase === 'loading' ? <div className="splash" role="status" aria-busy="true"><i /></div> : <AuthScreen />)}
        </div>
      </main>

      {canAdd && (
        <button className="fab" onClick={() => setSheet({ kind: 'adv' })}>
          <Icon name="plus" size={22} /> <span>{t.addAdvance}</span>
        </button>
      )}

      <nav className="tabbar" aria-label="Main">
        {[['home', t.home, '/'], ['report', t.report, '/report'], ['team', t.team, '/team'], ['settings', t.settings, '/settings']].map(([k, label, path]) => (
          <a key={k} href={`#${path}`} aria-current={tab === k ? 'page' : undefined} className={tab === k ? 'on' : ''}>
            <Icon name={k} /> <span>{label}</span>
          </a>
        ))}
      </nav>

      {sheet?.kind === 'adv' && <AdvanceSheet empId={sheet.id} onClose={() => setSheet(null)} />}
      {sheet?.kind === 'emp' && <EmployeeSheet empId={sheet.id} onClose={() => setSheet(null)} onDeleted={() => route.name === 'emp' && go('/')} />}
      {dialog && <Confirm text={dialog.text} danger={dialog.danger} confirmLabel={dialog.label || 'OK'} cancelLabel={t.cancel} onYes={() => closeDialog(true)} onNo={() => closeDialog(false)} />}
      <Toasts toasts={toasts} onAction={onToastAction} />
    </AppCtx.Provider>
  );
}
