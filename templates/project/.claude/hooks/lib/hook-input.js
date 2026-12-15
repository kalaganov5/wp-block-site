/*
 * Вход хука Claude Code: JSON из stdin и путь изменённого файла относительно корня проекта.
 *
 * Хуки лежат в .claude/hooks/, поэтому корень проекта — на две папки выше, а не текущая папка:
 * Claude Code может запустить хук из любой папки проекта.
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..', '..');

/** Данные события; пустой или битый ввод — пустой объект, чтобы хук не падал сам. */
function readInput() {
  try {
    return JSON.parse(fs.readFileSync(0, 'utf8') || '{}');
  } catch {
    return {};
  }
}

/** Путь файла из Edit/Write/MultiEdit относительно корня с прямыми слешами; файл вне проекта — null. */
function changedFile(input) {
  const filePath = input.tool_input?.file_path || input.tool_response?.filePath;
  if (!filePath) {
    return null;
  }
  const relative = path.relative(ROOT, path.resolve(ROOT, filePath)).split(path.sep).join('/');
  return relative.startsWith('..') ? null : relative;
}

module.exports = { ROOT, readInput, changedFile };
