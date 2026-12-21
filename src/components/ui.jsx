import { useEffect, useRef, useState } from 'react';

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Animated number. Skips animation for reduced-motion users. */
export function CountUp({ value, format, ms = 650 }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    if (reduced() || from.current === value) { from.current = value; setShown(value); return; }
    const start = performance.now();
    const a = from.current;
    let raf;
    const tick = (now) => {
      const p = Math.min(1, (now - start) / ms);
      const e = 1 - Math.pow(1 - p, 3);
      setShown(a + (value - a) * e);
      if (p < 1) raf = requestAnimationFrame(tick);
      else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); from.current = value; };
  }, [value, ms]);
  return <span className="count">{format(Math.round(shown * 100) / 100)}</span>;
}

const paths = {
  home: 'M3 11.5 12 4l9 7.5M5.5 10v9.5h13V10M10 19.5v-5h4v5',
  team: 'M16 19v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 17.5V19M10 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM20 19v-1.5a3.5 3.5 0 0 0-2.5-3.3M15.5 5.2a3 3 0 0 1 0 5.6',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3.9a7 7 0 0 0-2-1.2L14.2 3h-4l-.4 2.6a7 7 0 0 0-2 1.2l-2.3-.9-2 3.4 2 1.5A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.5 2 3.4 2.3-.9a7 7 0 0 0 2 1.2l.4 2.6h4l.4-2.6a7 7 0 0 0 2-1.2l2.3.9 2-3.4-2-1.5c.1-.4.1-.8.1-1.2Z',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  share: 'M12 15V4m0 0L8 8m4-4 4 4M5 13v6a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-6',
  plus: 'M12 5v14M5 12h14',
  chevron: 'm9 6 6 6-6 6',
  check: 'm5 12.5 4.5 4.5L19 7.5',
  trash: 'M5 7h14M10 11v6M14 11v6M6.5 7l1 12h9l1-12M9.5 7V4.5h5V7',
  edit: 'M4 20h4L19 9l-4-4L4 16v4ZM13.5 6.5l4 4',
  download: 'M12 4v11m0 0-4-4m4 4 4-4M5 20h14',
  upload: 'M12 16V5m0 0-4 4m4-4 4 4M5 20h14',
  coins: 'M12 7c4.4 0 8-1.1 8-2.5S16.4 2 12 2 4 3.1 4 4.5 7.6 7 12 7ZM4 4.5v5C4 10.9 7.6 12 12 12s8-1.1 8-2.5v-5M4 9.5v5C4 15.9 7.6 17 12 17s8-1.1 8-2.5v-5M4 14.5v5C4 20.9 7.6 22 12 22s8-1.1 8-2.5v-5',
  wallet: 'M4 7.5A2.5 2.5 0 0 1 6.5 5H19v3M4 7.5V17a2 2 0 0 0 2 2h13a1 1 0 0 0 1-1V9a1 1 0 0 0-1-1H6.5A2.5 2.5 0 0 1 4 7.5ZM16 13.5h.01',
  undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  alert: 'M12 8v5m0 3.5h.01M10.3 3.9 2.5 17.5A2 2 0 0 0 4.2 20.5h15.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z',
  phone: 'M5 4h3.5l1.5 4-2 1.5a11 11 0 0 0 6.5 6.5L16 14l4 1.5V19a2 2 0 0 1-2 2A15 15 0 0 1 3 6a2 2 0 0 1 2-2Z',
  lock: 'M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6z',
  sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM12 2.5v2M12 19.5v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M2.5 12h2M19.5 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
  moon: 'M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5Z',
  eye: 'M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12ZM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z',
  cloud: 'M7 18a4.5 4.5 0 0 1-.6-8.960A6 6 0 0 1 18 9.5 4 4 0 0 1 17.5 18H7Z',
  shield: 'M12 3 4.5 6v5.5c0 4.6 3.1 8.2 7.5 9.5 4.4-1.3 7.5-4.9 7.5-9.5V6L12 3Z',
  star: 'm12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.7l5.9-.9Z',
  copy: 'M9 9h11v11H9zM5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1',
};

export const Icon = ({ name, size = 22, className = '' }) => (
  <svg className={`icon ${className}`} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d={paths[name]} />
  </svg>
);

