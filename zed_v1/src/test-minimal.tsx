import React, { useEffect, useState } from 'react';

const TestMinimal: React.FC = () => {
  const [status, setStatus] = useState<string>('Testing imports...');

  useEffect(() => {
    const testImports = async () => {
      try {
        setStatus('Testing ProjectService import...');
        const { getProjectService } = await import('./services/ProjectService');
        
        setStatus('Testing ProjectService initialization...');
        const projectService = getProjectService();
        
        setStatus('Testing database operations...');
        const projects = await projectService.listProjects();
        
        setStatus(`Success! Found ${projects.length} projects`);
      } catch (error) {
        console.error('Import test failed:', error);
        setStatus(`Error: ${error instanceof Error ? error.message : 'Unknown error'}`);
      }
    };

    testImports();
  }, []);

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center">
      <div className="bg-white p-8 rounded-lg shadow-lg max-w-md w-full">
        <h1 className="text-2xl font-bold mb-4">Test Minimal</h1>
        <p className="text-sm text-gray-600 mb-4">Status: {status}</p>
      </div>
    </div>
  );
};

export default TestMinimal;
