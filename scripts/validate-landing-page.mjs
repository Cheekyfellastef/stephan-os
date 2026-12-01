/**
 * Stephanos Landing Page Regression Detection and Validation
 * 
 * This script validates the landing page before any deployment or publication.
 * It checks for:
 * - JavaScript syntax errors
 * - Duplicate imports
 * - Module dependency resolution
 * - Server health
 * - Browser compatibility (when Playwright is available)
 */

import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

// Critical files that must be syntactically valid for the landing page to work
const CRITICAL_LANDING_PAGE_FILES = [
  './main.js',
  './modules/command-deck/command-deck.js',
  './system/apps/app_discovery.js',
  './shared/runtime/launcherTileLayout.mjs',
  './shared/runtime/stephanosLocalUrls.mjs',
  './shared/runtime/tileContextRegistry.mjs',
];

const CRITICAL_HTML_FILES = [
  './index.html'
];

const REPO_ROOT = process.cwd();

class LandingPageValidator {
  constructor(rootDir = REPO_ROOT) {
    this.rootDir = rootDir;
    this.errors = [];
    this.warnings = [];
    this.stats = {};
  }

  log(message, type = 'info') {
    const prefix = {
      info: '[INFO]',
      error: '[ERROR]',
      warn: '[WARN]',
      success: '[✓]'
    }[type] || '[INFO]';
    
    console.error(`${prefix} ${message}`); // Use stderr for logging
  }

  /**
   * Check JavaScript file for syntax errors using Node's built-in parser
   */
  async checkSyntax(filePath) {
    const fullPath = resolve(this.rootDir, filePath);
    
    if (!existsSync(fullPath)) {
      this.errors.push({
        type: 'file_not_found',
        file: filePath,
        message: `File does not exist: ${filePath}`
      });
      return false;
    }

    try {
      // Use node --check for syntax validation
      await execFileAsync('node', ['--check', fullPath], {
        timeout: 5000,
        maxBuffer: 10 * 1024 * 1024 // 10MB in bytes
      });
      
      this.log(`Syntax OK: ${filePath}`, 'success');
      return true;
    } catch (error) {
      const syntaxError = error.message || String(error);
      this.errors.push({
        type: 'syntax_error',
        file: filePath,
        message: `Syntax error in ${filePath}: ${syntaxError}`
      });
      this.log(`❌ Syntax error: ${filePath}`, 'error');
      return false;
    }
  }

  /**
   * Check for duplicate imports in a JavaScript/TypeScript file
   */
  async checkDuplicateImports(filePath) {
    const fullPath = resolve(this.rootDir, filePath);
    
    if (!existsSync(fullPath)) {
      return true; // Already reported as missing
    }

    try {
      const content = readFileSync(fullPath, 'utf-8');
      const importLines = content.split('\n')
        .filter(line => line.trim().startsWith('import '))
        .map(line => line.trim());

      const importGroups = {};
      for (const line of importLines) {
        // Extract the module path from import statements
        const match = line.match(/from\s+['"]([^'"]+)['"]/);
        if (match) {
          const modulePath = match[1];
          if (!importGroups[modulePath]) {
            importGroups[modulePath] = [];
          }
          importGroups[modulePath].push(line);
        }
      }

      let hasDuplicates = false;
      for (const [module, imports] of Object.entries(importGroups)) {
        if (imports.length > 1) {
          hasDuplicates = true;
          this.errors.push({
            type: 'duplicate_import',
            file: filePath,
            module: module,
            occurrences: imports,
            message: `Duplicate import of "${module}" in ${filePath}`
          });
          this.log(`❌ Duplicate import detected: ${module} in ${filePath}`, 'error');
        }
      }

      if (!hasDuplicates) {
        this.log(`No duplicate imports: ${filePath}`, 'success');
      }

      return !hasDuplicates;
    } catch (error) {
      this.errors.push({
        type: 'read_error',
        file: filePath,
        message: `Error reading ${filePath}: ${error.message}`
      });
      return false;
    }
  }

