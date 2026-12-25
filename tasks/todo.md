# План работ claude-guides.com: 63 задачи из таблицы (24.12.2026)

Источник: таблица «claude-guides.com — задачи» (CSV из чата). В столбце «Где лежит» указан пакет правок
(`1-uchebnik/…`, `2-sajt/…`, `3-yanvar/…`, `4-uchebnik-na-sajte/…`, `remove_practical_test.py`, `voprosy-ccar-f-1-2.md`)
и «документ» с текстами 1–5 и разделами 4–6. **Ни пакета, ни документа на этом компьютере, в Google Drive и в ветках репозиториев нет.**

Проверено 24.12 после редизайна главной (de025c5):
- №14 в силе: /de/ шириной 438 px при экранах 360–412.
- №24 в силе: на телефоне звёзды в бейдже скрыты (`display: none`).
- №3 в силе: на главной есть практический тест и Anki (строки гайда, подвал).
- Пакет писали до редизайна: патчи к главной (0002, 0009, 0011, 0014, posle-uchebnika/0001) могут не наложиться, их придётся переносить вручную.

## А. Делаю в репозиториях, «Сейчас»
- [x] 1 Убрать практический тест, 12 пересказанных примеров, сценарии 7 и 8 из 18 гайдов и копии вопросов с сайта (учебник, затем сайт; тесты и тренажёр без практического теста)
- [x] 3 Убрать с главной практический тест и Anki
- [x] 5 Вернуть старые адреса шпаргалки (редиректы)
- [x] 7 Исправленная статья Claude Certified Architect
- [x] 8 CCAR-F на гайд 1.2 и что изменилось
- [x] 9 Сравнение гайдов CCAR-F 1.1 и 1.2 (нужны тексты из документа)
- [x] 14 Немецкая главная на телефоне
- [x] 15 Убрать mcp-server-jira из учебника, исправить примеры кода
- [x] 16 Тренажёр на телефонах в девяти языках (обрезанная кнопка)
- [x] 17 Мёртвые и неверные ссылки в двух статьях
- [x] 18 Десять апрельских и майских статей

## Б. Делаю в репозиториях, «До 15 января»
- [x] 19 /exams/ и пять страниц экзаменов
- [x] 20 Текстовая версия тренажёра с H1
- [x] 21 Текст статей 16 px
- [x] 22 Прыжок подвала в тренажёре (CLS)
- [x] 23 Контраст, свёрнутый список тем в блоге
- [x] 24 Звёзды на телефоне
- [x] 25 76 ссылок на курсы Anthropic
- [x] 26 Источники трёх вопросов, один ответ, три пояснения
- [x] 27 Ежедневная проверка гайдов (GitHub Action)
- [x] 31 Страница «О сайте»
- [x] 33, 34 Статьи о трёх сертификатах и о дополнительном времени (тексты в документе)
- [x] 36 Карточка результата ведёт на страницу экзамена
- [x] 37 UTM в гайдах, PDF, EPUB; README на страницы экзаменов (после выкладки сайта)
- [x] 41 Проверить ссылку prompt_design в sameAs
- [x] 44 Перевод вопроса по кнопке, CCAR-F на пяти языках (переводы прочитать носителю) — кнопка в тренажёре, 5 файлов по 60 вопросов в guide repo, статус machine-translated
- [x] 45 План пересдачи по процентам из отчёта
- [x] 46 План подготовки и опрос через Claude на страницах экзаменов
- [x] 47 Статья о пересдаче, продлении и проходном балле
- [x] 48 Шрифты на своём сервере — 9 woff2 в /fonts/, css/fonts.css, CSP font-src 'self', тест tests/fonts.spec.js
- [x] 49 Ссылки из 47 статей на раздел экзамена
- [ ] 30 Возврат 14 дней и «не сдал — деньги назад»: правлю тексты после вашего решения по условиям

