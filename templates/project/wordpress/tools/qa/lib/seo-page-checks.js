/*
 * Дополнительные проверки страницы для сводки SEO-обхода: уровни заголовков, язык документа, превью ссылки
 * (og:image и twitter:card). Чистые функции над записями обхода; разделы печатает lib/seo-summary.js.
 * Это предупреждения: они не ломают индексацию, решение по ним принимает человек. Битая картинка превью —
 * ошибка гейта (lib/seo-gate-rules.js), потому что это ссылка на несуществующий файл.
 *
 * Тесты — wordpress/tools/tests/seo-gate.test.js.
 */
const PREVIEW_WIDTH = 1200;
// 1200×630 — соотношение 1,91:1, которое соцсети и мессенджеры показывают без обрезки.
const PREVIEW_RATIO = 1200 / 630;
const MODERN_FORMAT = /image\/(webp|avif)|\.(webp|avif)(\?|$)/i;

const formatUrl = (page) => page.url;
const hasImage = (page) => Boolean(page.og && page.og.image);

/** Первый пропуск уровня заголовка: [был, стал] (h2 → h4 — [2, 4]) или null. Вверх (h4 → h2) — можно. */
function firstHeadingSkip(levels = []) {
  for (let i = 1; i < levels.length; i++) {
    if (levels[i] > levels[i - 1] + 1) return [levels[i - 1], levels[i]];
  }
  return null;
}

/** Картинка превью проверена и не открывается или это не картинка. Не проверялась — не ошибка. */
function isBrokenPreviewImage(og) {
  if (!og || !og.image || og.imageStatus === undefined) return false;
  return og.imageStatus !== 200 || !/^image\//.test(og.imageType || '');
}

// WebP и AVIF показывают не все мессенджеры: превью ссылки выходит без картинки.
const isModernFormatPreview = (og) =>
  MODERN_FORMAT.test(og.imageType || '') || MODERN_FORMAT.test(og.image);

/** Размер известен (og:image:width/height) и это не 1200×630: мелкая картинка или обрезка в превью. */
function hasWrongPreviewSize(og) {
  const width = Number(og.imageWidth);
  const height = Number(og.imageHeight);
  if (!width || !height) return false;
  return width < PREVIEW_WIDTH || Math.abs(width / height - PREVIEW_RATIO) > 0.05;
}

/** twitter:card не совпадает с картинкой: большая карточка без картинки или маленькая при картинке. */
function twitterCardProblem(page) {
  if (page.twitter === 'summary_large_image' && !hasImage(page)) {
    return 'summary_large_image без og:image';
  }
  if (page.twitter === 'summary' && hasImage(page)) return 'картинка есть, а карточка summary';
  return '';
}

function previewSections(indexable, section) {
  const withImage = indexable.filter(hasImage);
  return [
    section(
      'og:image в WebP или AVIF',
      withImage.filter((page) => isModernFormatPreview(page.og)),
      (page) => `${page.url} → ${page.og.image}`,
    ),
    section(
      'og:image не 1200×630',
      withImage.filter((page) => hasWrongPreviewSize(page.og)),
      (page) => `${page.og.imageWidth}×${page.og.imageHeight}: ${page.url}`,
    ),
    section(
      'twitter:card не совпадает с картинкой',
      indexable.filter(twitterCardProblem),
      (page) => `${page.url}: ${twitterCardProblem(page)}`,
    ),
  ];
}

/** Разделы сводки. section — функция раздела из lib/seo-summary.js (заголовок, находки, формат строки). */
function pageCheckSections({ responding, indexable }, section) {
  return [
    section(
      'Пропущен уровень заголовка',
      indexable.filter((page) => firstHeadingSkip(page.headingLevels)),
      (page) => `${page.url}: h${firstHeadingSkip(page.headingLevels).join(' → h')}`,
    ),
    section(
      'Нет lang у <html>',
      responding.filter((page) => !page.lang),
      formatUrl,
    ),
    ...previewSections(indexable, section),
  ];
}

module.exports = {
  pageCheckSections,
  firstHeadingSkip,
  isBrokenPreviewImage,
  isModernFormatPreview,
  hasWrongPreviewSize,
  twitterCardProblem,
};
