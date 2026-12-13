import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import config from './brand.config.js';

// Everything brand-related (manifest, icon, page title, colors) is generated
// from brand.config.js so a rebrand never means hunting through files.
const lang = config.defaultLang;
const iconSvg = () => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${config.colors.primary}"/><stop offset="1" stop-color="${config.colors.primaryDark}"/></linearGradient></defs><rect width="512" height="512" rx="112" fill="url(#g)"/><circle cx="256" cy="256" r="178" fill="none" stroke="${config.colors.accent}" stroke-width="10" opacity=".9"/><text x="256" y="256" font-size="210" text-anchor="middle" dominant-baseline="central">${/\.(png|svg|jpe?g|webp)$/i.test(config.logo) ? '' : config.logo}</text></svg>`;

function brandPlugin() {
  let base = './';
  return {
    name: 'brand',
    configResolved(c) { base = c.base; },
    transformIndexHtml(html) {
      return html
        .replaceAll('%BASE%', base)
        .replace('%APP_TITLE%', `${config.appName[lang]} · ${config.businessName[lang]}`)
        .replace('%APP_DESCRIPTION%', 'برنامج ميزان لرواتب وسلف وحضور الموظفين: حساب المرتبات والسلف والغياب آليًا، تقارير شهرية وكشف راتب لكل موظف، عربي وإنجليزي، يشتغل على الموبايل والكمبيوتر.');
    },
    generateBundle(_, bundle) {
      const manifest = {
        name: `${config.appName[lang]} · ${config.businessName[lang]}`,
        short_name: config.shortName[lang],
        description: config.tagline.en,
        lang,
        dir: lang === 'ar' ? 'rtl' : 'ltr',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: config.colors.background,
        theme_color: config.colors.primaryDark,
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      };
      this.emitFile({ type: 'asset', fileName: 'manifest.webmanifest', source: JSON.stringify(manifest, null, 2) });
      this.emitFile({ type: 'asset', fileName: 'icon.svg', source: iconSvg() });
      // Service worker: precache the built files, cache-first, offline fallback.
      const files = Object.keys(bundle).filter((f) => !f.endsWith('.map'));
      const extra = ['./', 'manifest.webmanifest', 'icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png'];
      const list = [...new Set([...files, ...extra])];
      const hash = createHash('sha1').update(files.map((f) => bundle[f].code || bundle[f].source || '').join('')).digest('hex').slice(0, 10);
      const sw = `const CACHE='payroll-${hash}';
const ASSETS=${JSON.stringify(list)};
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==CACHE&&x.startsWith('payroll-')).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const r=e.request;
  if(r.method!=='GET'||new URL(r.url).origin!==location.origin)return;
  if(r.mode==='navigate'){e.respondWith(fetch(r,{cache:'no-store'}).then(res=>{const copy=res.clone();caches.open(CACHE).then(c=>c.put('./',copy));return res}).catch(()=>caches.match('./')));return}
  e.respondWith(caches.match(r,{ignoreSearch:true}).then(hit=>hit||fetch(r).then(res=>{const copy=res.clone();caches.open(CACHE).then(c=>c.put(r,copy));return res}).catch(()=>r.mode==='navigate'?caches.match('./'):Response.error())));
});
`;
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: sw });
    },
  };
}

const css = `:root{--primary:${config.colors.primary};--primary-dark:${config.colors.primaryDark};--accent:${config.colors.accent};--bg:${config.colors.background};--ink:${config.colors.ink};}`;
const cssPlugin = () => ({
  name: 'brand-css',
  resolveId: (id) => (id === 'virtual:brand.css' ? '\0brand.css' : null),
  load: (id) => (id === '\0brand.css' ? css : null),
});

export default defineConfig({
  base: './',
  plugins: [react(), brandPlugin(), cssPlugin()],
  define: { __BUILD__: JSON.stringify(new Date().toISOString().slice(0, 16).replace('T', ' ')) },
  test: { environment: 'node', include: ['tests/**/*.test.js'] },
});