## В. Делаю в репозиториях, «До марта»
- [~] 50 Три январские статьи — готовы 2 (cost, ccar-f-or-ccdv-f); о дампах ждёт юриста
- [ ] 52 Главы учебника на сайт (после решения о домене, №42)
- [x] 56 Учебники CCAO-F и CCDV-F — exams/ccao-f/guide.en.md, exams/ccdv-f/guide.en.md
- [x] 57 30 страниц тем CCAR-F — exams/ccar-f/topics/, в sitemap
- [ ] 62 Перевод обновлённых пояснений на 16 языков
- [ ] 63 Объединить слабые посты апреля (нужен лист «Страницы»)
- [~] 53 60 вопросов экзаменационной длины — черновик Cleanly/cert-prep/bank/ccar-f/questions.long.draft.json (201–260), ждёт рецензента

## Г. Только вы или с вашего подтверждения
- 2 Удалить старые релизы PDF/EPUB/Anki на GitHub: необратимо, удаляю только после вашего «да» и после №4
- 4 Юрист: issue #13, история git, название, домен
- 6 Search for Agents, 39 HSTS, 40 автопродление домена: панель Cloudflare
- 10, 11, 12, 35, 43 Письма и посты: тексты в документе; отправляю только после вашего «да» на каждый
- 13 База метрик: GitHub Traffic и PostHog сниму сам; Search Console и Dodo — нужен доступ
- 28 Рецензент для восьми вопросов, 32 отзывы с именем
- 29, 60, 61 Пакеты, цены по странам, $15 за экзамен в Dodo
- 38 GitHub Discussions: включу после вашего «да»
- 42 Новое имя: проверку EUIPO/USPTO и свободных доменов сделаю, покупка — ваша
- 51 Переезд на новый домен (после №42)
- 54, 55 Языковые разделы с партнёрами, 58 отчёт (нужна 1 000 тренировок), 59 видео

## Порядок
1. Получить пакет и документ (или решение делать без них).
2. Риски: №1, 3, 15, затем №2 после «да» и юриста.
3. Техника и контент «Сейчас»: 5, 7, 8, 14, 16, 17, 18, 9.
4. «До 15 января» блоками: поиск (19, 20, 36, 46, 49), техника (21–24, 48), учебник (25–27), продукт (44, 45), доверие (31), статьи (33, 34, 47).
5. После каждого блока: тесты, скриншоты, затем выкладка по вашему слову.

---

# Home page redesign with tasteskill 2.5 (design-taste-frontend)

Scope agreed 2026-12-23: the home page (i18n/home/template.html, 18 languages) rebuilt with the skill end to end;
the trainer, blog, legal pages and 404 take the shared look (fonts, colours, header, footer, buttons) without
restructuring.

## Plan

Line 1, kind: software (page type software, site-kind software): an online exam trainer with a free tier and a
one-time Premium upgrade, for people preparing for the five Claude certification exams.

Line 2, deal: hero `centred`; palette the client's own colours through `start.mjs brand` (cream ground #FAF9F5,
warm ink #1C1917, the terracotta #C96442 of the Claude Guides logo) in place of the dealt candy-on-black, which
clashes with the terracotta logo; type `epilogue` (Epilogue + JetBrains Mono); radius soft; nav `nav-cards`
re-dealt to `nav-centre` (the bar is shared by 74 pages and its words lead to other pages, not to products
with screens of their own); footer `footer-statement`; close `close-type`; rhythm `space`; buttons `arrow`;
mark: the client's own logo (favicon.svg). Moments: `word-highlight` (statement section), `iris-opens`
(pricing). Effect: `painterly-landscape` behind the hero window. Grounds: none besides the effect.

Screens (1440x900):
- hero: what it is and the hard fact (260 questions, 5 exams); the trainer's question window; 1 screen; object
- practice (app-frame): question navigator beside the open question with every option explained and its
  source; 1 screen; object
- exams: the five exams as ruled rows (code, track, level, who it is for, fee, practice link); 1 screen; table
- statement (word-highlight): every question written from public documentation; 1 screen; type
- guide (bento): study guide in 18 languages, PDF/EPUB, Anki decks, the CCAR-F practical test; real icons;
  quote from the GitHub issue merged as the last element; 1 screen; icons
- pricing (pricing-two, iris-opens): Free vs Premium $29 once; 1 screen; table
- faq: seven answers open in full; 2 screens
- footer.closing: close-type + footer-statement + language list + legal row; 1 screen

## Steps

