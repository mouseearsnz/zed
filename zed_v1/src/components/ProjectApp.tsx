import React from 'react';
import { TopBarV2 } from './TopBar-v2';
import { ProjectSidebar } from './ProjectSidebar';
import { ProjectChatArea } from './ProjectChatArea';

export const ProjectApp: React.FC = () => {
  return (
    <div className="h-screen flex flex-col bg-slate-50">
      <TopBarV2 />
      <div className="flex-1 flex overflow-hidden">
        <ProjectSidebar />
        <ProjectChatArea />
      </div>
    </div>
  );
};
