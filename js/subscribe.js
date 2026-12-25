/* "Get an email when the exams change" outside the trainer: the home pages, the exam pages and the blog.
   Markup: <div class="subscribe" data-subscribe="home|exam|blog|team"></div>, then this script (defer).
   The worker (Cleanly/cert-prep/worker, POST /v1/subscribe) sends a confirmation email; its link opens the trainer,
   which finishes the double opt-in. The words come from the trainer's own dictionaries (practice/i18n/<lang>.json),
   so every language reads the same as the form inside the trainer. */
(function () {
  'use strict';

  const API = 'https://cert-prep-api.paul-larionov.workers.dev';
  const LANGS = ['en', 'ar', 'de', 'es', 'fr', 'he', 'hi', 'it', 'ja', 'ko', 'pt-br', 'ru', 'tr', 'uk', 'ur', 'vi', 'zh', 'zh-tw'];
  const EN = {
    'updates-title': 'Get an email when the exams change',
    'updates-lede': 'New exams, new practice questions and exam guide updates. About two emails a month, and every one has an unsubscribe link.',
    'updates-label': 'Your email',
    'updates-button': 'Subscribe',
    'mail-sending': 'Sending…',
    'updates-sent': 'Almost done: open the email we just sent and confirm your address.',
    'mail-bad-email': 'That does not look like an email address.',
    'mail-slow-down': 'Please wait a few minutes before trying again.',
  };
  // [no answer, unreachable]: the trainer's own pair names the license server, so the form has its own.
  const ERR = {
    'en': [
      'The server did not answer. Try again in a minute.',
      'Could not reach the server. Check your connection and try again.'
    ],
    'ar': [
      'لم يستجب الخادم. حاول مرة أخرى بعد دقيقة.',
      'تعذّر الوصول إلى الخادم. تحقّق من اتصالك وحاول مرة أخرى.'
    ],
    'de': [
      'Der Server hat nicht geantwortet. Versuche es in einer Minute erneut.',
      'Der Server ist nicht erreichbar. Prüfe deine Verbindung und versuche es erneut.'
    ],
    'es': [
      'El servidor no respondió. Vuelve a intentarlo en un minuto.',
      'No se pudo conectar con el servidor. Revisa tu conexión y vuelve a intentarlo.'
    ],
    'fr': [
      'Le serveur n’a pas répondu. Réessayez dans une minute.',
      'Impossible de joindre le serveur. Vérifiez votre connexion et réessayez.'
    ],
    'he': [
      'השרת לא הגיב. נסו שוב בעוד דקה.',
      'לא ניתן להתחבר לשרת. בדקו את החיבור ונסו שוב.'
    ],
    'hi': [
      'सर्वर ने जवाब नहीं दिया। एक मिनट बाद फिर कोशिश करें।',
      'सर्वर तक नहीं पहुँच सके। अपना कनेक्शन जाँचें और फिर कोशिश करें।'
    ],
    'it': [
      'Il server non ha risposto. Riprova tra un minuto.',
      'Impossibile raggiungere il server. Controlla la connessione e riprova.'
    ],
    'ja': [
      'サーバーから応答がありません。1 分後にもう一度お試しください。',
      'サーバーに接続できません。接続を確認して、もう一度お試しください。'
    ],
    'ko': [
      '서버가 응답하지 않았습니다. 1분 후에 다시 시도하세요.',
      '서버에 연결할 수 없습니다. 연결을 확인하고 다시 시도하세요.'
    ],
    'pt-br': [
      'O servidor não respondeu. Tente de novo em um minuto.',
      'Não foi possível acessar o servidor. Verifique sua conexão e tente de novo.'
    ],
    'ru': [
      'Сервер не ответил. Попробуйте через минуту.',
      'Не удалось связаться с сервером. Проверьте подключение и попробуйте снова.'
    ],
    'tr': [
      'Sunucu yanıt vermedi. Bir dakika sonra tekrar deneyin.',
      'Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin.'
    ],
    'uk': [
      'Сервер не відповів. Спробуйте за хвилину.',
      'Не вдалося з’єднатися із сервером. Перевірте підключення і спробуйте знову.'
    ],
    'ur': [
      'سرور نے جواب نہیں دیا۔ ایک منٹ بعد دوبارہ کوشش کریں۔',
      'سرور تک رسائی نہیں ہو سکی۔ اپنا کنکشن چیک کر کے دوبارہ کوشش کریں۔'
    ],
    'vi': [
      'Máy chủ không phản hồi. Hãy thử lại sau một phút.',
      'Không kết nối được máy chủ. Hãy kiểm tra kết nối rồi thử lại.'
    ],
    'zh': [
      '服务器没有响应。请一分钟后再试。',
      '无法连接服务器。请检查网络后重试。'
    ],
    'zh-tw': [
      '伺服器沒有回應。請一分鐘後再試。',
      '無法連線到伺服器。請檢查網路後再試。'
    ]
  };

  const slots = document.querySelectorAll('[data-subscribe]');
  if (!slots.length) return;

  const lang = (() => {
    const tag = (document.documentElement.lang || 'en').toLowerCase();
    if (LANGS.includes(tag)) return tag;
    if (/^zh-(tw|hk|mo)|^zh-hant/.test(tag)) return 'zh-tw';
    if (tag.startsWith('pt')) return 'pt-br';
    return LANGS.includes(tag.split('-')[0]) ? tag.split('-')[0] : 'en';
  })();

  const style = document.createElement('style');
  style.textContent = `
.subscribe { margin-block: 48px 0; padding: 24px; border: 1px solid var(--line, rgb(28 25 23 / .14)); border-radius: 12px; max-width: 720px; }
.subscribe h2 { margin: 0 0 8px; font-size: 1.25rem; line-height: 1.3; }
.subscribe p { margin: 0 0 16px; }
.subscribe__lede { color: var(--muted, #57534e); }
.subscribe form { display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: end; }
.subscribe label { flex: 1 0 100%; font-weight: 500; font-size: .9375rem; }
.subscribe input[type=email] { flex: 1 1 240px; min-height: 44px; padding: 0 12px; border: 1px solid var(--line-strong, rgb(28 25 23 / .3)); border-radius: 8px; background: var(--bg, #fff); color: inherit; font: inherit; }
.subscribe input[type=email]:focus-visible { outline: 2px solid var(--action, #b4552f); outline-offset: 1px; }
.subscribe button { min-height: 44px; padding: 0 20px; border: 0; border-radius: 8px; background: #b4552f; color: #fff; font: 600 1rem/1 inherit; font-family: inherit; cursor: pointer; }
.subscribe button:hover { background: #9a4626; }
.subscribe button:focus-visible { outline: 2px solid #b4552f; outline-offset: 2px; }
.subscribe button:disabled { opacity: .6; cursor: progress; }
.subscribe .hp { position: absolute; width: 1px; height: 1px; min-width: 0; min-height: 0; margin: -1px; padding: 0; border: 0; overflow: hidden; clip-path: inset(50%); opacity: 0; pointer-events: none; }   /* clipped in place: pushed off one side, it scrolls right-to-left pages sideways */
.subscribe__status { margin: 12px 0 0; font-weight: 500; }
.subscribe__status.is-bad { color: #b42318; }
.subscribe__status.is-good { color: #1a7f37; }`;
  document.head.appendChild(style);

  function track(event, props) {
    try { if (window.posthog) window.posthog.capture(event, props); } catch (err) { /* analytics never breaks the page */ }
  }

  async function words() {
    if (lang === 'en') return EN;
    try {
      const response = await fetch(`/practice/i18n/${lang}.json`);
      if (!response.ok) return EN;
      const dict = await response.json();
      return Object.fromEntries(Object.keys(EN).map(k => [k, typeof dict[k] === 'string' ? dict[k] : EN[k]]));
    } catch (err) {
      return EN;
    }
  }

  function el(tag, attrs, text) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) node.setAttribute(k, v);
    if (text) node.textContent = text;
    return node;
  }

  function mount(slot, t, n) {
    const where = slot.dataset.subscribe || 'page';
    const id = `subscribe-${n}`;
    const title = el('h2', { id: `${id}-h` }, t['updates-title']);
    const lede = el('p', { class: 'subscribe__lede' }, t['updates-lede']);
    const form = el('form', { novalidate: '' });
    const label = el('label', { for: `${id}-email` }, t['updates-label']);
    const input = el('input', { type: 'email', name: 'email', id: `${id}-email`, autocomplete: 'email', required: '', maxlength: '254' });
    const trap = el('input', { type: 'text', name: 'website', class: 'hp', tabindex: '-1', autocomplete: 'off', 'aria-hidden': 'true' });
    const button = el('button', { type: 'submit' }, t['updates-button']);
    const status = el('p', { class: 'subscribe__status', role: 'status', id: `${id}-status` });
    form.append(label, input, trap, button);
    slot.setAttribute('role', 'region');
    slot.setAttribute('aria-labelledby', `${id}-h`);
    slot.replaceChildren(title, lede, form, status);

    form.addEventListener('submit', async event => {
      event.preventDefault();
      const email = input.value.trim();
      const show = (text, bad) => { status.textContent = text; status.className = `subscribe__status ${bad ? 'is-bad' : 'is-good'}`; };
      if (!input.checkValidity() || !email) { show(t['mail-bad-email'], true); input.focus(); return; }
      button.disabled = true;
      button.textContent = t['mail-sending'];
      let ok = false;
      try {
        const response = await fetch(`${API}/v1/subscribe`, {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ email, website: trap.value }),
        });
        ok = response.ok;
        if (ok) show(t['updates-sent'], false);
        else show(response.status === 400 ? t['mail-bad-email'] : response.status === 429 ? t['mail-slow-down'] : ERR[lang][0], true);
      } catch (err) {
        show(ERR[lang][1], true);
      }
      track('updates_subscribe_started', { ok, placement: where });
      button.disabled = false;
      button.textContent = t['updates-button'];
      if (ok) form.reset();
    });
  }

  words().then(t => slots.forEach((slot, n) => mount(slot, t, n)));
})();
