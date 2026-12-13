import { readdirSync, readFileSync, statSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { analyzePowerShellSources, inspectPowerShellParserHost } from './launcher-script-powershell-parser-v1.mjs';

const SCRIPT_EXTENSIONS = new Set(['.ps1', '.cmd', '.bat']);
const TARGET_DIRECTORIES = ['windows', 'scripts'];

function getFileExtension(filePath) {
  const lastDot = filePath.lastIndexOf('.');
  return lastDot === -1 ? '' : filePath.slice(lastDot).toLowerCase();
}

function collectScriptFilesRecursively(directoryPath, collectedFiles = []) {
  for (const entry of readdirSync(directoryPath, { withFileTypes: true })) {
    const resolvedPath = resolve(directoryPath, entry.name);

    if (entry.isDirectory()) {
      collectScriptFilesRecursively(resolvedPath, collectedFiles);
      continue;
    }

    if (!entry.isFile()) {
      continue;
    }

    if (SCRIPT_EXTENSIONS.has(getFileExtension(resolvedPath))) {
      collectedFiles.push(resolvedPath);
    }
  }

  return collectedFiles;
}

function isEchoLine(trimmedLine) {
  return /^echo(?:\.|\s|$)/i.test(trimmedLine);
}

function isSafeEchoParenCommand(trimmedLine) {
  return /^echo\s*\(\s*$/i.test(trimmedLine);
}

function getUnescapedParenMatches(line) {
  const matches = [];
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if ((char === '(' || char === ')') && line[i - 1] !== '^') {
      matches.push({ char, index: i });
    }
  }
  return matches;
}

function findBatchBlockHazards(lines) {
  const hazards = [];
  let blockDepth = 0;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const lineNumber = index + 1;
    const trimmed = line.trim();

    if (!trimmed || /^\s*(?:rem\b|::)/i.test(trimmed)) {
      const parens = getUnescapedParenMatches(line);
      for (const match of parens) {
        blockDepth += match.char === '(' ? 1 : -1;
      }
      blockDepth = Math.max(0, blockDepth);
      continue;
    }

    if (blockDepth > 0 && isEchoLine(trimmed) && !isSafeEchoParenCommand(trimmed)) {
      const unsafeParens = getUnescapedParenMatches(line).filter((match) => match.char === '(' || match.char === ')');
      if (unsafeParens.length > 0) {
        const firstUnsafe = unsafeParens[0];
        hazards.push({
          line: lineNumber,
          rule: 'batch-block-unescaped-parenthesis',
          detail: `Unescaped '${firstUnsafe.char}' in echo/log line inside a parenthesized block. Escape literal parentheses as ^( and ^) to prevent cmd parser breaks.`,
        });
      }
    }

    const parens = getUnescapedParenMatches(line);
    for (const match of parens) {
      blockDepth += match.char === '(' ? 1 : -1;
    }
    blockDepth = Math.max(0, blockDepth);
  }

  return hazards;
}

export function analyzeLauncherScriptSource(source, filePath = '<inline>') {
  const ext = getFileExtension(filePath);
  const lines = source.split(/\r?\n/);

  if (ext === '.ps1') {
    return analyzePowerShellSources([source])[0];
  }

  if (ext === '.cmd' || ext === '.bat') {
    return findBatchBlockHazards(lines);
  }

  return [];
}

export function scanLauncherScriptFiles(baseDirectory = process.cwd()) {
  const files = [];

  for (const target of TARGET_DIRECTORIES) {
    const fullPath = resolve(baseDirectory, target);
    if (!statSync(fullPath, { throwIfNoEntry: false })?.isDirectory()) {
      continue;
    }
    collectScriptFilesRecursively(fullPath, files);
  }

  return files;
}

export function runLauncherScriptGuard(baseDirectory = process.cwd()) {
  const files = scanLauncherScriptFiles(baseDirectory);
  const violations = [];
  const powershell = [];
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    if (getFileExtension(file) === '.ps1') powershell.push({ file, source: text });
    else violations.push(...analyzeLauncherScriptSource(text, file).map(item => ({ ...item, file: relative(baseDirectory, file) })));
  }
  if (powershell.length) {
    try {
      const results = analyzePowerShellSources(powershell.map(item => item.source));
      powershell.forEach((item, index) => violations.push(...results[index].map(row => ({ ...row, file: relative(baseDirectory, item.file) }))));
    } catch (error) {
      const failed = Number.isSafeInteger(error.sourceIndex) ? powershell[error.sourceIndex] : null;
      violations.push({ file: failed ? relative(baseDirectory, failed.file) : '<PowerShell analysis>', line: 1,
        rule: 'ps-parser-unavailable', detail: (error.code || 'LAUNCHER_PARSER_HOST_FAILED') + (error.parserErrorIds?.length ? ': ' + error.parserErrorIds.join(', ') : '') });
    }
  }
  for (const violation of violations) {
    console.error('[LAUNCHER SCRIPT GUARD FAIL]');
    console.error(`file: ${violation.file}`);
    console.error(`line: ${violation.line}`);
    console.error(`rule: ${violation.rule}`);
    console.error(`detail: ${violation.detail}`);
  }
  return { clean: violations.length === 0, violations };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    if (process.argv.length === 3 && process.argv[2] === '--parser-info') {
      console.log(JSON.stringify(inspectPowerShellParserHost()));
    } else if (process.argv.length === 2) {
      process.exitCode = runLauncherScriptGuard(process.cwd()).clean ? 0 : 1;
    } else {
      throw new Error('LAUNCHER_PARSER_ARGUMENTS_REFUSED');
    }
  } catch (error) {
    console.error(error.code || error.message || 'LAUNCHER_PARSER_HOST_FAILED');
    process.exitCode = 1;
  }
}
