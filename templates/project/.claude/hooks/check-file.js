#!/usr/bin/env node
/*
 * Хук PostToolUse (Edit, Write, MultiEdit): быстрые проверки одного изменённого файла.
 *
 * Те же инструменты, что в npm run check, но только для этого файла — ошибку агент видит сразу после
 * правки и исправляет её, пока помнит, что менял. Полный npm run check запускает хук Stop (check-project.js).
 *
 *   .js                    ESLint (ошибки и пределы размера) + Prettier
 *   .css темы              Stylelint + Prettier
 *   .json, .yml            Prettier
 *   .php                   php -l + PHPCS; PHP темы — ещё граница темы и плагина
 *   .sh                    shellcheck
 *   project/content/*.js   сборщик контента: он же проверяет SEO-поля (пустые, длинные, повторы)
 *
 * Инструмента нет (не выполнен npm install или composer install) — проверка пропускается молча:
 * её всё равно выполнит npm run check в конце ответа и в CI.
 */
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { stripVTControlCharacters } = require('node:util');
const { ROOT, readInput, changedFile } = require('./lib/hook-input');

const SKIPPED_DIRS = /^(node_modules|vendor|local-data|seo-report|seo-gate-report)\//;
const OUTPUT_TAIL = 40;

const nodeTool = (bin, args) => [process.execPath, [path.join(ROOT, 'node_modules', bin), ...args]];
const prettier = (file) => nodeTool('prettier/bin/prettier.cjs', ['--check', file]);
const phpcs = (file) => ['php', [path.join(ROOT, 'vendor', 'bin', 'phpcs'), '-q', file]];

const isThemeFile = (file) => file.startsWith('wordpress/acme/');

/** Какой файл → какие проверки. Проверка: [название, программа, аргументы]. */
const RULES = [
  [
    (file) => file.endsWith('.js'),
    (file) => [
      ['ESLint', ...nodeTool('eslint/bin/eslint.js', [file])],
      ['Prettier', ...prettier(file)],
    ],
  ],
  [
    (file) => file.endsWith('.css') && isThemeFile(file),
    (file) => [
      ['Stylelint', ...nodeTool('stylelint/bin/stylelint.mjs', [file])],
      ['Prettier', ...prettier(file)],
    ],
  ],
  [(file) => /\.(json|ya?ml)$/.test(file), (file) => [['Prettier', ...prettier(file)]]],
  [
    (file) => file.endsWith('.php'),
    (file) => [
      ['php -l', 'php', ['-l', file]],
      ['PHPCS', ...phpcs(file)],
    ],
  ],
  [
    (file) => file.endsWith('.php') && isThemeFile(file),
    () => [['Граница темы и плагина', process.execPath, ['wordpress/tools/check.js', 'boundary']]],
  ],
  [
    (file) => file.endsWith('.sh'),
    (file) => [['shellcheck', 'shellcheck', ['-x', '-S', 'warning', file]]],
  ],
  [
    (file) => file.startsWith('project/content/'),
    () => [['Сборщик контента', process.execPath, ['wordpress/tools/build-content.js']]],
  ],
];

const checksFor = (file) =>
  RULES.filter(([matches]) => matches(file)).flatMap(([, make]) => make(file));

/** Инструмент установлен: файл из node_modules/vendor есть, программа (php, shellcheck) запускается. */
function isAvailable(command, args) {
  const local = args.find((arg) => arg.includes('node_modules') || arg.includes('vendor'));
  if (local) {
    return fs.existsSync(local) && (command !== 'php' || hasCommand('php'));
  }
  return command === process.execPath || hasCommand(command);
}

function hasCommand(command) {
  return spawnSync(command, ['--version'], { stdio: 'ignore' }).status === 0;
}

function runCheck([title, command, args]) {
  if (!isAvailable(command, args)) {
    return null;
  }
  const result = spawnSync(command, args, { cwd: ROOT, encoding: 'utf8', timeout: 100000 });
  if (result.status === 0) {
    return null;
  }
  const output = stripVTControlCharacters(`${result.stdout || ''}${result.stderr || ''}`)
    .trim()
    .split('\n');
  return `${title}:\n${output.slice(-OUTPUT_TAIL).join('\n')}`;
}

function main() {
  const file = changedFile(readInput());
  if (!file || SKIPPED_DIRS.test(file) || !fs.existsSync(path.join(ROOT, file))) {
    return;
  }
  const problems = checksFor(file).map(runCheck).filter(Boolean);
  if (problems.length) {
    // Код 2: Claude Code показывает stderr агенту, и тот исправляет ошибку в этом же ответе.
    console.error(`Проверка ${file} не прошла. Исправьте:\n\n${problems.join('\n\n')}`);
    process.exit(2);
  }
}

main();
