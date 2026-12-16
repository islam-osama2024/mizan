import { Component, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/cairo/wght.css';
import '@fontsource/aref-ruqaa/arabic-700.css';
import '@fontsource/aref-ruqaa/latin-700.css';
import '@fontsource/aref-ruqaa/arabic-400.css';
import 'virtual:brand.css';
import './styles.css';
import App from './App.jsx';

class ErrorBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main style={{ padding: 24, fontFamily: 'system-ui', textAlign: 'center' }}>
        <p>حصل خطأ في العرض. بياناتك محفوظة، حدّث الصفحة.</p>
        <button onClick={() => location.reload()}>تحديث الصفحة</button>
      </main>
    );
  }
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary><App /></ErrorBoundary>
  </StrictMode>,
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  // If an older version was controlling this page, reload once when the new one takes over,
  // so nobody keeps seeing a stale build.
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloaded) return;
    reloaded = true;
    location.reload();
  });
  addEventListener('load', () => navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').then((r) => r.update()).catch(() => {}));
}
