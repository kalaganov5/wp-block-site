#!/usr/bin/env node
/*
 * Хук PreToolUse (Edit, Write, MultiEdit): правила проекта, которые агент не нарушит даже по ошибке.
 *
 *   сгенерированный файл       — запрет: правят исходник в project/content/ и пересобирают (npm run build);
 *   ключи ручного деплоя       — запрет: пароли и адреса сервера агент не читает и не пишет;
 *   принятый ADR               — вопрос владельцу: принятый ADR не переписывают, а дополняют или заменяют;
 *   выпущенный раздел журнала  — вопрос владельцу: выпущенная версия CHANGELOG.md не меняется;
 *   настройки агента .claude/  — вопрос владельцу: так агент не выключит свои же проверки.
 *
 * Правила и их причины — AGENTS.md (разделы «Правила» и «Решения и история изменений»).
 */
const fs = require('node:fs');
const path = require('node:path');
const { ROOT, readInput, changedFile } = require('./lib/hook-input');

const GENERATED = ['wordpress/acme-core/content/', 'wordpress/acme/inc/strings-data.php'];
const RELEASE_HEADING = /^## \[\d/m;

const deny = (reason) => ['deny', reason];
const ask = (reason) => ['ask', reason];

function readProjectFile(relative) {
  const file = path.join(ROOT, relative);
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
}

/** Принятый ADR: файл уже есть и в нём статус «Принято». Новый ADR и шаблон пишутся свободно. */
function isAcceptedAdr(relative) {
  if (!/^docs\/adr\/\d{4}-.+\.md$/.test(relative) || relative.startsWith('docs/adr/0000-')) {
    return false;
  }
  return /\*\*Статус:\*\*\s*Принято/.test(readProjectFile(relative));
}

/** Правка CHANGELOG.md затрагивает выпущенную версию: заменяемый текст стоит ниже первого выпуска. */
function touchesRelease(input) {
  const source = readProjectFile('CHANGELOG.md');
  const release = source.search(RELEASE_HEADING);
  if (release < 0) {
    return false;
  }
  const edits = input.tool_input?.edits || [input.tool_input || {}];
  const oldTexts = edits.map((edit) => edit.old_string).filter(Boolean);
  // Write переписывает файл целиком, а значит и выпущенные разделы.
  return oldTexts.length === 0 || oldTexts.some((text) => source.indexOf(text) > release);
}

function ruleFor(relative, input) {
  if (GENERATED.some((prefix) => relative.startsWith(prefix))) {
    return deny(
      `${relative} собирает wordpress/tools/build-content.js. Измените исходник в project/content/ ` +
        'и выполните npm run build.',
    );
  }
  if (/^wordpress\/deploy\/manual-.*\.env$/.test(relative)) {
    return deny('Ключи ручного деплоя заполняет владелец; агент их не читает и не пишет.');
  }
  if (isAcceptedAdr(relative)) {
    return ask(
      `${relative} — принятый ADR. Допустимо только дописать «## Дополнение от <дата>» или ` +
        'поставить статус «Заменено ADR-NNNN». Подтвердите правку.',
    );
  }
  if (relative === 'CHANGELOG.md' && touchesRelease(input)) {
    return ask('Правка выпущенной версии CHANGELOG.md. Новые записи — только в [Unreleased].');
  }
  if (relative.startsWith('.claude/')) {
    return ask(`Правка настроек и проверок агента (${relative}). Подтвердите, что это нужно.`);
  }
  return null;
}

function main() {
  const input = readInput();
  const relative = changedFile(input);
  const rule = relative && ruleFor(relative, input);
  if (!rule) {
    return;
  }
  const [decision, reason] = rule;
  const output = {
    hookEventName: 'PreToolUse',
    permissionDecision: decision,
    permissionDecisionReason: reason,
  };
  process.stdout.write(JSON.stringify({ hookSpecificOutput: output }));
}

main();
