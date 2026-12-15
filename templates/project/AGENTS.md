# Acme Site — правила для ИИ-агентов

Общие правила для любого агента: Claude Code, Codex, Copilot, Cursor. Настройки и проверки, которые есть только
в Claude Code (хуки, субагенты, команды с подтверждением), — `CLAUDE.md`.

Сайт на WordPress: блочная тема `wordpress/acme/` (вид) + плагин данных `wordpress/acme-core/` (модель, импорт,
SEO, формы, аналитика, безопасность). Деплой — GitHub Actions по SSH (`wordpress/deploy/remote.sh`) или вручную
(`wordpress/deploy/manual.sh`). Документация владельца и разработчика — `wordpress/README.md`. Дела — `TODO.md`.

Перед задачей прочитай `docs/principles.md` (принципы разработки) и `docs/adr/README.md` (принятые решения).
Источники истины: поведение — бриф и `wordpress/README.md`, принятые решения — `docs/adr/` (приоритет над
брифом и README), имена — словарь `docs/glossary.md`, история версий — `CHANGELOG.md`, внешний вид — макет.

## Где что

| Что | Где |
|---|---|
| Цвета, шрифты, отступы | `wordpress/acme/assets/css/tokens.css` (+ палитра и пресеты `theme.json`) |
| Общий вид | `wordpress/acme/assets/css/{base,core-blocks,components}.css` |
| Вид одного блока | `wordpress/acme/blocks/<блок>/style.css` |
| Поправки редактора | `wordpress/acme/assets/css/editor.css` (на холсте ничто не плавает и не прилипает) |
| Интерактив | `wordpress/acme/assets/js/site.js` (`init(root)` + `once()`, работает и в редакторе) |
| Разметка блока | `wordpress/acme/blocks/<блок>/render.php` + `block.json` (панель строится сама по атрибутам) |
| Шаблоны | `wordpress/acme/templates/*.html` (здесь H1 — `core/post-title`), части — `parts/` |
| Картинки | `acme_image()` в `wordpress/acme/inc/images.php` |
| Контент до запуска | `project/content/site.js` (страницы и SEO-поля) → `npm run build` → `content.json` |
| Подписи интерфейса | `project/content/strings.js` (сборщик пишет `inc/strings-data.php`) |
| Что тема может вызывать у плагина | `wordpress/acme-core/inc/api.php` — и только это |
| Типы записей и поля | `wordpress/acme-core/inc/post-types.php` → `acme_meta_schema()` |
| Настройки сайта | `wordpress/acme-core/inc/settings.php` |
| SEO, JSON-LD, robots, llms.txt | `wordpress/acme-core/inc/seo/` (по файлу на задачу; Rank Math — версиями `ACME_SEO_VERSION`) |
| Безопасность | `wordpress/acme-core/inc/security.php`, `wordpress/deploy/htaccess-*.conf` |
| Деплой | `wordpress/deploy/*.sh`, `.github/workflows/*.yml`; страницы для проверки — `wordpress/deploy/pages.txt` |
| Новый блок темы | `node wordpress/tools/new-block.js <имя> --title="…" --attrs=title,lead,items`; образец данных — `example` в `block.json` |
| Все блоки на одной странице (только локально) | `/components/` — `wp acme components` (`acme-core/inc/components*.php`) |
| Перенос чужой вёрстки | правило «чужой паттерн → core-блок или блок темы» (скилл wp-block-site, глава 14) |
| Принципы, решения, история | `docs/principles.md`, `docs/adr/` (индекс — `README.md`), `CHANGELOG.md`; выпуск — `npm run release` |

## Правила

- Код — только через git; контент — в админке. Не трогать боевой сайт напрямую (SSH, SQL).
- Не работать в `main`: ветка `claude/<тема>`, PR в `main`. Коммитить только по просьбе владельца.
- Сгенерированные файлы (`content.json`, `prices.php`, `strings-data.php`) не править руками — менять исходник и
  пересобирать.
- Новый блок — генератором; новое поле — строка в `acme_meta_schema()`; новая подпись — ключ в `strings.js` на
  всех языках и `acme_t('ключ')` в разметке. Никакого текста интерфейса прямо в PHP.
- В `default` атрибутов блока нет образцов текста: списки — `[]`, форма элемента — `itemShape`.
- Один H1 на странице — из шаблона. Текст, паттерны и блоки начинаются с H2.
- Весь вывод экранирован (`esc_html`, `esc_attr`, `esc_url`); префикс `acme_`/`acme-` у всего своего.
- Тема работает без плагина и вызывает только функции из `acme-core/inc/api.php`.
- Команды WP-CLI и импорт идемпотентны: создают только отсутствующее, перезапись — только флагом `--force`
  (на работающем сайте — `wp acme import --update=<ключ>` для выбранных записей, с согласия владельца).
