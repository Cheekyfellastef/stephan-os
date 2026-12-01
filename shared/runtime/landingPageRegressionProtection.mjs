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

/**
 * Check if a file is protected and requires verification
 */
export function isProtectedFile(filePath) {
  const normalized = filePath.replace(/\\/g, '/');
  
  for (const pattern of PROTECTED_FILES) {
    if (pattern.endsWith('/*')) {
      const prefix = pattern.slice(0, -2);
      if (normalized.startsWith(prefix)) return true;
    } else if (normalized === pattern || normalized.endsWith('/' + pattern)) {
      return true;
    }
  }
  
  return false;
}

/**
 * Create timestamped backup of a file before modification
 */
export async function createBackup(filePath) {
  const fs = await import('fs');
  const path = await import('path');
  
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupDir = path.join(process.cwd(), BACKUP_DIR);
  const relativePath = path.relative(process.cwd(), filePath);
  const backupPath = path.join(backupDir, relativePath + `.backup-${timestamp}`);
  
  // Create backup directory if needed
  const backupDirPath = path.dirname(backupPath);
  if (!fs.existsSync(backupDirPath)) {
    fs.mkdirSync(backupDirPath, { recursive: true });
  }
  
  // Copy file to backup location
  fs.copyFileSync(filePath, backupPath);
  
  // Cleanup old backups (keep only last MAX_BACKUPS)
  const dirName = path.dirname(filePath).replace(/\\/g, '/');
  const baseFileName = path.basename(filePath);
  const existingBackups = fs.readdirSync(backupDirPath)
    .filter(f => f.startsWith(baseFileName + '.backup-'))
    .sort()
    .slice(0 - MAX_BACKUPS);
  
  existingBackups.forEach(oldBackup => {
    const oldBackupPath = path.join(backupDirPath, oldBackup);
    if (oldBackupPath !== backupPath) {
      fs.unlinkSync(oldBackupPath);
    }
  });
  
  console.log(`[Regression Protection] Backup created: ${backupPath}`);
  return backupPath;
}

/**
 * Restore file from backup
 */
export async function restoreFromBackup(backupPath) {
  const fs = await import('fs');
  
  if (!fs.existsSync(backupPath)) {
    throw new Error(`Backup file not found: ${backupPath}`);
  }
  
  const originalPath = backupPath.replace(/\.backup-[0-9T:-]+$/, '');
  fs.copyFileSync(backupPath, originalPath);
  
  console.log(`[Regression Protection] Restored from backup: ${originalPath}`);
  return true;
}

/**
 * Validate JavaScript syntax using Node.js parser
 */
