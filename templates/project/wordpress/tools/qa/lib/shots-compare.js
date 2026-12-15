/*
 * Сравнение двух снимков для shots.js — внутри браузера, на canvas.
 *
 * Браузер уже есть (Playwright), а canvas умеет читать пиксели PNG: так сравнение работает без отдельных
 * библиотек (pixelmatch, pngjs) и без новых зависимостей в package.json.
 *
 * Функции ниже до compareShots выполняются в странице: installCompare() кладёт их туда текстом,
 * поэтому они не обращаются ни к чему из Node.
 */

// Разница канала (0–255), ниже которой пиксель считается тем же: сглаживание шрифта даёт мелкий шум.
const CHANNEL_THRESHOLD = 24;

function loadImage(source) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = source;
  });
}

// Пиксели картинки на холсте общего размера: часть, которой у снимка нет, — прозрачная, то есть
// отличается от любой видимой. Так снимок другой высоты считается изменённым, а не падает.
function readPixels(image, size) {
  const canvas = new OffscreenCanvas(size.width, size.height);
  const context = canvas.getContext('2d');
  context.drawImage(image, 0, 0);
  return context.getImageData(0, 0, size.width, size.height).data;
}

// Наибольшая разница по каналам RGBA одного пикселя.
function pixelDelta(first, second, i) {
  let delta = 0;
  for (let channel = 0; channel < 4; channel++) {
    delta = Math.max(delta, Math.abs(first[i + channel] - second[i + channel]));
  }
  return delta;
}

// Картинка разницы: эталон бледно-серым (видно, где на странице изменение), изменённое — красным.
function paintDiff([first, second], size, threshold) {
  const output = new ImageData(size.width, size.height);
  let changed = 0;
  for (let i = 0; i < first.length; i += 4) {
    const isChanged = pixelDelta(first, second, i) > threshold;
    changed += isChanged ? 1 : 0;
    const faded = 255 - (255 - (first[i] + first[i + 1] + first[i + 2]) / 3) / 4;
    output.data.set(isChanged ? [230, 0, 0, 255] : [faded, faded, faded, 255], i);
  }
  return { output, changed };
}

async function encodePng(imageData) {
  const canvas = new OffscreenCanvas(imageData.width, imageData.height);
  canvas.getContext('2d').putImageData(imageData, 0, 0);
  const bytes = new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer());
  let binary = '';
  bytes.forEach((byte) => (binary += String.fromCharCode(byte)));
  return btoa(binary);
}

async function diffShots({ baseline, current, threshold }) {
  const [before, after] = await Promise.all([loadImage(baseline), loadImage(current)]);
  const size = {
    width: Math.max(before.width, after.width),
    height: Math.max(before.height, after.height),
  };
  const pixels = [readPixels(before, size), readPixels(after, size)];
  const { output, changed } = paintDiff(pixels, size, threshold);
  return { ratio: changed / (size.width * size.height), diff: await encodePng(output) };
}

const PAGE_FUNCTIONS = [loadImage, readPixels, pixelDelta, paintDiff, encodePng, diffShots];

/** Кладёт функции сравнения в пустую страницу; вызывать один раз перед compareShots. */
async function installCompare(page) {
  const source = PAGE_FUNCTIONS.map(String).join('\n');
  await page.setContent(`<script>${source}\nwindow.diffShots = diffShots;</script>`);
}

/** Сравнивает два PNG (Buffer); ratio — доля изменённых пикселей, diff — PNG разницы (Buffer). */
async function compareShots(page, baseline, current) {
  const toDataUrl = (png) => `data:image/png;base64,${png.toString('base64')}`;
  const input = {
    baseline: toDataUrl(baseline),
    current: toDataUrl(current),
    threshold: CHANNEL_THRESHOLD,
  };
  const result = await page.evaluate((args) => window.diffShots(args), input);
  return { ratio: result.ratio, diff: Buffer.from(result.diff, 'base64') };
}

module.exports = { installCompare, compareShots };