- Не добавлять плагины, npm- и composer-зависимости в тему и плагин без согласования; внешних запросов из темы нет
  (шрифты, скрипты, стили — локально).
- Не запускать деплой production, `force_import`, откат без явного «да» владельца.

## Читаемый код

Полные правила — скилл wp-block-site, глава 15. Главное:

- Строка ≤ 120 символов (JS — 100), функция ≤ 40 строк, файл ≤ 250, вложенность ≤ 3, сложность ≤ 10. Проверяет
  линтер; обходить пределы комментариями `phpcs:ignore`/`eslint-disable` нельзя.
- Один файл — одна задача, имя по задаче. Папок и файлов `helpers`, `utils`, `common` нет.
- Имена английские и говорящие (`$contact`, а не `$c`), по словарю `docs/glossary.md`; булевы — `is_`/`has_`/`can_`.
- Комментарий объясняет **почему**, а не что. У каждого файла — шапка: за что он отвечает.
- Бизнес-правило — чистая функция с тестом в `wordpress/tools/tests/`; название теста — фраза-требование.

## Вопросы по ходу работы

Нет ответа в брифе, README или TODO — не решать молча. Спросить владельца так:

1. **Вопрос** — одной фразой.
2. **Варианты** — два-три реальных.
3. **Влияние** каждого: что затрагивает, объём, что потом трудно изменить (адреса страниц, данные в базе,
   разметка сохранённых блоков).
4. **Рекомендация** — какой вариант и почему.

Ответ владельца записать в `docs/adr/` (копия `0000-template.md` со следующим номером и строка в индексе
`docs/adr/README.md`); если он меняет то, как владелец работает с сайтом, — и в `wordpress/README.md`.

## Решения и история изменений

- **ADR** — для решения, которое трудно отменить или не понять из кода: адреса и структура страниц, тип записи
  или поле, новый плагин или сервис, разметка сохранённых блоков, отступление от правила скилла, поднятый
  бюджет веса. Список — `docs/adr/README.md`. Принятый ADR не переписывать: уточнение — раздел
  `## Дополнение от <дата>: <что>` в конце файла, новое решение — новый ADR, старый — «Заменено ADR-NNNN».
- **CHANGELOG.md** — каждое изменение, заметное владельцу или посетителю, — строка в `[Unreleased]` в том же
  коммите: по-английски, Keep a Changelog (`Added`, `Changed`, `Fixed`, `Removed`, `Security`), языком
  владельца, а не списком файлов, со ссылкой на ADR, если он есть. Рефакторинг, тесты и CI — без строки.
- **Версия** — одна у темы и плагина, равна последнему выпуску в `CHANGELOG.md` (проверка `versions`). Руками
  не менять: `npm run release -- patch|minor|major` перед деплоем на боевой — только по просьбе владельца.
  patch — исправления, minor — новые страницы, блоки, функции, major — сменились адреса или устройство
  контента. До запуска — `0.x`, запуск — `1.0.0`.

## Проверки перед коммитом

```bash
npm install && composer install       # один раз: инструменты проверки
npm run check                         # всё: синтаксис, оформление, пределы, PHPCS, граница, тесты, бюджет, версии
npm run format                        # починить оформление
docker compose up -d && docker compose logs -f setup                 # локальный сайт: http://localhost:8080
QA_BASE=http://localhost:8080 node wordpress/tools/qa/crawl.js 360    # обход: ошибки JS, горизонтальная прокрутка
QA_BASE=http://localhost:8080 QA_USER=admin QA_PASS=admin node wordpress/tools/qa/editor-usability.js
node wordpress/tools/qa/seo-gate.js http://localhost:8080             # SEO-гейт, как в CI
npm run shots -- --update && npm run shots                            # скриншоты: эталон до правки, сравнение после
```

Правка токенов, `base.css`, `components.css` или общего блока — до неё `npm run shots -- --update`, после —
`npm run shots`. Каждое изменение в `qa-shots/diff/` объяснить; незадуманное — исправить, задуманное — новый эталон.

Хук `.githooks/pre-commit` (подключается при `npm install`) запускает поиск секретов и `npm run check` сам.

## Коммиты

Conventional Commits по-английски: `feat(blocks): add price table`. Тело — пункты «что и почему», неочевидные
причины обязательно. Сгенерированные файлы — в том же коммите, что изменение исходника. README/TODO — обновить,
если меняется работа владельца. В том же коммите — строка `CHANGELOG.md` и ADR, если решение новое.
Выпуск — отдельный коммит `chore(release): X.Y.Z` и тег `vX.Y.Z`.