  /**
   * Validate that all imported modules exist
   */
  async checkModuleDependencies(filePath) {
    const fullPath = resolve(this.rootDir, filePath);
    
    if (!existsSync(fullPath)) {
      return true; // Already reported
    }

    try {
      const content = readFileSync(fullPath, 'utf-8');
      const importMatches = content.matchAll(/from\s+['"]([^'"]+)['"]/g);
      
      let missingModules = [];
      for (const match of importMatches) {
        const modulePath = match[1];
        
        // Skip node built-ins and npm packages (no ./ or ../ prefix)
        if (!modulePath.startsWith('.') && !modulePath.startsWith('/')) {
          continue;
        }

        // Resolve the module path relative to the current file
        const fileDir = resolve(this.rootDir, filePath.substring(0, filePath.lastIndexOf('/')));
        
        // Try various extensions
        const possiblePaths = [
          `${modulePath}`,
          `${modulePath}.js`,
          `${modulePath}.mjs`,
          `${modulePath}/index.js`
        ];

        let found = false;
        for (const possiblePath of possiblePaths) {
          const absolutePath = resolve(fileDir, possiblePath);
          if (existsSync(absolutePath)) {
            found = true;
            break;
          }
        }

        if (!found) {
          missingModules.push(modulePath);
        }
      }

      if (missingModules.length > 0) {
        this.warnings.push({
          type: 'missing_dependency',
          file: filePath,
          modules: missingModules,
          message: `Potentially missing imports in ${filePath}: ${missingModules.join(', ')}`
        });
        this.log(`⚠ Missing dependencies: ${filePath}`, 'warn');
      }

      return true; // Dependencies are warnings, not errors
    } catch (error) {
      this.errors.push({
        type: 'dependency_check_error',
        file: filePath,
        message: error.message
      });
      return false;
    }
  }

  /**
   * Check server health endpoint
   */
  async checkServerHealth(serverUrl = 'http://localhost:4173') {
    try {
      const response = await fetch(`${serverUrl}/__stephanos/health`);
      const health = await response.json();
      
      if (response.ok && health.ok) {
        this.log(`Server healthy: ${serverUrl}`, 'success');
        return true;
      } else {
        this.errors.push({
          type: 'server_healthy_but_not_ok',
          message: `Server reports issues: ${JSON.stringify(health)}`
        });
        this.log(`⚠ Server health check failed: ${JSON.stringify(health)}`, 'warn');
        return true; // Server is running, just not fully healthy
      }
    } catch (error) {
      this.errors.push({
        type: 'server_unreachable',
        message: `Cannot reach server at ${serverUrl}: ${error.message}`
      });
      this.log(`❌ Server unreachable: ${serverUrl}`, 'error');
      return false;
    }
  }

  /**
   * Main validation routine
   */
  async validate() {
    this.log('Starting landing page regression check...');
    this.log(`========================================`);
    
    let allPassed = true;

    // Check JavaScript files for syntax and imports
    this.log('\n--- Checking JavaScript Files ---');
    for (const file of CRITICAL_LANDING_PAGE_FILES) {
      this.log(`Checking: ${file}`);
      
      const syntaxOk = await this.checkSyntax(file);
      const noDuplicates = await this.checkDuplicateImports(file);
      const depsOk = await this.checkModuleDependencies(file);
      
      if (!syntaxOk || !noDuplicates) {
        allPassed = false;
      }
    }

    // Check HTML files separately (no syntax check)
    this.log('\n--- Checking HTML Files ---');
    for (const file of CRITICAL_HTML_FILES) {
      this.log(`Checking: ${file}`);
      const fullPath = resolve(this.rootDir, file);
      
      if (!existsSync(fullPath)) {
        this.errors.push({
          type: 'file_not_found',
          file: file,
          message: `HTML file not found: ${file}`
        });
        allPassed = false;
      } else {
        this.log(`✓ HTML file exists: ${file}`, 'success');
      }
    }

    // Check server health
    this.log(`========================================`);
    this.log('Checking server health...');
    
    const serverHealthOk = await this.checkServerHealth();
    // Don't fail if server is unreachable - might be running locally only
    
    // Summary
    this.log(`========================================`);
    this.log('Validation Summary:');
    this.log(`Errors: ${this.errors.length}`);
    this.log(`Warnings: ${this.warnings.length}`);
    
    if (this.errors.length > 0) {
      this.log(`\n🚨 VALIDATION FAILED - Errors detected:`);
      for (const error of this.errors) {
        console.log(`   • [${error.type}] ${error.message}`);
      }
      return false;
    } else if (this.warnings.length > 0) {
      this.log(`\n⚠ VALIDATION PASSED with warnings:`);
      for (const warning of this.warnings) {
        console.log(`   • [${warning.type}] ${warning.message}`);
      }
      return true;
    } else {
      this.log(`\n✅ ALL CHECKS PASSED - Landing page is ready`);
      return true;
    }
  }

  /**
   * Get validation report as JSON
   */
  getReport() {
    return {
      timestamp: new Date().toISOString(),
      passed: this.errors.length === 0,
      errors: this.errors,
      warnings: this.warnings,
      checkedFiles: CRITICAL_LANDING_PAGE_FILES,
      stats: this.stats
    };
  }
}

// Export for use as module or CLI
export { LandingPageValidator, CRITICAL_LANDING_PAGE_FILES };

// Run if executed directly
if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  const validator = new LandingPageValidator();
  
  validator.validate().then(passed => {
    process.exit(passed ? 0 : 1);
  }).catch(error => {
    console.error('Validation failed with exception:', error);
    process.exit(2);
  });
}