export const isImageLogo = (l) => /\.(png|svg|jpe?g|webp)$/i.test(l);
/** Emoji or image logo, whichever brand.config.js provides. */
export const Logo = ({ logo }) => (isImageLogo(logo) ? <img src={import.meta.env.BASE_URL + logo.replace(/^\//, '')} alt="" /> : logo);

/** Flip chevrons in RTL so "forward" always points the right way. */
export const Chevron = () => <Icon name="chevron" size={18} className="chev" />;

export function Sheet({ title, onClose, children, label }) {
  const ref = useRef(null);
  useEffect(() => {
    const prev = document.activeElement;
    const el = ref.current;
    const focusable = () => el.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
    const first = el.querySelector('[data-autofocus]') || focusable()[0];
    first?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'Tab') {
        const f = [...focusable()].filter((x) => !x.disabled);
        if (!f.length) return;
        const a = f[0];
        const z = f[f.length - 1];
        if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
        else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    document.body.classList.add('no-scroll');
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.classList.remove('no-scroll');
      prev?.focus?.();
    };
  }, [onClose]);
  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={label || title} ref={ref}>
        <div className="sheet-grab" aria-hidden="true" />
        <div className="sheet-head">
          <h2>{title}</h2>
        </div>
        {children}
      </div>
    </div>
  );
}

export const Field = ({ label, hint, error, children, id }) => (
  <div className={`field ${error ? 'has-error' : ''}`}>
    <label htmlFor={id}>
      {label} {hint && <span className="muted">({hint})</span>}
    </label>
    {children}
    {error && <p className="err" role="alert">{error}</p>}
  </div>
);

export function Toasts({ toasts, onAction }) {
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((x) => (
        <div className={`toast ${x.kind || ''}`} key={x.id}>
          <span>{x.text}</span>
          {x.action && (
            <button className="toast-btn" onClick={() => onAction(x)}>
              {x.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

export function Confirm({ text, confirmLabel, cancelLabel, danger, onYes, onNo }) {
  return (
    <Sheet title={text} onClose={onNo} label={text}>
      <div className="row-actions">
        <button className="btn ghost" onClick={onNo}>{cancelLabel}</button>
        <button className={`btn ${danger ? 'danger' : 'primary'}`} onClick={onYes} data-autofocus>{confirmLabel}</button>
      </div>
    </Sheet>
  );
}

/** Bilingual wordmark: Arabic in Ruqaa, Latin beside it, with a small balance mark. */
export function Wordmark({ config, size = 'md' }) {
  return (
    <span className={`wordmark ${size}`} dir="ltr" aria-label={`${config.appName.ar} ${config.appName.en}`}>
      <svg className="wm-mark wm-coin" viewBox="0 0 40 40" aria-hidden="true">
        <circle cx="20" cy="20" r="19" fill="currentColor" />
        <circle cx="20" cy="20" r="15.2" fill="none" stroke="var(--wm-ink, #0e4a2e)" strokeWidth="1.6" opacity=".55" />
        <text x="20" y="27.6" textAnchor="middle" fontSize="21" fontWeight="800" fill="var(--wm-ink, #0e4a2e)" fontFamily="'Cairo Variable', sans-serif">{'\u00A3'}</text>
      </svg>
      <span className="wm-en" aria-hidden="true">{config.appName.en}</span>
      <i className="wm-sep" aria-hidden="true" />
      <span className="wm-ar" lang="ar" dir="rtl" aria-hidden="true">{config.appName.ar}</span>
    </span>
  );
}

/** Short intro on first open of a session: coin spins in, Ruqaa name writes in. */
export function Splash({ config, lang }) {
  const [show, setShow] = useState(() => {
    if (reduced()) return false;
    try { if (sessionStorage.getItem('mizan-splash')) return false; sessionStorage.setItem('mizan-splash', '1'); } catch { /* ignore */ }
    return true;
  });
  useEffect(() => { if (!show) return; const h = setTimeout(() => setShow(false), 2900); return () => clearTimeout(h); }, [show]);
  if (!show) return null;
  return (
    <div className="intro" aria-hidden="true" onClick={() => setShow(false)}>
      <div className="intro-in">
        <Wordmark config={config} size="xxl" />
        <p className="intro-tag">{config.tagline[lang]}</p>
      </div>
    </div>
  );
}
