// Takes README screenshots with FAKE data only. Usage: node scripts/shots.mjs <baseUrl> <outDir>
import puppeteer from 'puppeteer-core';
const [base = 'http://localhost:4173/', out = 'shots'] = process.argv.slice(2);
const m = '2026-11';
const emp = (id, name, role, salary, extra = {}) => ({ id, name, role, phone: '', address: '', nationalId: '', salary, active: true, createdAt: Number(id.slice(1)), ...extra });
const adv = (i, empId, d, amount, note = '') => ({ id: 'x' + i, empId, date: `${m}-${d}`, amount, note, createdAt: i });
const data = {
  version: 1,
  employees: [
    emp('e1', 'محمود السيد', 'جزار', 3500, { phone: '01000000001', address: 'شارع التحرير، قويسنا', nationalId: '11111111111111', startDate: '2026-11-20' }),
    emp('e2', 'أحمد علي', 'كاشير', 3000, { startDate: '2026-11-01', endDate: '2026-11-25' }),
    emp('e3', 'يوسف حسن', 'توصيل', 0, { payType: 'daily', dailyWage: 150, startDate: '2026-11-10' }),
    emp('e4', 'كريم عادل', 'عامل', 2500),
  ],
  advances: [adv(1, 'e1', '03', 300, 'سلفة أسبوعية'), adv(2, 'e1', '10', 300, 'سلفة أسبوعية'), adv(3, 'e1', '17', 400), adv(4, 'e2', '05', 500, 'ظروف عائلية'), adv(5, 'e2', '12', 250), adv(6, 'e3', '08', 200), adv(7, 'e3', '15', 300, 'سلفة'), adv(8, 'e4', '04', 600, 'إيجار')],
  extras: [{ id: 'e3_2026-11', empId: 'e3', month: '2026-11', absentDays: 2, leaveDays: 1, bonus: 200 }],
  payouts: [{ id: 'p1', empId: 'e4', month: m, salary: 2500, amount: 1900, paidAt: '2026-11-28' }],
};
const key = 'mizan-hero-chicken-v1';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'], headless: true });
async function shot(name, { w, h, hash = '#/', lang = 'ar', theme = 'light', mobile = true, act, full = false }) {
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile });
  await page.evaluateOnNewDocument((k, d, l, th) => {
    sessionStorage.setItem('mizan-splash', '1');
    localStorage.setItem(k, JSON.stringify(d));
    localStorage.setItem(k + ':prefs', JSON.stringify({ lang: l, theme: th }));
  }, key, data, lang, theme);
  page.on('pageerror', (e) => console.log('PAGEERROR', name, e.message));
  page.on('console', (msg) => msg.type() === 'error' && console.log('CONSOLE', name, msg.text()));
  await page.goto(base + hash, { waitUntil: 'networkidle0' });
  // pin "today" look: app uses real date; navigate to the seeded month via the month bar if needed
  await page.evaluate(() => document.fonts.ready);
  if (act) await act(page);
  await new Promise((r) => setTimeout(r, 1600));
  await page.screenshot({ path: `${out}/${name}.png`, fullPage: full });
  await page.close();
}
const toNov = async (page) => {
  // today's real month may differ; click "this month" prev/next until Nov 2026 label shows
  for (let i = 0; i < 40; i++) {
    const t = await page.$eval('.month-title strong', (e) => e.textContent).catch(() => '');
    if (/2026/.test(t) && /نوفمبر|November/.test(t)) return;
    const cur = await page.$eval('.month-title strong', (e) => e.textContent);
    // decide direction by comparing year digits
    const y = Number((cur.match(/\d{4}/) || ['2026'])[0]);
    await page.click(y > 2026 || (y === 2026 && false) ? '.monthbar .icon-btn:first-child' : '.monthbar .icon-btn:last-child');
  }
};
const phone = { w: 390, h: 844 };
const desk = { w: 1366, h: 860, mobile: false };
await shot('mobile-home', { ...phone, act: toNov });
await shot('mobile-home-full', { ...phone, act: toNov, full: true });
await shot('mobile-employee', { ...phone, hash: '#/e/e1', act: toNov, full: true });
await shot('mobile-advance-sheet', { ...phone, act: async (p) => { await toNov(p); await p.click('.fab'); await p.type('#f-amount', '250'); } });
await shot('mobile-home-dark', { ...phone, theme: 'dark', act: toNov });
await shot('mobile-advance-sheet-dark', { ...phone, theme: 'dark', act: async (p) => { await toNov(p); await p.click('.fab'); await p.select('#f-emp', 'e2'); await p.type('#f-amount', '250'); } });
await shot('mobile-english', { ...phone, lang: 'en', act: toNov });
await shot('mobile-daily', { ...phone, hash: '#/e/e3', act: toNov, full: true });
await shot('mobile-edit-daily', { ...phone, hash: '#/e/e3', theme: 'dark', act: async (p) => { await toNov(p); await p.click('.detail-top > .icon-btn:last-child'); } });
await shot('mobile-settings', { ...phone, hash: '#/settings' });
await shot('desktop-home', { ...desk, act: toNov });
await shot('desktop-employee', { ...desk, hash: '#/e/e1', act: toNov });
await shot('desktop-home-dark-en', { ...desk, theme: 'dark', lang: 'en', act: toNov });
await shot('desktop-team', { ...desk, hash: '#/team' });
await browser.close();
