/**
 * Simple test to verify the smoke test module loads correctly
 * This file can be imported in development to test the smoke test functionality
 */

import './model-smoke-test';

// Test that the smoke test is available on window
declare global {
  interface Window {
    zedSmokeTest?: {
      runAllModels: () => Promise<any>;
    };
  }
}

// Simple test function
export function testSmokeTestAvailability() {
  if (window.zedSmokeTest) {
    console.log('✅ Smoke test is available on window.zedSmokeTest');
    console.log('Available methods:', Object.keys(window.zedSmokeTest));
    return true;
  } else {
    console.log('❌ Smoke test is not available');
    return false;
  }
}

// Auto-test in development
if (process.env.NODE_ENV === 'development') {
  setTimeout(() => {
    testSmokeTestAvailability();
  }, 1000);
}
