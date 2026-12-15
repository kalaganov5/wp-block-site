/*
 * Визуальное сравнение: снимки страниц до и после изменения и картинка разницы.
 *
 *   npm i playwright && npx playwright install chromium
 *   QA_BASE=http://localhost:8080 node wordpress/tools/qa/shots.js --update   эталон: qa-shots/baseline/
 *   QA_BASE=http://localhost:8080 node wordpress/tools/qa/shots.js            сравнить с эталоном
 *
 * Эталон снимают перед правкой, которая может задеть другие страницы (токены, base.css, общий блок),
 * сравнивают после. Страницы — wordpress/deploy/pages.txt или QA_PAGES («/,/about/»); ширины — QA_WIDTHS
 * (по умолчанию 320,375,768,1280,1920); каждая ширина — в светлой и тёмной схеме.
 *
 * Сравнение пишет qa-shots/current/ и qa-shots/diff/ (изменённое — красным) и печатает изменённые снимки.
 * Код выхода 1: снимок изменился больше QA_MAXDIFF процентов (по умолчанию 0.1), для снимка нет эталона,
 * страница ответила не 200 или элемент вылезает за экран. Изменение не всегда ошибка: если оно задумано —
 * проверьте картинки разницы и снимите новый эталон (--update).
 */
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { listShots, shotName, captureShot } = require('./lib/shots-capture');
const { installCompare, compareShots } = require('./lib/shots-compare');

const BASE = process.env.QA_BASE || 'http://localhost:8080';
const MAX_DIFF_PERCENT = Number(process.env.QA_MAXDIFF || 0.1);
const IS_UPDATE = process.argv.includes('--update');
const OUT = path.resolve(__dirname, '..', '..', '..', 'qa-shots');
const DIRS = { baseline: `${OUT}/baseline`, current: `${OUT}/current`, diff: `${OUT}/diff` };

const label = (shot) => `${shot.page} ${shot.width} ${shot.scheme}`;

/**
 * Папки прогона. current и diff очищаются: в них не должно остаться снимков прошлого прогона.
 * Эталон не очищается, а перезаписывается по файлу: --update с QA_PAGES обновляет только эти страницы.
 */
function prepareDirs() {
  [DIRS.current, DIRS.diff].forEach((dir) => fs.rmSync(dir, { recursive: true, force: true }));
  Object.values(DIRS).forEach((dir) => fs.mkdirSync(dir, { recursive: true }));
  return IS_UPDATE ? DIRS.baseline : DIRS.current;
}

/** Сравнение одного снимка с эталоном: строка отчёта или null, если отличий нет. */
async function compareWithBaseline(comparePage, name, png) {
  const baselineFile = path.join(DIRS.baseline, name);
  if (!fs.existsSync(baselineFile)) {
    return 'новый снимок, эталона нет';
  }
  const { ratio, diff } = await compareShots(comparePage, fs.readFileSync(baselineFile), png);
  const percent = ratio * 100;
  if (percent <= MAX_DIFF_PERCENT) {
    return null;
  }
  fs.writeFileSync(path.join(DIRS.diff, name), diff);
  return `изменено ${percent.toFixed(2)}% → qa-shots/diff/${name}`;
}

/** Проблемы самой страницы, не зависящие от эталона: ответ не 200, элементы за краем экрана. */
function pageProblems(captured) {
  const problems = [];
  if (captured.status !== 200) {
    problems.push(`ответ ${captured.status}`);
  }
  if (captured.overflow.length) {
    problems.push(`вылезает за экран: ${captured.overflow.join(', ')}`);
  }
  return problems;
}

// run — общее для всех снимков прогона: браузер, страница сравнения, папка для снимков.
async function processShot(run, shot) {
  const name = shotName(shot);
  const captured = await captureShot(run.browser, BASE, shot);
  fs.writeFileSync(path.join(run.target, name), captured.png);
  const problems = pageProblems(captured);
  if (!IS_UPDATE) {
    const change = await compareWithBaseline(run.comparePage, name, captured.png);
    if (change) problems.push(change);
  }
  return problems.map((problem) => `${label(shot)}: ${problem}`);
}

async function main() {
  if (!IS_UPDATE && !fs.existsSync(DIRS.baseline)) {
    console.log('Нет эталона: сначала node wordpress/tools/qa/shots.js --update');
    process.exit(1);
  }
  const target = prepareDirs();
  const shots = listShots();
  const browser = await chromium.launch();
  const run = { browser, target, comparePage: await browser.newPage() };
  await installCompare(run.comparePage);
  const report = [];
  for (const shot of shots) {
    report.push(...(await processShot(run, shot)));
  }
  await browser.close();
  console.log(
    `снимков: ${shots.length}${IS_UPDATE ? ' (эталон сохранён)' : ''}, проблем: ${report.length}`,
  );
  report.forEach((line) => console.log(line));
  process.exit(report.length ? 1 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
