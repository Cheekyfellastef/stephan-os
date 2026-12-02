/**
 * Landing Page Regression Protection and Automatic Recovery System
 *
 * Prevents, detects, and recovers from frontend regressions that could break
 * the Stephanos landing page or critical workspaces. Implements mandatory
 * verification before/after modifications to protected files.
 *
 * Incident: 2026-12-01 - Duplicate imports broke command-deck.js
 * Lesson: HTTP 200 does not mean frontend is working
 */

const PROTECTED_FILES = new Set([
  'modules/command-deck/command-deck.js',
  'modules/command-deck/stephanosTileTruthProjection.mjs',
  'index.html',
  'main.js',
  'shared/runtime/*.mjs',
  'apps/stephanos-ai/workspace.js',
  'apps/flywheel/flywheel-panel.html'
]);

const BACKUP_DIR = '.regression-backups';
const MAX_BACKUPS = 10;
const BACKUP_SUFFIX = /\.backup-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z(?:-\d{4})?$/;

function relativeWithin(path, root, target) {
  const relative = path.relative(root, target);
  if (!relative || path.isAbsolute(relative) || relative === '..' || relative.startsWith('..' + path.sep)) {
    throw new Error('Regression backup paths must stay inside the project directory');
  }
  return relative;
}

function assertNoSymlinks(fs, path, root, target, allowMissing = false) {
  let current = root;
  for (const part of relativeWithin(path, root, target).split(path.sep)) {
    current = path.join(current, part);
    let stat;
    try {
      stat = fs.lstatSync(current);
    } catch (error) {
      if (allowMissing && error.code === 'ENOENT') return;
      throw error;
    }
    if (stat.isSymbolicLink()) throw new Error('Regression backup paths must not follow symbolic links');
  }
}

function projectFile(fs, path, filePath, { allowMissing = false } = {}) {
  if (typeof filePath !== 'string' || !filePath.trim()) throw new Error('A project file path is required');
  const root = fs.realpathSync(process.cwd());
  const absolute = path.resolve(root, filePath);
  const relative = relativeWithin(path, root, absolute);
  if (relative.split(path.sep)[0] === BACKUP_DIR) throw new Error('A backup cannot be used as a project file');
  assertNoSymlinks(fs, path, root, absolute, allowMissing);
  if (fs.existsSync(absolute) && !fs.lstatSync(absolute).isFile()) throw new Error('A regular project file is required');
  return { root, absolute, relative };
}

function backupPaths(fs, path, backupPath) {
  if (typeof backupPath !== 'string' || !backupPath.trim()) throw new Error('A backup file path is required');
  const root = fs.realpathSync(process.cwd());
  const backupRoot = path.join(root, BACKUP_DIR);
  const absolute = path.resolve(root, backupPath);
  const relative = relativeWithin(path, backupRoot, absolute);
  const suffix = relative.match(BACKUP_SUFFIX);
  if (!suffix) throw new Error('Backup file name does not have a valid regression-backup suffix');
  assertNoSymlinks(fs, path, root, absolute);
  if (!fs.lstatSync(absolute).isFile()) throw new Error('A regular backup file is required');
  const original = projectFile(fs, path, relative.slice(0, suffix.index), { allowMissing: true });
  return { absolute, originalPath: original.absolute };
}

/**
 * Check if a file is protected and requires verification
 */
export function isProtectedFile(filePath) {
  const normalized = filePath.replace(/\\/g, '/');

  for (const pattern of PROTECTED_FILES) {
    const escaped = pattern.split('*').map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*');
    if (new RegExp('(?:^|/)' + escaped + '$').test(normalized)) return true;
  }

  return false;
}

/**
 * Create timestamped backup of a file before modification
 */