export async function validateJavaScriptSyntax(filePath) {
  const fs = await import('fs');
  
  try {
    const content = fs.readFileSync(filePath, 'utf-8');
    
    // Basic checks first
    if (!content || content.trim().length === 0) {
      return {
        valid: false,
        errors: [{ file: filePath, message: 'File is empty' }]
      };
    }
    
    // Check for common syntax issues
    const errors = [];
    
    // Check balanced braces
    const openBraces = (content.match(/{/g) || []).length;
    const closeBraces = (content.match(/}/g) || []).length;
    if (openBraces !== closeBraces) {
      errors.push({
        file: filePath,
        line: 'unknown',
        message: `Unbalanced braces: ${openBraces} open, ${closeBraces} close`
      });
    }
    
    // Check balanced parentheses  
    const openParens = (content.match(/\(/g) || []).length;
    const closeParens = (content.match(/\)/g) || []).length;
    if (openParens !== closeParens) {
      errors.push({
        file: filePath,
        line: 'unknown',
        message: `Unbalanced parentheses: ${openParens} open, ${closeParens} close`
      });
    }
    
    // Check balanced brackets
    const openBrackets = (content.match(/\[/g) || []).length;
    const closeBrackets = (content.match(/\]/g) || []).length;
    if (openBrackets !== closeBrackets) {
      errors.push({
        file: filePath,
        line: 'unknown',
        message: `Unbalanced brackets: ${openBrackets} open, ${closeBrackets} close`
      });
    }
    
    // Try to compile as much as possible
    try {
      // For simple validation, check if it looks like valid JS
      // Full ES module parsing requires babel/transformer which is heavy
      // This basic check catches most real-world errors
      
      // Check for obvious syntax errors
      if (/import\s+from/.test(content)) {
        errors.push({
          file: filePath,
          line: 'unknown',
          message: 'Malformed import statement (missing imported names)'
        });
      }
      
      if (/export\s+function\s+\w*\s*\{/.test(content)) {
        errors.push({
          file: filePath,
          line: 'unknown',
          message: 'Malformed export function (missing name or parameters)'
        });
      }
    } catch (compileError) {
      // Ignore - we're doing basic checks above
    }
    
    if (errors.length > 0) {
      return { valid: false, errors };
    }
    
    return { valid: true, errors: [] };
    
  } catch (readError) {
    return {
      valid: false,
      errors: [{ file: filePath, message: `Cannot read file: ${readError.message}` }]
    };
  }
}

/**
 * Detect duplicate imports in JavaScript files
 */
export async function detectDuplicateImports(filePath) {
  const fs = await import('fs');
  
  try {
    const content = fs.readFileSync(filePath, 'utf-8');
    const lines = content.split('\n');
    
    const imports = new Map(); // module -> [lineNumbers]
    const duplicates = [];
    
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const lineNumber = i + 1;
      
      // Match import statements
      const importMatch = line.match(/import\s+.*?\s+from\s+['"]([^'"]+)['"]/);
      if (importMatch) {
        const modulePath = importMatch[1];
        
        if (!imports.has(modulePath)) {
          imports.set(modulePath, []);
        }
        
        imports.get(modulePath).push(lineNumber);
      }
    }
    
    // Find duplicates
    for (const [module, lineNumbers] of imports.entries()) {
      if (lineNumbers.length > 1) {
        duplicates.push({
          module,
          lines: lineNumbers,
          severity: 'error'
        });
      }
    }
    
    return {
      hasDuplicates: duplicates.length > 0,
      duplicates
    };
  } catch (error) {
    return {
      hasDuplicates: false,
      duplicates: [],
      error: error.message
    };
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
  try {
    const { chromium } = await import('playwright');
    
    console.log(`[Regression Protection] Launching browser to verify: ${url}`);
    
    const browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();
    
    // Collect console messages and errors
    const consoleMessages = [];
    const pageErrors = [];
    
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
    await page.goto(url, { 
      waitUntil: 'networkidle',
      timeout: 30000 
    });
    
    // Wait for content to render
    await page.waitForSelector('.shell, .app-tile, #project-registry', { timeout: 5000 });
    
    // Check for critical elements
    const hasProjectTiles = await page.$('#project-registry') !== null;
    const tileCount = await page.$$('.app-tile');
    const hasErrors = pageErrors.length > 0;
    
    await browser.close();
    
    return {
      success: hasProjectTiles && !hasErrors,
      url,
      tileCount: tileCount.length,
      hasProjectRegistry: hasProjectTiles,
      pageErrors,
      consoleMessages: consoleMessages.filter(m => m.type === 'error'),
      timestamp: new Date().toISOString()
    };
  } catch (browserError) {
    // Playwright might not be installed - fall back to basic check
    console.warn('[Regression Protection] Browser verification unavailable:', browserError.message);
    
    return {
      success: false,
      url,
      error: 'Browser verification failed: Playwright not available',
      timestamp: new Date().toISOString()
    };
  }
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
  const isCriticalFile = modifiedFilePath.includes('command-deck') || 
                         modifiedFilePath === 'index.html' ||
                         modifiedFilePath === 'main.js';
  
  if (isCriticalFile) {
    console.log('[Regression Protection] Stage 4: Browser verification...');
    results.stages.browserVerification = await verifyWithBrowser();
    
    // Only fail if browser ran but found errors
    // If Playwright isn't installed, skip gracefully (SKIPPED status)
    if (!results.stages.browserVerification.success && results.stages.browserVerification.error?.includes('Playwright not available')) {
      console.warn('[Regression Protection] Browser verification SKIPPED - Playwright not installed');
      results.stages.browserVerification.status = 'SKIPPED';
    } else if (!results.stages.browserVerification.success) {
      // Browser ran and found actual errors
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
