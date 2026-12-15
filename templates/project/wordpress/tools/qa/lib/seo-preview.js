/*
 * Картинки превью ссылки (og:image): открывается ли файл и какой у него тип. Превью показывают мессенджеры
 * и соцсети; битая картинка или WebP, который часть мессенджеров не показывает, — ссылка без картинки.
 *
 * Каждый адрес картинки запрашивается один раз: обычно у всех страниц одна обложка сайта.
 * Отдельно не запускается — подключается из lib/seo-crawler.js.
 */
const { get } = require('./seo-http');

const hasPreviewImage = (page) => page.status === 200 && Boolean(page.og && page.og.image);

// HEAD — без скачивания файла. Не все серверы отвечают на HEAD: тогда тот же адрес запросом GET.
async function requestImage(url) {
  let response = await get(url, { method: 'HEAD', redirect: 'follow' });
  if (response.status === 405 || response.status === 501) {
    response = await get(url, { redirect: 'follow' });
  }
  const type = (response.headers['content-type'] || '').split(';')[0].trim();
  return { imageStatus: response.status, imageType: type };
}

function absoluteUrl(image, pageUrl) {
  try {
    return new URL(image, pageUrl).href;
  } catch {
    return '';
  }
}

/** Дописывает в page.og поля imageStatus (код ответа) и imageType (тип содержимого). */
async function inspectPreviewImages(pages) {
  const results = new Map();
  for (const page of pages.filter(hasPreviewImage)) {
    const url = absoluteUrl(page.og.image, page.final);
    if (!results.has(url)) {
      results.set(url, url ? await requestImage(url) : { imageStatus: 0, imageType: '' });
    }
    Object.assign(page.og, results.get(url));
  }
}

module.exports = { inspectPreviewImages };
