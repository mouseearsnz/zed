#!/usr/bin/env node

/**
 * Simple test runner for privacy scrubber tests
 * Usage: node test-runner.js [test-name]
 */

const fs = require('fs');
const path = require('path');

// Test files to run
const testFiles = [
  'src/privacy/scrubber.test.ts',
  'src/privacy/scrubber.acceptance.test.ts',
  'src/privacy/test-all-options.ts',
  'src/privacy/test-cleared-cache.ts',
  'src/privacy/test-ipv6.ts'
];

// Simple test execution function
function runTestFile(filePath) {
  console.log(`\n🧪 Running: ${filePath}`);
  
  try {
    // Dynamic import for ES modules
    const testModule = require(path.resolve(filePath));
    
    // Check if the file has tests we can run
    if (typeof testModule === 'function') {
      // It's a simple test file, run it
      testModule();
      console.log(`✅ Completed: ${filePath}`);
    } else if (testModule && typeof testModule.describe === 'function') {
      // It's a Jest-style test file
      console.log(`📋 Running Jest-style tests in: ${filePath}`);
      
      // Simple Jest-like test runner
      const tests = [];
      let currentDescribe = '';
      
      // Capture console.log for test results
      const originalLog = console.log;
      const testResults = [];
      
      console.log = (...args) => {
        const message = args.join(' ');
        
        if (message.includes('✅') || message.includes('❌') || message.includes('expect')) {
          testResults.push(message);
        }
        
        originalLog(...args);
      };
      
      // Run the tests
      testModule();
      
      // Restore console.log
      console.log = originalLog;
      
      // Print results
      if (testResults.length > 0) {
        console.log(`\n📊 Test Results for ${filePath}:`);
        testResults.forEach(result => console.log(`  ${result}`));
      }
      
      console.log(`✅ Completed: ${filePath}`);
    } else {
      console.log(`❌ Cannot run: ${filePath} (not a recognized test format)`);
    }
  } catch (error) {
    console.error(`❌ Error running ${filePath}:`, error.message);
  }
}

// Main execution
function main() {
  const args = process.argv.slice(2);
  
  if (args.length === 0) {
    console.log('🧪 Privacy Scrubber Test Runner');
    console.log('');
    console.log('Usage: node test-runner.js [test-name]');
    console.log('');
    console.log('Available tests:');
    testFiles.forEach(file => console.log(`  ${file}`));
    console.log('');
    console.log('Examples:');
    console.log('  node test-runner.js src/privacy/scrubber.test.ts');
    console.log('  node test-runner.js all');
    console.log('  node test-runner.js scrubber    # Run all scrubber tests');
    process.exit(1);
  }
  
  const testToRun = args[0];
  
  if (testToRun === 'all') {
    console.log('🧪 Running all privacy tests...\n');
    testFiles.forEach(runTestFile);
  } else if (testToRun === 'scrubber') {
    testFiles.filter(f => f.includes('scrubber')).forEach(runTestFile);
  } else if (testToRun === 'acceptance') {
    testFiles.filter(f => f.includes('acceptance')).forEach(runTestFile);
  } else if (testFiles.includes(testToRun)) {
    runTestFile(testToRun);
  } else {
    console.log(`❌ Unknown test: ${testToRun}`);
    console.log('Available tests:');
    testFiles.forEach(file => console.log(`  ${file}`));
    process.exit(1);
  }
}

// Run if called directly
if (require.main === module) {
  main();
}