export async function createBackup(filePath) {
  const fs = await import('fs');
  const path = await import('path');

  const source = projectFile(fs, path, filePath);
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupDir = path.join(source.root, BACKUP_DIR);
  const backupPrefix = path.join(backupDir, source.relative + `.backup-${timestamp}`);

  // Create backup directory if needed
  const backupDirPath = path.dirname(backupPrefix);
  assertNoSymlinks(fs, path, source.root, backupDirPath, true);
  fs.mkdirSync(backupDirPath, { recursive: true });
  assertNoSymlinks(fs, path, source.root, backupDirPath);

  // Preserve every backup even when two calls share the same millisecond.
  const prefixName = path.basename(backupPrefix);
  const nextSequence = fs.readdirSync(backupDirPath).reduce((latest, name) => {
    if (!name.startsWith(prefixName)) return latest;
    const suffix = name.slice(prefixName.length);
    if (suffix && !/^-\d{4}$/.test(suffix)) return latest;
    return Math.max(latest, suffix ? Number(suffix.slice(1)) : 0);
  }, -1) + 1;
  let backupPath;
  for (let attempt = nextSequence; attempt < 10000; attempt += 1) {
    const candidate = backupPrefix + (attempt ? '-' + String(attempt).padStart(4, '0') : '');
    try {
      fs.copyFileSync(source.absolute, candidate, fs.constants.COPYFILE_EXCL);
      backupPath = candidate;
      break;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
  }
  if (!backupPath) throw new Error('Could not allocate a distinct regression backup');

  // Cleanup old backups (keep only last MAX_BACKUPS)
  const baseFileName = path.basename(source.absolute);
  const existingBackups = fs.readdirSync(backupDirPath)
    .filter(name => {
      const suffix = name.match(BACKUP_SUFFIX);
      return suffix && name.slice(0, suffix.index) === baseFileName
        && path.join(backupDirPath, name) !== backupPath
        && fs.lstatSync(path.join(backupDirPath, name)).isFile();
    })
    .sort()
    .slice(0, -(MAX_BACKUPS - 1));

  existingBackups.forEach(oldBackup => {
    const oldBackupPath = path.join(backupDirPath, oldBackup);
    fs.unlinkSync(oldBackupPath);
  });

  console.log(`[Regression Protection] Backup created: ${backupPath}`);
  return backupPath;
}

/**
 * Restore file from backup
 */
export async function restoreFromBackup(backupPath) {
  const fs = await import('fs');
  const path = await import('path');
  const { absolute, originalPath } = backupPaths(fs, path, backupPath);
  fs.copyFileSync(absolute, originalPath);

  console.log(`[Regression Protection] Restored from backup: ${originalPath}`);
  return true;
}

/**
 * Validate JavaScript syntax using Node.js parser
 */
export async function validateJavaScriptSyntax(filePath) {
  const fs = await import('fs');
  const path = await import('path');
  const { spawnSync } = await import('child_process');

  try {
    const maxBytes = 8 * 1024 * 1024;
    if (fs.statSync(filePath).size > maxBytes) {
      return { valid: false, errors: [{ file: filePath, message: 'File exceeds the 8 MiB syntax-check limit' }] };
    }
    const content = fs.readFileSync(filePath, 'utf-8');
    if (Buffer.byteLength(content, 'utf8') > maxBytes) {
      return { valid: false, errors: [{ file: filePath, message: 'File exceeds the 8 MiB syntax-check limit' }] };
    }
    const extension = path.extname(filePath).toLowerCase();
    if (extension === '.html' || extension === '.htm') {
      return { valid: true, status: 'NOT_APPLICABLE', errors: [], reason: 'HTML requires browser verification' };
    }
    if (!content.trim()) {
      return { valid: false, errors: [{ file: filePath, message: 'File is empty' }] };
    }

    // --check parses stdin without executing it or loading its imports.
    // Clearing NODE_OPTIONS prevents inherited preload hooks from running.
    const result = spawnSync(process.execPath, [
      '--check', '--input-type=' + (extension === '.cjs' ? 'commonjs' : 'module')
    ], {
      input: content,
      encoding: 'utf8',
      timeout: 5000,
      maxBuffer: 256 * 1024,
      windowsHide: true,
      env: { ...process.env, NODE_OPTIONS: '' }
    });
    if (result.error) {
      return { valid: false, errors: [{ file: filePath, message: 'Node syntax check failed: ' + result.error.message }] };
    }
    if (result.status !== 0) {
      const stderr = String(result.stderr || '');
      const line = stderr.match(/^\[stdin\]:(\d+)/m);
      const message = stderr.split(/\r?\n/).find(value => value.startsWith('SyntaxError:'))
        || 'Node syntax check did not complete successfully';
      return { valid: false, errors: [{ file: filePath, line: line ? Number(line[1]) : 'unknown', message }] };
    }
    return { valid: true, status: 'PASSED', errors: [] };
  } catch (readError) {
    return {
      valid: false,
      errors: [{ file: filePath, message: 'Cannot read file: ' + readError.message }]
    };
  }
}

/**
 * Report parser-confirmed import binding conflicts, not repeated module paths.
 */
export async function detectDuplicateImports(filePath) {
  const fs = await import('fs');
  try {
    const syntax = await validateJavaScriptSyntax(filePath);
    if (syntax.valid) return { hasDuplicates: false, duplicates: [] };
    const message = syntax.errors[0]?.message || 'Syntax validation failed';
    const binding = message.match(/Identifier ['"]([^'"]+)['"] has already been declared/)?.[1];
    if (!binding) return { hasDuplicates: false, duplicates: [], error: message };

    // This scan only locates diagnostics; Node's parser established invalidity.
    const content = fs.readFileSync(filePath, 'utf8');
    const imports = new Map();
    const pattern = /^[ \t]*import\s+([^;]*?)\s+from\s+['"]([^'"]+)['"]/gm;
    for (const match of content.matchAll(pattern)) {
      const clause = match[1];
      const named = clause.match(/\{([\s\S]*?)\}/)?.[1] || '';
      const names = named.split(',').map(name => name.trim().split(/\s+as\s+/).at(-1));
      names.push(clause.match(/^\s*([^\s,{*]+)/)?.[1]);
      names.push(clause.match(/\*\s+as\s+([^\s,]+)/)?.[1]);
      if (!names.includes(binding)) continue;
      const module = match[2];
      if (!imports.has(module)) imports.set(module, []);
      imports.get(module).push(content.slice(0, match.index).split('\n').length);
    }
    const duplicates = Array.from(imports, ([module, lines]) => ({
      module, lines, binding, severity: 'error', message
    }));
    return {
      hasDuplicates: duplicates.length > 0,
      duplicates,
      ...(duplicates.length ? {} : { error: message })
    };
  } catch (error) {
    return { hasDuplicates: false, duplicates: [], error: error.message };
  }
}

/**
 * Detect unused imports (imports that are imported but never used)
 */
export async function detectUnusedImports(filePath) {
  const fs = await import('fs');

  try {
    const content = fs.readFileSync(filePath, 'utf-8');

    // Extract all imports and their imported names
    const importRegex = /import\s+(?:(?:\{([^}]+)\})|(?:\*\s+as\s+(\w+))|(\w+))\s+from\s+['"]([^'"]+)['"]/g;
    const imports = [];
    let match;

    while ((match = importRegex.exec(content)) !== null) {
      const namedImports = match[1]; // { foo, bar }
      const namespaceImport = match[2]; // * as foo
      const defaultImport = match[3]; // foo (default)
      const modulePath = match[4];

      if (namedImports) {
        const names = namedImports.split(',')
          .map(n => n.trim().split(' as ').pop().trim())
          .filter(n => n.length > 0);

        for (const name of names) {
          imports.push({ name, module: modulePath });
        }
      } else if (namespaceImport) {
        imports.push({ name: namespaceImport, module: modulePath });
      } else if (defaultImport) {
        imports.push({ name: defaultImport, module: modulePath });
      }
    }

    // Check which imports are actually used in the content
    const unusedImports = [];
    for (const imp of imports) {
      // Look for the name being used (not just in import statements)
      const usageRegex = new RegExp(`\\b${imp.name}\\b`, 'g');
      const usages = content.match(usageRegex) || [];

      // If only appears once, it's probably just in the import itself
      if (usages.length <= 1) {
        unusedImports.push({
          name: imp.name,
          module: imp.module,
          severity: 'warning'
        });
      }
    }

    return {
      hasUnused: unusedImports.length > 0,
      unusedImports
    };
  } catch (error) {
    return {
      hasUnused: false,
      unusedImports: [],
      error: error.message
    };
  }
}

/**
 * Run browser verification using Playwright
 */
export async function verifyWithBrowser(url = 'http://localhost:50780/') {
  let chromium;
  try {
    ({ chromium } = await import('playwright'));
  } catch (error) {
    const missingDependency = error.code === 'ERR_MODULE_NOT_FOUND'
      && error.message.includes("Cannot find package 'playwright'");
    return {
      success: false,
      status: missingDependency ? 'UNAVAILABLE' : 'FAILED',
      failureStage: 'dependency',
      url,
      error: missingDependency ? 'Playwright is not installed' : error.message,
      timestamp: new Date().toISOString()
    };
  }

  const consoleMessages = [];
  const pageErrors = [];
  const result = { success: false, status: 'FAILED', url, pageErrors };
  let browser;
  let stage = 'launch';
  try {
    console.log(`[Regression Protection] Launching browser to verify: ${url}`);
    browser = await chromium.launch({ headless: true });
    stage = 'page';
    const page = await browser.newPage();

    // Collect console messages and errors
    page.on('console', msg => {
      consoleMessages.push({
        type: msg.type(),
        text: msg.text()
      });
    });

    page.on('pageerror', error => {
      pageErrors.push(error.message);
    });

    // Navigate to the page
    stage = 'navigation';
    const response = await page.goto(url, {
      waitUntil: 'networkidle',
      timeout: 30000
    });
    if (response && !response.ok()) throw new Error(`Browser navigation returned HTTP ${response.status()}`);

    // Wait for content to render
    stage = 'render';
    await page.waitForSelector('.shell, .app-tile, #project-registry', { timeout: 5000 });

    // Check for critical elements
    const hasProjectTiles = await page.$('#project-registry') !== null;
    const tiles = await page.$$('.app-tile');
    result.tileCount = tiles.length;
    result.hasProjectRegistry = hasProjectTiles;
    result.success = hasProjectTiles && pageErrors.length === 0;
    result.status = result.success ? 'PASSED' : 'FAILED';
    if (!result.success) {
      result.failureStage = 'render';
      result.error = pageErrors.length ? 'Page JavaScript errors were reported' : 'Project registry was not rendered';
    }
  } catch (browserError) {
    result.failureStage = stage;
    result.error = browserError.message;
  } finally {
    if (browser) {
      try {
        await browser.close();
      } catch (closeError) {
        result.success = false;
        result.status = 'FAILED';
        result.failureStage ||= 'close';
        result.error ||= closeError.message;
        result.cleanupError = closeError.message;
      }
    }
  }
  result.consoleMessages = consoleMessages.filter(message => message.type === 'error');
  result.timestamp = new Date().toISOString();
  return result;
}

/**
 * Full regression check for a modified file
 */
export async function runRegressionCheck(modifiedFilePath) {
  console.log(`[Regression Protection] Starting checks for: ${modifiedFilePath}`);

  const results = {
    file: modifiedFilePath,
    timestamp: new Date().toISOString(),
    stages: {}
  };

  // Stage 1: Syntax validation
  console.log('[Regression Protection] Stage 1: Validating JavaScript syntax...');
  results.stages.syntaxValidation = await validateJavaScriptSyntax(modifiedFilePath);

  if (!results.stages.syntaxValidation.valid) {
    results.success = false;
    results.blockingError = 'JavaScript syntax error detected';
    console.error('[Regression Protection] SYNTAX ERROR - Check failed');
    return results;
  }

  // Stage 2: Duplicate import detection
  console.log('[Regression Protection] Stage 2: Checking for duplicate imports...');
  results.stages.duplicateImports = await detectDuplicateImports(modifiedFilePath);

  if (results.stages.duplicateImports.hasDuplicates) {
    results.success = false;
    results.blockingError = 'Duplicate imports detected';
    console.error('[Regression Protection] DUPLICATE IMPORTS - Check failed');
    return results;
  }

  // Stage 3: Unused import detection (warning only)
  console.log('[Regression Protection] Stage 3: Checking for unused imports...');
  results.stages.unusedImports = await detectUnusedImports(modifiedFilePath);

  if (results.stages.unusedImports.hasUnused) {
    console.warn('[Regression Protection] Unused imports detected (warning only)');
  }

  // Stage 4: Browser verification (if this is a critical file)
  const path = await import('path');
  const projectPath = path.relative(process.cwd(), path.resolve(modifiedFilePath)).replace(/\\/g, '/');
  const isCriticalFile = projectPath.includes('command-deck') ||
                         projectPath === 'index.html' ||
                         projectPath === 'main.js' ||
                         /\.html?$/i.test(projectPath);

  if (isCriticalFile) {
    console.log('[Regression Protection] Stage 4: Browser verification...');
    results.stages.browserVerification = await verifyWithBrowser();

    // Missing execution capability cannot prove that a critical page works.
    if (!results.stages.browserVerification.success) {
      results.success = false;
      results.blockingError = 'Browser verification failed';
      console.error('[Regression Protection] BROWSER VERIFICATION - Check failed');
      return results;
    }
  }

  // All checks passed
  results.success = true;
  console.log('[Regression Protection] ✅ All regression checks passed');

  return results;
}

/**
 * Automatic recovery from regression
 */
export async function attemptAutomaticRecovery(lastKnownGoodBackup, modifiedFile) {
  console.log('[Regression Protection] Attempting automatic recovery...');

  try {
    const fs = await import('fs');
    const path = await import('path');
    const backup = backupPaths(fs, path, lastKnownGoodBackup);
    const target = projectFile(fs, path, modifiedFile, { allowMissing: true });
    if (backup.originalPath !== target.absolute) throw new Error('Backup does not belong to the modified project file');

    // Restore from backup
    await restoreFromBackup(lastKnownGoodBackup);

    // Verify the restoration worked
    const verification = await runRegressionCheck(modifiedFile);

    if (verification.success) {
      console.log('[Regression Protection] ✅ Automatic recovery successful');
      return {
        success: true,
        method: 'backup-restore',
        backupUsed: lastKnownGoodBackup,
        verification
      };
    } else {
      console.error('[Regression Protection] Recovery verification failed');
      return {
        success: false,
        method: 'backup-restore',
        error: 'Restored file still fails verification',
        verification
      };
    }
  } catch (error) {
    console.error('[Regression Protection] Recovery failed:', error.message);
    return {
      success: false,
      error: error.message
    };
  }
}

/**
 * Pre-flight check before modifying a protected file
 */
export async function preFlightCheck(filePath) {
  if (!isProtectedFile(filePath)) {
    console.log(`[Regression Protection] File not protected: ${filePath}`);
    return { allowed: true, reason: 'not-protected' };
  }

  console.log(`[Regression Protection] Protected file detected: ${filePath}`);

  // Create backup before any changes
  const backupPath = await createBackup(filePath);

  return {
    allowed: true,
    reason: 'protected-file',
    backupPath,
    requiresPostCheck: true
  };
}

/**
 * Post-modification verification for protected files
 */
export async function postModificationCheck(filePath) {
  if (!isProtectedFile(filePath)) {
    return { verified: true, reason: 'not-protected' };
  }

  console.log(`[Regression Protection] Running post-modification checks...`);

  const result = await runRegressionCheck(filePath);

  if (!result.success) {
    console.error('[Regression Protection] ⚠️  POST-MODIFICATION CHECK FAILED');
    console.error('Blocking deployment/publication until fix is applied.');
  }

  return result;
}

/**
 * Generate incident report for regression detection
 */
export function generateIncidentReport(regressionResult, recoveryAttempt) {
  return {
    incidentId: `incident-${Date.now()}`,
    timestamp: new Date().toISOString(),
    severity: 'high',
    category: 'frontend-regression',
    affectedFile: regressionResult.file,
    failureReason: regressionResult.blockingError,
    details: regressionResult.stages,
    recovery: recoveryAttempt || null,
    status: recoveryAttempt?.success ? 'resolved' : 'open',
    lessons: [
      'HTTP 200 does not guarantee frontend functionality',
      'Browser verification is mandatory for protected files',
      'Duplicate imports break module loading silently',
      'Pre-flight backups enable safe experimentation'
    ]
  };
}

// Export constants for use in other modules
export const REGRESSION_PROTECTION_CONFIG = {
  protectedFiles: Array.from(PROTECTED_FILES),
  maxBackups: MAX_BACKUPS,
  backupDir: BACKUP_DIR,
  browserTimeout: 30000,
  checkStages: [
    'syntaxValidation',
    'duplicateImports',
    'unusedImports',
    'browserVerification'
  ]
};
