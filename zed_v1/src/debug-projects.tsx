import React, { useEffect, useState } from 'react';

const DebugProjects: React.FC = () => {
  const [status, setStatus] = useState<string>('Initializing...');

  useEffect(() => {
    const testImports = async () => {
      try {
        setStatus('Testing imports...');
        
        // Test basic imports
        const { getProjectService } = await import('./services/ProjectService');
        const { getMigrationService } = await import('./storage/migration');
        const { ProjectApp } = await import('./components/ProjectApp');
        
        setStatus('Imports successful!');
        
        // Test database initialization
        setStatus('Testing database...');
        const projectService = getProjectService();
        const projects = await projectService.listProjects();
        
        setStatus(`Database working! Found ${projects.length} projects`);
        
      } catch (error) {
        console.error('Debug error:', error);
        setStatus(`Error: ${error instanceof Error ? error.message : 'Unknown error'}`);
      }
    };

    testImports();
  }, []);

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center">
      <div className="bg-white p-8 rounded-lg shadow-lg max-w-md w-full">
        <h1 className="text-2xl font-bold mb-4">Projects Debug</h1>
        <div className="space-y-2">
          <p className="text-sm"><strong>Status:</strong> {status}</p>
        </div>
      </div>
    </div>
  );
};

export default DebugProjects;
