#!/usr/bin/env node

import { readFileSync, existsSync } from 'fs';
import { execSync } from 'child_process';

/**
 * Simple changelog validation script
 * Fails if there are staged changes but CHANGELOG.md wasn't modified
 */

const CHANGELOG_FILE = 'CHANGELOG.md';

function getStagedFiles() {
  try {
    const output = execSync('git diff --cached --name-only', { encoding: 'utf8' });
    return output.trim().split('\n').filter(Boolean);
  } catch {
    return [];
  }
}

function getTodayDate() {
  return new Date().toISOString().split('T')[0]; // YYYY-MM-DD
}

function changelogHasTodayEntry() {
  if (!existsSync(CHANGELOG_FILE)) {
    return false;
  }
  
  const content = readFileSync(CHANGELOG_FILE, 'utf8');
  const today = getTodayDate();
  return content.includes(`## ${today}`);
}

function main() {
  const stagedFiles = getStagedFiles();
  
  // No staged changes - no check needed
  if (stagedFiles.length === 0) {
    console.log('✅ No staged changes - changelog check skipped');
    process.exit(0);
  }
  
  // Only changelog modified - no check needed
  if (stagedFiles.length === 1 && stagedFiles[0] === CHANGELOG_FILE) {
    console.log('✅ Only CHANGELOG.md modified - check passed');
    process.exit(0);
  }
  
  // Check if changelog has today's entry
  if (changelogHasTodayEntry()) {
    console.log('✅ CHANGELOG.md has today\'s entry - check passed');
    process.exit(0);
  }
  
  // Fail if changelog doesn't have today's entry but there are other staged changes
  console.log('❌ CHANGELOG.md missing today\'s entry');
  console.log('');
  console.log('Staged files:', stagedFiles.join(', '));
  console.log('');
  console.log(`Please add an entry for ${getTodayDate()} to CHANGELOG.md`);
  console.log('');
  console.log('Format:');
  console.log(`## ${getTodayDate()}`);
  console.log('### HH:MM — Short title');
  console.log('- Added/Changed/Fixed: Description');
  console.log('- Why: Reason (optional)');
  console.log('- Files: file1.ts, file2.ts');
  
  process.exit(1);
}

main();
