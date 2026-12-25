/* New Year 2027 offer: 10% off Premium with the Dodo code NEWYEAR10.
   The code is live in Dodo from 25 December 2026 to 10 January 2027 23:59:59 UTC, restricted to Premium.
   One deadline for everyone: a slim strip above the header counts down to the end of the campaign, every Premium
   price marked data-premium-price shows the old and the new price, and the checkout on /practice/ carries the code
   (window.claudeGuidesPromo.code()). Closing the strip hides it; the discount stays until the deadline.
   After the window the script does nothing; delete this file and its <script> tags then. */
(function () {
  'use strict';

  const CODE = 'NEWYEAR10';
  const STARTS = Date.parse('2026-12-25T00:00:00Z');
  const ENDS = Date.parse('2027-01-10T23:00:00Z');   // an hour before Dodo stops accepting the code
  const PRICE = 29;
  const OFF = 0.10;
  const LICENSE_KEY = 'claude-cert-practice:license';   // practice/index.html: a buyer already has Premium
  // Local demo: http://127.0.0.1:<port>/?promo-demo runs the offer as if the campaign were on, with its own storage
  // (?promo-demo=reset shows the strip again after closing it). Never on the live site.
  // Local tests switch the offer off with localStorage 'claude-guides:promo-off' = '1' (playwright.config.js), so
  // prices and checkout links stay as they are outside the campaign. Never on the live site.
  const params = new URLSearchParams(location.search);
  const LOCAL = /^(127\.0\.0\.1|localhost)$/.test(location.hostname);
  const DEMO = LOCAL && params.has('promo-demo');
  const TEST_OFF = LOCAL && !DEMO && (() => { try { return localStorage.getItem('claude-guides:promo-off') === '1'; } catch (err) { return false; } })();
  const KEY = DEMO ? 'claude-guides:ny2027-demo' : 'claude-guides:ny2027';
  // The demo moves its clock forward by whole days into the campaign, so time runs and pages agree on it.
  const SHIFT = DEMO ? Math.max(0, Math.ceil((STARTS - Date.now()) / 864e5) * 864e5) : 0;
  const clock = () => Date.now() + SHIFT;

  // [line before the timer, button, after the time is up, close, region name, "was" for screen readers]
  const TEXT = {
    en: ['New Year offer, applied at checkout. Ends in', 'Get Premium', 'The New Year offer has ended', 'Close', 'New Year offer', 'was'],
    ar: ['عرض رأس السنة، يُطبَّق عند الدفع. ينتهي خلال', 'احصل على Premium', 'انتهى عرض رأس السنة', 'إغلاق', 'عرض رأس السنة', 'بدلًا من'],
    de: ['Neujahrsangebot, wird an der Kasse abgezogen. Endet in', 'Premium holen', 'Das Neujahrsangebot ist abgelaufen', 'Schließen', 'Neujahrsangebot', 'statt'],
    es: ['Oferta de Año Nuevo, se aplica al pagar. Termina en', 'Obtener Premium', 'La oferta de Año Nuevo ha terminado', 'Cerrar', 'Oferta de Año Nuevo', 'antes'],
    fr: ['Offre du Nouvel An, appliquée au paiement. Se termine dans', 'Obtenir Premium', 'L’offre du Nouvel An est terminée', 'Fermer', 'Offre du Nouvel An', 'au lieu de'],
    he: ['מבצע שנה חדשה, חל אוטומטית בתשלום. מסתיים בעוד', 'לקבלת Premium', 'מבצע השנה החדשה הסתיים', 'סגירה', 'מבצע שנה חדשה', 'במקום'],
    hi: ['नए साल का ऑफ़र, भुगतान पर अपने-आप लागू। खत्म होने में', 'Premium लें', 'नए साल का ऑफ़र खत्म हो गया', 'बंद करें', 'नए साल का ऑफ़र', 'पहले'],
    it: ['Offerta di Capodanno, applicata al pagamento. Scade tra', 'Ottieni Premium', 'L’offerta di Capodanno è scaduta', 'Chiudi', 'Offerta di Capodanno', 'invece di'],
    ja: ['新年セール、お支払い時に自動適用。残り', 'Premium を入手', '新年セールは終了しました', '閉じる', '新年セール', '通常'],
    ko: ['새해 할인, 결제 시 자동 적용. 남은 시간', 'Premium 받기', '새해 할인이 종료되었습니다', '닫기', '새해 할인', '정가'],
    'pt-br': ['Oferta de Ano Novo, aplicada no pagamento. Termina em', 'Garantir o Premium', 'A oferta de Ano Novo terminou', 'Fechar', 'Oferta de Ano Novo', 'antes'],
    ru: ['Новогоднее предложение, применится при оплате. Сгорит через', 'Получить Premium', 'Новогоднее предложение закончилось', 'Закрыть', 'Новогоднее предложение', 'вместо'],
    tr: ['Yılbaşı fırsatı, ödemede uygulanır. Kalan süre', 'Premium’u al', 'Yılbaşı fırsatı sona erdi', 'Kapat', 'Yılbaşı fırsatı', 'yerine'],
    uk: ['Новорічна пропозиція, застосується під час оплати. Згорить через', 'Отримати Premium', 'Новорічна пропозиція закінчилася', 'Закрити', 'Новорічна пропозиція', 'замість'],
    ur: ['نئے سال کی پیشکش، ادائیگی پر لاگو۔ ختم ہونے میں', 'Premium حاصل کریں', 'نئے سال کی پیشکش ختم ہو گئی', 'بند کریں', 'نئے سال کی پیشکش', 'پہلے'],
    vi: ['Ưu đãi năm mới, tự áp dụng khi thanh toán. Còn', 'Mua Premium', 'Ưu đãi năm mới đã kết thúc', 'Đóng', 'Ưu đãi năm mới', 'giá gốc'],
    zh: ['新年优惠，结账时自动抵扣。剩余', '获取 Premium', '新年优惠已结束', '关闭', '新年优惠', '原价'],
    'zh-tw': ['新年優惠，結帳時自動折抵。剩餘', '取得 Premium', '新年優惠已結束', '關閉', '新年優惠', '原價'],
  };

  const store = {
    get() { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch (err) { return null; } },
    set(value) { try { localStorage.setItem(KEY, JSON.stringify(value)); } catch (err) { /* lasts for this page */ } },
  };

  function hasLicense() {
    try { return !!localStorage.getItem(LICENSE_KEY); } catch (err) { return false; }
  }

  const live = now => !TEST_OFF && now >= STARTS && now < ENDS;

  function track(event) {
    try { if (window.posthog) window.posthog.capture(event, { promo: CODE }); } catch (err) { /* analytics never breaks the page */ }
  }

  // A buyer back from the checkout or on our unlock link never sees the offer again, even before the key activates.
  // practice/index.html sets the flag before it strips license_key and status from the address.
  const justBought = () => window.claudeGuidesBought === true || params.has('license_key') || params.get('status') === 'succeeded';
  const bought = () => hasLicense() || justBought() || !!(store.get() || {}).bought;

  // The checkout reads this: the code until the deadline, for anyone who has not bought yet; otherwise ''.
  window.claudeGuidesPromo = { code: () => (live(clock()) && !bought() ? CODE : '') };

  if (DEMO && params.get('promo-demo') === 'reset') store.set(null);
  if (!live(clock()) || hasLicense()) return;
  if (justBought()) {
    store.set({ dismissed: true, bought: true });
    return;
  }
  const state = store.get() || { dismissed: false };

  function langOf() {
    const lang = (document.documentElement.lang || 'en').toLowerCase();
    return TEXT[lang] ? lang : (TEXT[lang.split('-')[0]] ? lang.split('-')[0] : 'en');
  }

  /* ---------- Prices: every element marked data-premium-price shows the old and the new price ---------- */
  // The site writes prices as "$29" in every language, so the new one follows the same form.
  const NOW = `$${(Math.round(PRICE * (1 - OFF) * 100) / 100).toFixed(2)}`;
  const WAS = `$${PRICE}`;
  const priceStyle = document.createElement('style');
  priceStyle.textContent = `
.nyp-was { text-decoration: line-through; text-decoration-thickness: 1.5px; opacity: .6; font-weight: inherit; margin-inline-end: .3em; }
.nyp-now { white-space: nowrap; }`;
  document.head.appendChild(priceStyle);

  function markPrices() {
    if (hasLicense() || !live(clock())) return;
    const lang = langOf();
    document.querySelectorAll('[data-premium-price]').forEach(el => {
      if (el.dataset.promo === lang) return;
      if (!el.dataset.promoOriginal) el.dataset.promoOriginal = el.textContent.trim();
      const was = el.dataset.promoOriginal;
      el.dataset.promo = lang;
      el.setAttribute('aria-label', `${NOW}, ${TEXT[lang][5]} ${was}`);
      el.innerHTML = `<s class="nyp-was" aria-hidden="true"></s><span class="nyp-now" aria-hidden="true"></span>`;
      el.firstChild.textContent = was;
      el.lastChild.textContent = NOW;
    });
    // Buttons that name the price inside a sentence ("Get Premium for $29") get the new price in place.
    document.querySelectorAll('[data-premium-cta]').forEach(el => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) if (n.nodeValue.includes(WAS)) n.nodeValue = n.nodeValue.split(WAS).join(NOW);
    });
  }
  function watchPrices() {
    markPrices();
    // The trainer renders its Premium panel later; re-mark whatever it adds or re-renders.
    new MutationObserver(() => markPrices()).observe(document.body, { childList: true, subtree: true });
  }
  if (document.body) watchPrices();
  else document.addEventListener('DOMContentLoaded', watchPrices);

  if (state.dismissed) return;

  const CSS = `
:root { --nyp-h: 40px; }
html.nyp-on { padding-top: var(--nyp-h); scroll-padding-top: calc(var(--nyp-h) + 72px); }
html.nyp-on :is(.navbar, header.nav) { top: var(--nyp-h); }
html.nyp-on .nav.is-open .nav__links { top: calc(var(--nav) + var(--nyp-h)); }   /* the home header's phone menu */
html.nyp-on .nav-lang-menu { margin-top: var(--nyp-h); }
.nyp { position: fixed; inset: 0 0 auto; z-index: 1001; height: var(--nyp-h); overflow: hidden;
  display: flex; align-items: center; justify-content: center; gap: 12px; padding-inline: 48px; box-sizing: border-box;
  background: #5e1020; color: #fff; box-shadow: inset 0 -1px 0 rgb(217 179 96 / .55); font: 400 14px/1 "Epilogue", -apple-system, system-ui, sans-serif; letter-spacing: 0;
  transition: transform .35s cubic-bezier(.2, .8, .2, 1); }
.nyp[data-state="leave"] { transform: translateY(-100%); }
.nyp *, .nyp *::before, .nyp *::after { box-sizing: border-box; }
.nyp__snow { position: absolute; inset: 0; display: block; width: 100%; height: 100%; max-width: none; margin: 0; border: 0; padding: 0; pointer-events: none; }
.nyp__msg { position: relative; display: flex; color: #fff; align-items: center; gap: 10px; min-width: 0; margin: 0; white-space: nowrap; }
.nyp__offer { font-weight: 600; color: #e2bf6e; direction: ltr; unicode-bidi: isolate; }
.nyp__line { overflow: hidden; text-overflow: ellipsis; color: rgb(255 255 255 / .86); }
.nyp__time { flex: none; padding: 4px 8px; border: 1px solid rgb(226 191 110 / .6); border-radius: 6px; background: transparent; color: #fff; direction: ltr; unicode-bidi: isolate;
  font: 600 13px/1 ui-monospace, "SF Mono", Menlo, monospace; font-variant-numeric: tabular-nums; }
.nyp__cta { position: relative; flex: none; display: inline-flex; align-items: center; gap: 6px; height: var(--nyp-h); padding-inline: 4px;
  color: #fff; font-weight: 600; text-decoration: none; transition: transform .15s ease; }
.nyp__cta::after { content: ""; position: absolute; inset-inline: 4px 20px; bottom: 10px; height: 1px; background: #e2bf6e;
  transform: scaleX(0); transform-origin: left; transition: transform .25s ease; }
[dir="rtl"] .nyp__cta::after { transform-origin: right; }
.nyp__cta:hover::after { transform: scaleX(1); }
.nyp__cta:active { transform: scale(.97); }
.nyp__arrow { display: inline-block; transition: transform .2s ease; }
.nyp__cta:hover .nyp__arrow { transform: translateX(3px); }
[dir="rtl"] .nyp__arrow { transform: scaleX(-1); }
[dir="rtl"] .nyp__cta:hover .nyp__arrow { transform: scaleX(-1) translateX(3px); }
.nyp__close { position: absolute; inset-block: 0; inset-inline-end: 4px; width: 40px; padding: 0; border: 0; margin: 0;
  background: transparent; color: rgb(255 255 255 / .7); font: 400 20px/1 system-ui, sans-serif; cursor: pointer; transition: color .15s ease; }
.nyp__close:hover { color: #fff; }
.nyp__cta:focus-visible, .nyp__close:focus-visible { outline: 2px solid #e2bf6e; outline-offset: -4px; border-radius: 6px; }
.nyp[data-ended] .nyp__time, .nyp[data-ended] .nyp__cta, .nyp[data-ended] .nyp__offer { display: none; }
@media (max-width: 720px) {
  :root { --nyp-h: 44px; }
  .nyp { justify-content: flex-start; gap: 8px; padding-inline: 12px 44px; }
  .nyp__line, .nyp__prem { display: none; }
  .nyp[data-ended] .nyp__line { display: block; }
  .nyp__msg { gap: 8px; }
  .nyp__cta { margin-inline-start: auto; }
  .nyp__cta::after { bottom: 12px; }
}
@media (prefers-reduced-motion: reduce) { .nyp, .nyp__cta, .nyp__cta::after, .nyp__arrow { transition: none; } }
@media print { .nyp { display: none; } html.nyp-on { padding-top: 0; } }`;

  let lang = langOf();
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);

  const root = document.createElement('aside');
  root.className = 'nyp';
  root.innerHTML = '<canvas class="nyp__snow" aria-hidden="true"></canvas>'
    + '<p class="nyp__msg"><span class="nyp__offer">−10%<span class="nyp__prem"> Premium</span></span> <span class="nyp__line" data-t="0"></span> '
    + '<span class="nyp__time" role="timer"></span></p> '
    + '<a class="nyp__cta" href="/practice/"><span data-t="1"></span><span class="nyp__arrow" aria-hidden="true">→</span></a>'
    + '<button class="nyp__close" type="button">×</button>';

  const $ = sel => root.querySelector(sel);
  const time = $('.nyp__time');
  const line = $('.nyp__line');
  const cta = $('.nyp__cta');
  const close = $('.nyp__close');
  let ended = false;

  function applyText() {
    const t = TEXT[lang];
    line.textContent = ended ? t[2] : t[0];
    $('[data-t="1"]').textContent = t[1];
    root.setAttribute('aria-label', t[4]);
    close.setAttribute('aria-label', t[3]);
  }
  applyText();

  cta.addEventListener('click', () => {
    track('promo_banner_clicked');
    // On /practice/ the page exposes its checkout link, so the strip goes straight to the payment with the code.
    if (typeof window.claudeGuidesCheckout === 'function') cta.href = window.claudeGuidesCheckout();
  });
  close.addEventListener('click', () => {
    state.dismissed = true;
    store.set(state);
    leave();
  });

  /* ---------- Light snow across the strip ---------- */
  const canvas = $('.nyp__snow');
  const ctx = canvas.getContext('2d');
  const still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let flakes = [];
  let raf = 0;
  let w = 0;
  let h = 0;

  function flake(anywhere) {
    const r = Math.random() * .9 + .4;
    return { x: Math.random() * w, y: anywhere ? Math.random() * h : -2, r, vy: r * .12 + .08, sway: Math.random() * 6.28, a: Math.random() * .25 + .15 };
  }

  function sizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = root.clientWidth;
    h = root.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    flakes = Array.from({ length: Math.round(w / 24) }, () => flake(true));
  }

  function draw(move) {
    ctx.clearRect(0, 0, w, h);
    for (const f of flakes) {
      if (move) {
        f.y += f.vy;
        f.sway += .012;
        f.x += Math.sin(f.sway) * .15;
        if (f.y > h + 2) Object.assign(f, flake(false));
      }
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, 6.2832);
      ctx.fillStyle = `rgba(255,255,255,${f.a})`;
      ctx.fill();
    }
  }

  function loop() {
    draw(true);
    raf = requestAnimationFrame(loop);
  }

  function animate(on) {
    cancelAnimationFrame(raf);
    raf = 0;
    if (on && !still) raf = requestAnimationFrame(loop);
    else draw(false);
  }

  /* ---------- Countdown ---------- */
  const pad = n => String(n).padStart(2, '0');
  let timer = 0;

  // Days in the reader's language ("15 d", "15 дн."), then hours and minutes to the one deadline everyone shares.
  function left(ms) {
    const mins = Math.ceil(ms / 60000);
    const d = Math.floor(mins / 1440);
    const hm = `${pad(Math.floor((mins % 1440) / 60))}:${pad(mins % 60)}`;
    if (!d) return hm;
    let days;
    try { days = new Intl.NumberFormat(lang, { style: 'unit', unit: 'day', unitDisplay: 'narrow' }).format(d); } catch (err) { days = `${d}d`; }
    return `${days} ${hm}`;
  }

  function tick() {
    if (langOf() !== lang) { lang = langOf(); applyText(); markPrices(); }
    if (hasLicense()) { leave(); return; }   // the key activated while the strip was up (a return from checkout, an email link)
    const ms = ENDS - clock();
    if (ms <= 0) {
      clearInterval(timer);
      ended = true;
      root.dataset.ended = '';
      applyText();
      track('promo_offer_expired');
      setTimeout(leave, 4000);
      return;
    }
    time.textContent = left(ms);
  }

  function leave() {
    clearInterval(timer);
    animate(false);
    root.dataset.state = 'leave';
    setTimeout(() => {
      root.remove();
      document.documentElement.classList.remove('nyp-on');
      style.remove();
    }, still ? 0 : 350);
  }

  function mount() {
    document.body.prepend(root);
    document.documentElement.classList.add('nyp-on');
    sizeCanvas();
    tick();
    timer = setInterval(tick, 15000);
    animate(!document.hidden);
    document.addEventListener('visibilitychange', () => { if (root.isConnected && !ended) animate(!document.hidden); });
    window.addEventListener('resize', () => { if (root.isConnected) { sizeCanvas(); draw(false); } });
    track('promo_banner_shown');
  }

  if (document.body) mount();
  else document.addEventListener('DOMContentLoaded', mount);
})();
