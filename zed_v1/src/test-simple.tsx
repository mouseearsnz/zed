import React from 'react';

const TestSimple: React.FC = () => {
  return (
    <div className="min-h-screen bg-blue-50 flex items-center justify-center">
      <div className="bg-white p-8 rounded-lg shadow-lg">
        <h1 className="text-3xl font-bold text-blue-600 mb-4">Simple Test</h1>
        <p className="text-gray-700">If you can see this, the basic setup is working!</p>
        <button 
          onClick={() => alert('Button works!')}
          className="mt-4 bg-blue-500 text-white px-4 py-2 rounded hover:bg-blue-600"
        >
          Test Button
        </button>
      </div>
    </div>
  );
};

export default TestSimple;