- [x] Arm the gate, read the five references, deal
- [x] Write the English copy (copy-lint clean)
- [x] Copy the kit into /assets and build the template
- [x] Checker, layout check, perf, gate at 1440/1024/820/768/390
- [x] Translate the new dictionary into 17 languages, rebuild, run the site tests
- [x] Shared look on the trainer, blog, legal pages and 404 (site.css)
- [x] Report

## Review (2026-12-23)

- GATE: PASS (round 2 of 3, no waivers). After it, only right-to-left arrow CSS changed; the quick checker on the final English page: 0 FAIL at 1440 and 390, 0 at 320; copy-lint 0 FAIL, 0 WARN (646 words).
- Layout check (check.mjs) at 1440x900, 1024x768, 820x1180, 768x1024, 390x844: no findings. Perf: 0 FAIL, 4 WARN (one favicon not lazy, two images larger than shown).
- 17 translations rewritten from the new en.json (old translations kept where the English is unchanged); build-home --check and build-nav-lang --check pass.
- Tests updated for the new markup (home-i18n, nav-lang, pages, responsive, journeys, practice); full Playwright suite: 519 passed.
- Shared look: Epilogue and JetBrains Mono on every page (the legal pages now load them; the trainer moved to the warm palette and its CSP allows fonts.googleapis.com and fonts.gstatic.com).
- Removed from the home page: the quote from issue 51 and the stats strip; the FAQ is 5 questions (format, registration, first exam, free, cost).
- Not committed, not deployed.


## Итог 24 декабря 2026

Сайт 65e02d9 и гайд 1c5fc9d запушены, сайт выложен. CI: UI tests, проверки гайда, PDF, EPUB и релиз книг зелёные. Локально 612/612 тестов сайта. Осталось: №48 (шрифты, нужно разрешение на загрузку), №44, №30 и пункты В/Г.


## Итог 24.12 (второй заход)
- Блок «откуда вопросы» убран со всего сайта (тренажёр 18 языков, about, terms, блог, exams.json).
- Item format CCAO-F/CCDV-F/CCAR-P/CCDV-P приведён к официальным гайдам (сайт и guide repo).
- Попутно: в тренажёре на ru нижняя панель больше не даёт горизонтальный скролл.
- Открыто: 30 (решение), 42/52 (домен), 62, 63 (лист «Страницы»), статья о дампах (юрист), рецензия 53, вычитка переводов носителями.

## Третий заход (24.12, вечер)
- [x] Меню на 320 px: слова не рвутся ни в одном из 18 языков, всё в одну строку (site.css, ≤360px)
- [x] 62 Пояснения учебника: все 17 переводов сверены с guide_en (213 заголовков и 130 блоков кода везде)
- [x] 63 Апрельские посты: 5 слиты с редиректами (boris, product-suite, advanced-workflows, prompt-engineering, token-usage), 6 обновлены, даты published_time исправлены; разбор в scratchpad/april-posts.md
- [x] 53 Независимая проверка: 60/60 ответов совпали; 15 поправлено, 217 заменён; валидатор 0 ошибок. Дальше — живой рецензент
- [x] 44 Проверка переводов вопросов: ru 39, es 34, pt-br 27, ja 20, zh 20 вопросов поправлено; вопросы для носителя собраны
- [x] Черновики писем 10, 11, 12, 35, 43, 54: tasks/outreach-drafts.md (ничего не отправлено)
- [x] Снаружи: HSTS нет (№39 в силе); домен у Cloudflare до 24.03.2027, автопродление видно только в панели (№40); №6 — только панель

## Итог 24.12, вечер (выкачено)
- Гайд a06d19a (17 переводов), a0893e7 (Discussions в README); сайт 03c374c (посты апреля, меню), a124fcf (статья №10).
- №38 Discussions включены. №30 решено: возврат остаётся 10 дней. №10 статья выложена: /blog/free-claude-certification-exam-global-premier.html.
- Открыто: №42/51/52 домен, №2/№4 юрист, №6/39/40 Cloudflare, письма 11/12/35/43/54 (черновики в tasks/outreach-drafts.md), рецензент 53, носители для переводов, метрики 19.01.2027.
