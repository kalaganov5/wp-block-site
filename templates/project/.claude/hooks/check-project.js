#!/usr/bin/env node
/*
 * Хуки SessionStart и Stop: npm run check в конце ответа, если агент что-то менял.
 *
 *   SessionStart (аргумент baseline) — запоминает отпечаток файлов проекта;
 *   Stop — сравнивает отпечаток; файлы изменились — запускает npm run check. Красный — агент получает конец
 *   вывода и обязан исправить ошибки до того, как закончит ответ.
 *
 * Отпечаток — число файлов и время последнего изменения, а не git: правка ещё не закоммичена, а новый файл
 * может быть не добавлен в git. Ответ без правок (вопрос, чтение кода) проверку не запускает.
 */
const { spawnSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { stripVTControlCharacters } = require('node:util');
const { ROOT, readInput } = require('./lib/hook-input');

const IGNORED = new Set([
  '.git',
  'node_modules',
  'vendor',
  'local-data',
  'seo-report',
  'seo-gate-report',
  'test-results',
]);
const OUTPUT_TAIL = 60;
const projectId = crypto.createHash('md5').update(ROOT).digest('hex');
const STATE_FILE = path.join(os.tmpdir(), `acme-check-${projectId}.txt`);

/** Число файлов и самое позднее время изменения в папке (без установленных инструментов и отчётов). */
function scan(dir, total) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORED.has(entry.name)) {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      scan(full, total);
    } else {
      total.count++;
      total.latest = Math.max(total.latest, fs.statSync(full).mtimeMs);
    }
  }
  return total;
}

function fingerprint() {
  const total = scan(ROOT, { count: 0, latest: 0 });
  return `${total.count}:${Math.round(total.latest)}`;
}

function runCheck() {
  const result = spawnSync(process.execPath, ['wordpress/tools/check.js'], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 280000,
  });
  const output = stripVTControlCharacters(`${result.stdout || ''}${result.stderr || ''}`);
  return { isGreen: result.status === 0, output };
}

function main() {
  const isBaseline = process.argv.includes('baseline');
  // Агент уже исправляет ошибки после прошлого запуска этого хука: второй круг не нужен.
  if (readInput().stop_hook_active) {
    return;
  }
  const saved = fs.existsSync(STATE_FILE) ? fs.readFileSync(STATE_FILE, 'utf8') : '';
  if (isBaseline || !saved) {
    fs.writeFileSync(STATE_FILE, fingerprint());
    return;
  }
  if (saved === fingerprint()) {
    return;
  }
  const { isGreen, output } = runCheck();
  if (!isGreen) {
    const tail = output.trim().split('\n').slice(-OUTPUT_TAIL).join('\n');
    console.error(`npm run check не прошёл. Исправьте до конца ответа:\n\n${tail}`);
    process.exit(2);
  }
  // Проверка пересобирает сгенерированные файлы — отпечаток снимается после неё.
  fs.writeFileSync(STATE_FILE, fingerprint());
}

main();
