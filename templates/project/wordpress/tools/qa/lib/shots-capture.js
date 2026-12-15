/*
 * Снимки страниц для shots.js: какие страницы и ширины снимать и как сделать снимок повторяемым.
 *
 * Повторяемость важнее скорости: если два прогона без правок дают разные картинки, сравнение бесполезно.
 * Поэтому анимации и переходы выключены, окно cookie не показывается, ленивые картинки и шрифты
 * догружаются до снимка.
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const DEFAULT_WIDTHS = '320,375,768,1280,1920';
const SCHEMES = ['light', 'dark'];

// Стиль на время снимка: анимация, переход и мигающий курсор дают разные кадры при каждом прогоне.
const FREEZE_CSS =
  '*,*::before,*::after{animation:none!important;transition:none!important;' +
  'caret-color:transparent!important}';

/** Страницы: QA_PAGES через запятую или список проверки после деплоя wordpress/deploy/pages.txt. */
function listPages() {
  if (process.env.QA_PAGES) {
    return process.env.QA_PAGES.split(',').map((page) => page.trim());
  }
  const source = fs.readFileSync(path.join(ROOT, 'wordpress/deploy/pages.txt'), 'utf8');
  return source
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'));
}

const listWidths = () => (process.env.QA_WIDTHS || DEFAULT_WIDTHS).split(',').map(Number);

/** Все снимки прогона: страница × ширина × схема (светлая и тёмная — как в системе посетителя). */
function listShots() {
  const shots = [];
  for (const page of listPages()) {
    for (const width of listWidths()) {
      SCHEMES.forEach((scheme) => shots.push({ page, width, scheme }));
    }
  }
  return shots;
}

/** Имя файла снимка: «/about/» на 375 в тёмной схеме → about-375-dark.png, главная — home. */
function shotName(shot) {
  const slug = shot.page.replace(/^\/|\/$/g, '').replace(/[^a-z0-9]+/gi, '-') || 'home';
  return `${slug}-${shot.width}-${shot.scheme}.png`;
}

// Выполняется до скриптов страницы: согласие на cookie уже сохранено (как в crawl.js), окно согласия
// не закрывает часть страницы и не попадает в снимок.
function saveCookieConsent() {
  // Запись в том же виде, в каком её сохраняет сайт; «v» — версия формата согласия.
  const consent = Object.fromEntries([
    ['v', 1],
    ['necessary', true],
    ['analytics', false],
    ['marketing', false],
    // Время сохранения — сейчас: согласие старше года сайт считает просроченным и снова показывает окно.
    ['ts', Date.now()],
  ]);
  try {
    localStorage.setItem('acme-consent', JSON.stringify(consent));
  } catch {
    // localStorage недоступен — снимок будет с окном согласия, но тоже одинаковым.
  }
}

// Выполняется в странице: прокрутка до конца загружает картинки с loading="lazy", затем ждём шрифты
// и картинки — иначе на одном прогоне картинка есть, на другом ещё нет.
async function loadEverything() {
  for (let top = 0; top < document.body.scrollHeight; top += innerHeight) {
    scrollTo(0, top);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  scrollTo(0, 0);
  await document.fonts.ready;
  const pending = [...document.images].filter((image) => !image.complete);
  const loaded = pending.map(
    (image) => new Promise((resolve) => (image.onload = image.onerror = resolve)),
  );
  // Не дольше 5 секунд: битая картинка без события не должна вешать весь прогон.
  await Promise.race([Promise.all(loaded), new Promise((resolve) => setTimeout(resolve, 5000))]);
}

// Выполняется в странице: элементы, которые вылезают за экран (та же логика, что в crawl.js).
function findOverflow(viewportWidth) {
  const rightLimit = viewportWidth + 1;
  const isClipped = (element) => {
    for (let parent = element.parentElement; parent !== document.body;) {
      const ownsScroll = /auto|scroll|hidden|clip/.test(getComputedStyle(parent).overflowX);
      if (ownsScroll && parent.getBoundingClientRect().right <= rightLimit) return true;
      parent = parent.parentElement;
    }
    return false;
  };
  return [...document.querySelectorAll('body *')]
    .filter((element) => {
      const rect = element.getBoundingClientRect();
      if (!rect.width || getComputedStyle(element).position === 'fixed') return false;
      return rect.right > rightLimit && !isClipped(element);
    })
    .slice(0, 3)
    .map((element) => `${element.tagName}.${String(element.className).split(' ')[0]}`);
}

/** Снимок одной страницы целиком; возвращает PNG и список вылезающих элементов. */
async function captureShot(browser, base, shot) {
  const context = await browser.newContext({
    viewport: { width: shot.width, height: 900 },
    colorScheme: shot.scheme,
    reducedMotion: 'reduce',
  });
  await context.addInitScript(saveCookieConsent);
  const page = await context.newPage();
  const response = await page.goto(base + shot.page, { waitUntil: 'load' });
  await page.addStyleTag({ content: FREEZE_CSS });
  await page.evaluate(loadEverything);
  const overflow = await page.evaluate(findOverflow, shot.width);
  const png = await page.screenshot({ fullPage: true, animations: 'disabled' });
  await context.close();
  return { png, overflow, status: response ? response.status() : 0 };
}

module.exports = { listShots, shotName, captureShot };
