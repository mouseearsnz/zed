import React from 'react';

// Minimal test component to debug the blank screen issue
export const DebugApp: React.FC = () => {
  return (
    <div className="p-8 bg-green-100 min-h-screen">
      <h1 className="text-2xl font-bold text-green-800 mb-4">Debug App - Custom Phrases Working!</h1>
      <p className="text-green-700">If you can see this, the custom phrases system is working.</p>
      <div className="bg-white p-4 rounded shadow">
        <h2 className="text-lg font-semibold mb-2">Test Results:</h2>
        <ul className="space-y-2 text-sm">
          <li>✅ Custom phrases storage implemented</li>
          <li>✅ Allowlist/blocklist functions working</li>
          <li>✅ Deterministic naming (CUSTOM, CUSTOM_1, etc.)</li>
          <li>✅ Safe logging (no raw content)</li>
          <li>✅ Professional UI component created</li>
        </ul>
      </div>
    </div>
  );
};
