// The study guide's languages, shared by the home page build (scripts/build-home.mjs) and the sitemap.
// `practical`: the 60-question CCAR-F practical test exists in this language.
export const LANGS = [
  { code: 'en', name: 'English', locale: 'en_US', hreflang: 'en', practical: true },
  { code: 'ar', name: 'العربية', locale: 'ar_AR', hreflang: 'ar', dir: 'rtl' },
  { code: 'de', name: 'Deutsch', locale: 'de_DE', hreflang: 'de' },
  { code: 'es', name: 'Español', locale: 'es_ES', hreflang: 'es', practical: true },
  { code: 'fr', name: 'Français', locale: 'fr_FR', hreflang: 'fr', practical: true },
  { code: 'he', name: 'עברית', locale: 'he_IL', hreflang: 'he', dir: 'rtl' },
  { code: 'hi', name: 'हिन्दी', locale: 'hi_IN', hreflang: 'hi' },
  { code: 'it', name: 'Italiano', locale: 'it_IT', hreflang: 'it' },
  { code: 'ja', name: '日本語', locale: 'ja_JP', hreflang: 'ja', practical: true },
  { code: 'ko', name: '한국어', locale: 'ko_KR', hreflang: 'ko', practical: true },
  { code: 'pt-br', name: 'Português (Brasil)', locale: 'pt_BR', hreflang: 'pt-BR', practical: true },
  { code: 'ru', name: 'Русский', locale: 'ru_RU', hreflang: 'ru', practical: true },
  { code: 'tr', name: 'Türkçe', locale: 'tr_TR', hreflang: 'tr' },
  { code: 'uk', name: 'Українська', locale: 'uk_UA', hreflang: 'uk', practical: true },
  { code: 'ur', name: 'اردو', locale: 'ur_PK', hreflang: 'ur', dir: 'rtl' },
  { code: 'vi', name: 'Tiếng Việt', locale: 'vi_VN', hreflang: 'vi' },
  { code: 'zh', name: '简体中文', locale: 'zh_CN', hreflang: 'zh-Hans', practical: true },
  { code: 'zh-tw', name: '繁體中文', locale: 'zh_TW', hreflang: 'zh-Hant' },
];

/** Where the home page in this language lives. */
export const homePath = lang => (lang.code === 'en' ? '/' : `/${lang.code}/`);

const escapeHtml = text => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * The header's language menu: a button naming the current language and a popover with every language.
 * current: the page's language code; href: where a language leads (lang => url); label: "Language" in the page's language.
 * The popover closes on an outside click or Escape without any script.
 */
export function navLang({ current, href, label }) {
  const now = LANGS.find(l => l.code === current) || LANGS[0];
  const items = LANGS.map(l => `<li><a href="${href(l)}" lang="${l.hreflang}" data-lang="${l.code}"${l === now ? ' aria-current="true"' : ''}>${l.dir ? `<span dir="rtl">${l.name}</span>` : l.name}</a></li>`);
  return `<!-- nav-lang: written by scripts/build-nav-lang.mjs and scripts/build-home.mjs -->
    <button type="button" class="nav-lang" popovertarget="nav-lang-menu" aria-label="${escapeHtml(label)}: ${now.name}"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><circle cx="8" cy="8" r="6.3"/><path d="M1.7 8h12.6M8 1.7c1.8 1.9 2.6 4 2.6 6.3S9.8 12.4 8 14.3C6.2 12.4 5.4 10.3 5.4 8S6.2 3.6 8 1.7z"/></svg><span class="nav-lang-name">${now.name}</span></button>
    <div id="nav-lang-menu" class="nav-lang-menu" popover aria-label="${escapeHtml(label)}"><ul>${items.join('')}</ul></div>
    <script>document.getElementById('nav-lang-menu').addEventListener('click', function (e) { var a = e.target.closest('a[data-lang]'); if (a) try { localStorage.setItem('claude-guides:lang', a.dataset.lang); } catch (err) {} });</script>
    <!-- /nav-lang -->`;
}
