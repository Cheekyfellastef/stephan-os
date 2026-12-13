import { readdirSync, readFileSync, statSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import babelParser from '../shared/vendor/babel-parser-7.29.2.cjs';

const TARGET_DIRECTORIES = ['modules', 'system', 'shared', 'scripts'];

function formatViolation(file, reason, detail) {
  return { file, reason, detail };
}

function parserViolation(error, file) {
  const line = Number.isSafeInteger(error?.loc?.line) ? error.loc.line : 1;
  const code = typeof error?.reasonCode === 'string' && /^[A-Za-z0-9_]+$/.test(error.reasonCode)
    ? error.reasonCode : 'IMPORT_GUARD_PARSE_UNPROVEN';
  return formatViolation(file, 'import parser failure', `line ${line}: ${code}`);
}

// Parse only: the fixed, self-contained vendored parser never resolves or
// executes these source strings. Missing/invalid parser results cannot be clean.
function parseSource(source, file) {
  if (typeof source !== 'string' || typeof babelParser?.parse !== 'function') {
    return { violations: [formatViolation(file, 'import parser failure', 'IMPORT_GUARD_PARSER_UNAVAILABLE')] };
  }
  try {
    const ast = babelParser.parse(source, {
      sourceType: 'module', errorRecovery: true,
      plugins: ['jsx', 'deprecatedImportAssert'],
    });
    if (ast?.program?.type !== 'Program' || !Array.isArray(ast.program.body)
        || !Array.isArray(ast.program.directives) || !Array.isArray(ast.errors)) {
      return { violations: [formatViolation(file, 'import parser failure', 'IMPORT_GUARD_PARSER_RESULT_UNPROVEN')] };
    }
    return { program: ast.program, violations: ast.errors.map(error => parserViolation(error, file)) };
  } catch (error) {
    return { violations: [parserViolation(error, file)] };
  }
}

function importedIdentifiers(node) {
  return node.specifiers.map(specifier => specifier.local.name);
}

export function extractImportedIdentifiers(importStatement) {
  const result = parseSource(importStatement, '<import>');
  const nodes = result.program?.body;
  return nodes?.length === 1 && nodes[0].type === 'ImportDeclaration'
    ? importedIdentifiers(nodes[0]) : [];
}

export function analyzeImportStructureInSource(source, filePath = '<inline>') {
  const result = parseSource(source, filePath);
  const violations = [...result.violations];
  if (!result.program) return violations;
  const importBindings = new Map();
  let firstNonImport = null;
  // Babel stores leading string directives separately. They are statements,
  // so they close the import region just as the original guard required.
  const nodes = [...result.program.directives, ...result.program.body].sort((a, b) => a.start - b.start);
  for (const node of nodes) {
    if (node.type !== 'ImportDeclaration') {
      firstNonImport ??= node;
      continue;
    }
    const line = node.loc.start.line;
    const raw = source.slice(node.start, node.end).replace(/\s+/g, ' ').trim();
    if (firstNonImport) violations.push(formatViolation(filePath, 'import not at top', `line ${line}: ${raw}`));
    for (const identifier of importedIdentifiers(node)) {
      const previous = importBindings.get(identifier);
      if (previous) violations.push(formatViolation(filePath, 'duplicate import',
        `line ${previous.line} and line ${line}: ${identifier}\n  ${previous.raw}\n  ${raw}`));
      else importBindings.set(identifier, { line, raw });
    }
  }
  return violations;
}

function collectJsFilesRecursively(directoryPath, collectedFiles = []) {
  for (const entry of readdirSync(directoryPath, { withFileTypes: true })) {
    const resolvedPath = resolve(directoryPath, entry.name);

    if (entry.isDirectory()) {
      collectJsFilesRecursively(resolvedPath, collectedFiles);
      continue;
    }

    if (!entry.isFile()) {
      continue;
    }

    if (resolvedPath.endsWith('.js') || resolvedPath.endsWith('.mjs')) {
      collectedFiles.push(resolvedPath);
    }
  }

  return collectedFiles;
}

export function scanTargetDirectories(baseDirectory = process.cwd()) {
  const files = [];

  for (const target of TARGET_DIRECTORIES) {
    const fullPath = resolve(baseDirectory, target);
    if (!statSync(fullPath, { throwIfNoEntry: false })?.isDirectory()) {
      continue;
    }
    collectJsFilesRecursively(fullPath, files);
  }

  return files;
}

export function runImportGuard(baseDirectory = process.cwd()) {
  const files = scanTargetDirectories(baseDirectory);
  const violations = [];

  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    const fileViolations = analyzeImportStructureInSource(source, relative(baseDirectory, file));
    violations.push(...fileViolations);
  }

  for (const violation of violations) {
    console.error('[IMPORT GUARD FAIL]');
    console.error(`file: ${violation.file}`);
    console.error(`reason: ${violation.reason}`);
    console.error(`detail: ${violation.detail}`);
  }

  return {
    clean: violations.length === 0,
    violations,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = runImportGuard(process.cwd()).clean ? 0 : 1;
}
