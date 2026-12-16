// Draws a payslip as a PNG entirely on the device. Nothing is uploaded or sent.
const W = 1080;
const GREEN = '#0e4a2e', GREEN2 = '#1b7a4e', GOLD = '#e6c885', GOLD2 = '#c9a24a', CREAM = '#fbf7ec', INK = '#10241a', MUTED = '#6b7d70';

const rr = (c, x, y, w, h, r) => { c.beginPath(); c.roundRect(x, y, w, h, r); };

function coin(c, cx, cy, r) {
  const g = c.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  g.addColorStop(0, '#f6e3ae'); g.addColorStop(1, GOLD2);
  c.save(); c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = 18; c.shadowOffsetY = 6;
  c.fillStyle = g; c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.fill(); c.restore();
  c.strokeStyle = 'rgba(14,74,46,.55)'; c.lineWidth = r * 0.08; c.beginPath(); c.arc(cx, cy, r * 0.8, 0, Math.PI * 2); c.stroke();
  c.fillStyle = GREEN; c.textAlign = 'center'; c.textBaseline = 'middle'; c.direction = 'ltr';
  c.font = `800 ${r * 1.1}px 'Cairo Variable', sans-serif`; c.fillText('\u00A3', cx, cy + r * 0.06);
}

export async function renderPayslip({ m, month, lang, t, fmt, config, emp }) {
  try { await Promise.all([document.fonts.load("800 40px 'Cairo Variable'"), document.fonts.load("700 40px 'Aref Ruqaa'"), document.fonts.ready]); } catch { /* fall back to system fonts */ }
  const rtl = lang === 'ar';
  const rows = [];
  if (m.daily) {
    rows.push([t.perDay, fmt.money(m.dailyWage)]);
    rows.push([t.daysWorked, fmt.num(m.days ?? 0)]);
    if (m.absent > 0) rows.push([t.absentDays, `${fmt.num(m.absent)}`, 'minus']);
    if (m.leave > 0) rows.push([t.leaveDays, `${fmt.num(m.leave)}`]);
    rows.push([t.salary, fmt.money(m.base)]);
  } else {
    rows.push([t.salary, fmt.money(m.prorated ?? m.effectiveSalary ?? m.emp.salary)]);
    rows.push([t.daysWorked, fmt.num(m.paidDays)]);
    if (m.absent > 0) { rows.push([t.absentDays, fmt.num(m.absent)]); rows.push([`${t.absentDays} (\u00F7 30)`, `\u2212 ${fmt.money(m.deduction)}`, 'minus']); }
    if (m.leave > 0) rows.push([t.leaveDays, fmt.num(m.leave)]);
  }
  if (m.bonus > 0) rows.push([t.bonus, `+ ${fmt.money(m.bonus)}`, 'plus']);
  if (m.carryIn > 0) rows.push([t.carriedAdvance, `\u2212 ${fmt.money(m.carryIn)}`, 'minus']);
  m.advances.forEach((a) => rows.push([`${t.advance} · ${fmt.date(a.date)}`, `\u2212 ${fmt.money(a.amount)}`, 'minus']));
  if (m.advances.length === 0) rows.push([t.advances, fmt.money(0)]);
  if (m.advances.length > 1) rows.push([t.advances, `\u2212 ${fmt.money(m.advancesTotal)}`, 'minus', true]);

  const rowH = 92;
  const H = 520 + rows.length * rowH + 410;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  c.fillStyle = CREAM; c.fillRect(0, 0, W, H);

  // header
  const hg = c.createLinearGradient(0, 0, W, 380);
  hg.addColorStop(0, GREEN); hg.addColorStop(1, GREEN2);
  c.fillStyle = hg; c.fillRect(0, 0, W, 400);
  c.fillStyle = 'rgba(230,200,133,.12)'; c.beginPath(); c.arc(rtl ? 120 : W - 120, 60, 260, 0, 7); c.fill();
  c.fillStyle = GOLD2; c.fillRect(0, 400, W, 8);
  coin(c, W / 2 - 250, 120, 62);
  c.textBaseline = 'alphabetic'; c.direction = 'ltr'; c.textAlign = 'left';
  c.fillStyle = GOLD; c.font = "800 52px 'Cairo Variable', sans-serif";
  if ('letterSpacing' in c) c.letterSpacing = '8px';
  c.fillText('MIZAN', W / 2 - 160, 138);
  if ('letterSpacing' in c) c.letterSpacing = '0px';
  c.font = "700 76px 'Aref Ruqaa', 'Cairo Variable', serif"; c.direction = 'rtl'; c.textAlign = 'left';
  c.fillText('ميزان', W / 2 + 120, 150);
  c.direction = rtl ? 'rtl' : 'ltr'; c.textAlign = 'center'; c.fillStyle = '#ffffff';
  c.font = "700 34px 'Cairo Variable', sans-serif";
  c.fillText(`${config.businessName[lang]} · ${t.payslip}`, W / 2, 245);
  c.fillStyle = GOLD; c.font = "600 32px 'Cairo Variable', sans-serif";
  c.fillText(fmt.monthLabel(month), W / 2, 300);

  // employee card
  rr(c, 60, 340, W - 120, 150, 30); c.save(); c.shadowColor = 'rgba(14,40,26,.18)'; c.shadowBlur = 24; c.shadowOffsetY = 8; c.fillStyle = '#fff'; c.fill(); c.restore();
  c.textAlign = rtl ? 'right' : 'left'; c.direction = rtl ? 'rtl' : 'ltr';
  const ex = rtl ? W - 100 : 100;
  c.fillStyle = INK; c.font = "800 50px 'Cairo Variable', sans-serif"; c.fillText(emp.name, ex, 418);
  c.fillStyle = MUTED; c.font = "600 30px 'Cairo Variable', sans-serif"; c.fillText(emp.role || '', ex, 466);

  // rows
  let y = 540;
  rows.forEach(([label, value, tone, strong], i) => {
    if (i % 2 === 0) { c.fillStyle = 'rgba(14,74,46,.045)'; rr(c, 60, y, W - 120, rowH - 8, 20); c.fill(); }
    c.fillStyle = strong ? INK : MUTED; c.font = `${strong ? 800 : 600} 32px 'Cairo Variable', sans-serif`;
    c.textAlign = rtl ? 'right' : 'left'; c.direction = rtl ? 'rtl' : 'ltr';
    c.fillText(label, rtl ? W - 90 : 90, y + 56);
    c.fillStyle = tone === 'minus' ? '#b3261e' : tone === 'plus' ? '#16794a' : INK;
    c.font = "800 34px 'Cairo Variable', sans-serif"; c.textAlign = rtl ? 'left' : 'right'; c.direction = 'ltr';
    c.fillText(value, rtl ? 90 : W - 90, y + 56);
    y += rowH;
  });

  // total
  y += 20;
  const tg = c.createLinearGradient(60, y, W - 60, y + 190);
  tg.addColorStop(0, GREEN); tg.addColorStop(1, GREEN2);
  c.save(); c.shadowColor = 'rgba(14,74,46,.35)'; c.shadowBlur = 28; c.shadowOffsetY = 10; rr(c, 60, y, W - 120, 190, 36); c.fillStyle = tg; c.fill(); c.restore();
  c.fillStyle = GOLD; c.font = "700 34px 'Cairo Variable', sans-serif"; c.direction = rtl ? 'rtl' : 'ltr'; c.textAlign = 'center';
  c.fillText(m.paid ? t.paidDone : t.remaining, W / 2, y + 62);
  c.fillStyle = '#fff'; c.font = "800 78px 'Cairo Variable', sans-serif"; c.direction = 'ltr';
  c.fillText(fmt.money(m.remaining), W / 2, y + 152);
  y += 190;
  if (m.paid && m.paidAt) { c.fillStyle = MUTED; c.font = "600 28px 'Cairo Variable', sans-serif"; c.direction = rtl ? 'rtl' : 'ltr'; c.fillText(t.paidOn(fmt.dateFull(m.paidAt)), W / 2, y + 56); }

  // footer
  c.fillStyle = GOLD2; c.fillRect(60, H - 120, W - 120, 3);
  c.fillStyle = MUTED; c.font = "700 30px 'Aref Ruqaa', 'Cairo Variable', serif"; c.direction = 'rtl'; c.textAlign = 'center';
  if (config.credit?.show) c.fillText(config.credit.text, W / 2, H - 58);
  return await new Promise((res) => cv.toBlob(res, 'image/png'));
}

/** Opens the phone share sheet with the image. The user picks the app; the app sends nothing itself. */
export async function sharePayslip(blob, name) {
  const file = new File([blob], `${name}.png`, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return 'shared'; } catch (e) { if (e?.name === 'AbortError') return 'cancelled'; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `${name}.png`; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return 'downloaded';
}
