/*
 * Версия сайта: проверка «versions» из tools/check.js и выпуск версии (tools/release.js).
 *
 * Зачем: версия темы и плагина видна в админке и в адресах CSS/JS (?ver=), а CHANGELOG.md говорит, что в
 * этой версии изменилось. Разойдутся — и по сайту уже не понять, какой код на нём работает и с какого
 * выпуска сломалось. Поэтому версия записана в трёх местах кода и в CHANGELOG.md и сверяется на каждом
 * коммите. Правила версий и журнала — docs/adr/0001, скилл wp-block-site, глава 16.
 *
 * Отдельно не запускается: const { checkVersions } = require('./lib/versions');
 */
const fs = require('node:fs');
const path = require('node:path');

// Где в коде записана версия: name — как место называется в сообщениях; у выражения первая группа — текст
// перед версией, вторая — сама версия.
const VERSION_PLACES = [
  { name: 'style.css темы', file: 'wordpress/acme/style.css', pattern: /^(Version:\s*)(\S+)/m },
  {
    name: 'шапка acme-core.php',
    file: 'wordpress/acme-core/acme-core.php',
    pattern: /^( \* Version:\s*)(\S+)/m,
  },
  {
    name: 'ACME_CORE_VERSION',
    file: 'wordpress/acme-core/acme-core.php',
    pattern: /(ACME_CORE_VERSION', ')([^']+)/,
  },
];
const CHANGELOG = 'CHANGELOG.md';
const UNRELEASED_HEADING = '## [Unreleased]';
const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;
// Заголовок выпуска: «## [1.2.0] - 2026-12-15» (Keep a Changelog).
const RELEASE_HEADING = /^## \[(\d+\.\d+\.\d+)\] - (\d{4}-\d{2}-\d{2})$/gm;

/** Текст без переводов строк Windows: файлы могли прийти из git на Windows с CRLF. */
const normalize = (text) => text.replace(/\r\n/g, '\n');

/** Выпуски из CHANGELOG.md в порядке файла (сверху — последний): [{ version, date }]. */
function releasedVersions(changelog) {
  return [...normalize(changelog).matchAll(RELEASE_HEADING)].map((match) => ({
    version: match[1],
    date: match[2],
  }));
}

/** Сравнение версий SemVer: отрицательное — left старше right, ноль — равны, положительное — left новее. */
function compareVersions(left, right) {
  const leftParts = SEMVER.exec(left).slice(1).map(Number);
  const rightParts = SEMVER.exec(right).slice(1).map(Number);
  const index = leftParts.findIndex((part, position) => part !== rightParts[position]);
  return index === -1 ? 0 : leftParts[index] - rightParts[index];
}

/** Ошибки в версиях кода: не найдена, не SemVer, в разных местах разная. */
function codeVersionProblems(codeVersions) {
  const problems = [];
  for (const { name, version } of codeVersions) {
    if (!version) {
      problems.push(`${name}: версия не найдена`);
    } else if (!SEMVER.test(version)) {
      problems.push(`${name}: версия «${version}» не в формате X.Y.Z`);
    }
  }
  const distinct = new Set(codeVersions.map(({ version }) => version));
  if (problems.length === 0 && distinct.size > 1) {
    const list = codeVersions.map(({ name, version }) => `${name} — ${version}`).join(', ');
    problems.push(`версия темы и плагина должна быть одна: ${list}`);
  }
  return problems;
}

/**
 * Все расхождения версий; пустой список — всё сходится.
 * Пока выпусков нет (сайт не запущен), сверяется только версия в разных местах кода.
 */
function findVersionProblems(codeVersions, changelog) {
  const problems = codeVersionProblems(codeVersions);
  if (!normalize(changelog).includes(`${UNRELEASED_HEADING}\n`)) {
    problems.push(
      `${CHANGELOG}: нет раздела «${UNRELEASED_HEADING}» — новые записи пишутся в него`,
    );
  }
  const [latest] = releasedVersions(changelog);
  const codeVersion = codeVersions[0] && codeVersions[0].version;
  if (problems.length === 0 && latest && latest.version !== codeVersion) {
    problems.push(
      `в коде версия ${codeVersion}, последний выпуск в ${CHANGELOG} — ${latest.version}. ` +
        'Версию меняет только npm run release',
    );
  }
  return problems;
}

/** Следующая версия: patch | minor | major от текущей или явная «X.Y.Z». */
function nextVersion(current, wanted) {
  if (SEMVER.test(wanted)) {
    return wanted;
  }
  const [major, minor, patch] = SEMVER.exec(current).slice(1).map(Number);
  const bumps = {
    major: `${major + 1}.0.0`,
    minor: `${major}.${minor + 1}.0`,
    patch: `${major}.${minor}.${patch + 1}`,
  };
  if (!bumps[wanted]) {
    throw new Error(`не понимаю «${wanted}»: нужно patch, minor, major или версия X.Y.Z`);
  }
  return bumps[wanted];
}

/** Переносит записи из [Unreleased] в новый выпуск; [Unreleased] остаётся пустым. */
function releaseChangelog(changelog, version, date) {
  const text = normalize(changelog);
  const start = text.indexOf(`${UNRELEASED_HEADING}\n`);
  if (start === -1) {
    throw new Error(`в ${CHANGELOG} нет раздела «${UNRELEASED_HEADING}»`);
  }
  const bodyStart = start + UNRELEASED_HEADING.length + 1;
  const nextHeading = text.indexOf('\n## [', bodyStart);
  const bodyEnd = nextHeading === -1 ? text.length : nextHeading + 1;
  const notes = text.slice(bodyStart, bodyEnd).trim();
  if (!notes) {
    throw new Error(`раздел «${UNRELEASED_HEADING}» пуст: выпускать нечего`);
  }
  const [latest] = releasedVersions(text);
  if (latest && compareVersions(version, latest.version) <= 0) {
    throw new Error(`версия ${version} не новее последнего выпуска ${latest.version}`);
  }
  const release = `${UNRELEASED_HEADING}\n\n## [${version}] - ${date}\n\n${notes}\n\n`;
  return text.slice(0, start) + release + text.slice(bodyEnd);
}

/** Версии из файлов проекта: [{ name, version }] в порядке VERSION_PLACES. */
function readCodeVersions(root) {
  return VERSION_PLACES.map(({ name, file, pattern }) => {
    const match = pattern.exec(fs.readFileSync(path.join(root, file), 'utf8'));
    return { name, version: match ? match[2] : '' };
  });
}

/** Записывает версию во все места кода. */
function writeCodeVersion(root, version) {
  for (const { file, pattern } of VERSION_PLACES) {
    const filePath = path.join(root, file);
    const source = fs.readFileSync(filePath, 'utf8');
    fs.writeFileSync(
      filePath,
      source.replace(pattern, (match, prefix) => prefix + version),
    );
  }
}

/** Проверка для check.js: печатает расхождения, возвращает true, если всё сходится. */
function checkVersions(root) {
  const changelog = fs.readFileSync(path.join(root, CHANGELOG), 'utf8');
  const problems = findVersionProblems(readCodeVersions(root), changelog);
  for (const problem of problems) {
    console.log(problem);
  }
  return problems.length === 0;
}

module.exports = {
  CHANGELOG,
  checkVersions,
  compareVersions,
  findVersionProblems,
  nextVersion,
  readCodeVersions,
  releaseChangelog,
  releasedVersions,
  writeCodeVersion,
};
