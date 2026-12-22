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
