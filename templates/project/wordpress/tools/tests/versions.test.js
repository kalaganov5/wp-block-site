// Тесты правил версии сайта (wordpress/tools/lib/versions.js): глава 16 скилла wp-block-site, ADR-0001.
// Запуск: node --test wordpress/tools/tests/*.test.js. Названия тестов — требования на языке команды.
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  compareVersions,
  findVersionProblems,
  nextVersion,
  releaseChangelog,
  releasedVersions,
} = require('../lib/versions');

const HEAD = '# Changelog\n\nKeep a Changelog.\n\n';
const RELEASED = '## [1.2.0] - 2026-11-01\n\n### Added\n\n- Price table.\n';
const changelog = (unreleased = '') => `${HEAD}## [Unreleased]\n\n${unreleased}${RELEASED}`;

// Одна и та же версия во всех трёх местах кода; overrides меняют одно место.
const code = (theme = '1.2.0', header = '1.2.0', constant = '1.2.0') => [
  { name: 'style.css темы', version: theme },
  { name: 'шапка acme-core.php', version: header },
  { name: 'ACME_CORE_VERSION', version: constant },
];

test('версия в коде равна последнему выпуску — расхождений нет', () => {
  assert.deepEqual(findVersionProblems(code(), changelog()), []);
});

test('до первого выпуска сверяется только версия в коде', () => {
  const draft = `${HEAD}## [Unreleased]\n\n### Added\n\n- Site scaffold.\n`;
  assert.deepEqual(findVersionProblems(code('0.1.0', '0.1.0', '0.1.0'), draft), []);
});

test('у темы и плагина разная версия — ошибка называет все места', () => {
  const [problem] = findVersionProblems(code('1.2.0', '1.3.0'), changelog());
  assert.match(
    problem,
    /style\.css темы — 1\.2\.0, шапка acme-core\.php — 1\.3\.0, ACME_CORE_VERSION/,
  );
});

test('версию подняли руками, без выпуска в CHANGELOG — ошибка', () => {
  const [problem] = findVersionProblems(code('1.3.0', '1.3.0', '1.3.0'), changelog());
  assert.match(problem, /последний выпуск в CHANGELOG\.md — 1\.2\.0/);
});

test('версия не в формате X.Y.Z — ошибка', () => {
  const [problem] = findVersionProblems(code('1.2', '1.2', '1.2'), changelog());
  assert.match(problem, /не в формате X\.Y\.Z/);
});

test('без раздела [Unreleased] — ошибка: новым записям некуда лечь', () => {
  const [problem] = findVersionProblems(code(), `${HEAD}${RELEASED}`);
  assert.match(problem, /нет раздела «## \[Unreleased\]»/);
});

test('файл с переводами строк Windows читается так же', () => {
  const windows = changelog().replace(/\n/g, '\r\n');
  assert.deepEqual(findVersionProblems(code(), windows), []);
  assert.deepEqual(releasedVersions(windows), [{ version: '1.2.0', date: '2026-11-01' }]);
});

test('patch, minor и major поднимают свою часть версии и обнуляют младшие', () => {
  assert.equal(nextVersion('1.4.2', 'patch'), '1.4.3');
  assert.equal(nextVersion('1.4.2', 'minor'), '1.5.0');
  assert.equal(nextVersion('1.4.2', 'major'), '2.0.0');
  assert.equal(nextVersion('0.3.0', '1.0.0'), '1.0.0');
  assert.throws(() => nextVersion('1.4.2', 'big'), /patch, minor, major/);
});

test('версии сравниваются по числам, а не как строки', () => {
  assert.ok(compareVersions('1.10.0', '1.9.0') > 0);
  assert.equal(compareVersions('2.0.0', '2.0.0'), 0);
});

test('выпуск переносит записи [Unreleased] под новую версию и оставляет [Unreleased] пустым', () => {
  const result = releaseChangelog(
    changelog('### Fixed\n\n- Menu on phones.\n\n'),
    '1.2.1',
    '2026-12-15',
  );
  assert.equal(
    result,
    `${HEAD}## [Unreleased]\n\n## [1.2.1] - 2026-12-15\n\n### Fixed\n\n- Menu on phones.\n\n${RELEASED}`,
  );
  assert.equal(releasedVersions(result)[0].version, '1.2.1');
});

test('выпуск без записей в [Unreleased] запрещён: в версии должно быть что-то новое', () => {
  assert.throws(() => releaseChangelog(changelog(), '1.2.1', '2026-12-15'), /выпускать нечего/);
});

test('выпуск с версией не новее последней запрещён', () => {
  const notes = '### Fixed\n\n- Typo.\n\n';
  assert.throws(() => releaseChangelog(changelog(notes), '1.2.0', '2026-12-15'), /не новее/);
});
