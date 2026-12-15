#!/usr/bin/env node
/*
 * Выпуск версии сайта: записи из раздела [Unreleased] файла CHANGELOG.md становятся выпуском, и та же
 * версия записывается в тему и плагин (style.css, шапка и константа acme-core.php).
 *
 *   npm run release -- patch            исправления: 1.4.2 → 1.4.3
 *   npm run release -- minor            новые страницы, блоки, функции: 1.4.2 → 1.5.0
 *   npm run release -- major            меняются адреса или устройство контента: 1.4.2 → 2.0.0
 *   npm run release -- 1.0.0            явная версия (1.0.0 — запуск боевого сайта)
 *   npm run release -- minor --date=2026-12-15
 *
 * Скрипт ничего не коммитит и не выкладывает: он меняет файлы и печатает, что сделать дальше.
 * Зачем выпуск перед боевым деплоем и как выбрать версию — скилл wp-block-site, глава 16.
 */
const fs = require('node:fs');
const path = require('node:path');
const versions = require('./lib/versions');

const ROOT = path.resolve(__dirname, '..', '..');

function fail(message) {
  console.error(`Ошибка: ${message}`);
  process.exit(1);
}

/** Сегодняшняя дата по часам компьютера: ГГГГ-ММ-ДД. */
function today() {
  const now = new Date();
  const pad = (number) => String(number).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function main() {
  const args = process.argv.slice(2);
  const wanted = args.find((arg) => !arg.startsWith('--'));
  const dateArg = args.find((arg) => arg.startsWith('--date='));
  const date = dateArg ? dateArg.slice('--date='.length) : today();
  if (!wanted) {
    fail('укажите patch, minor, major или версию X.Y.Z: npm run release -- minor');
  }
  const changelogPath = path.join(ROOT, versions.CHANGELOG);
  const changelog = fs.readFileSync(changelogPath, 'utf8');
  const codeVersions = versions.readCodeVersions(ROOT);
  const problems = versions.findVersionProblems(codeVersions, changelog);
  if (problems.length) {
    fail(`сначала исправьте версии (npm run check -- versions):\n- ${problems.join('\n- ')}`);
  }
  try {
    const version = versions.nextVersion(codeVersions[0].version, wanted);
    fs.writeFileSync(changelogPath, versions.releaseChangelog(changelog, version, date));
    versions.writeCodeVersion(ROOT, version);
    console.log(`Версия ${version} от ${date}: CHANGELOG.md, тема и плагин обновлены.

Дальше:
  npm run check
  git commit -am "chore(release): ${version}"
  git tag v${version} && git push && git push origin v${version}
  Actions → Деплой → main, production`);
  } catch (error) {
    fail(error.message);
  }
}

main();
