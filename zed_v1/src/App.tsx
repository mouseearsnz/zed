import { TopBarV2 } from './components/TopBar-v2';
import { ProjectSidebar } from './components/ProjectSidebar';
import { ProjectChatArea } from './components/ProjectChatArea';
import { ChatProvider } from './contexts/ChatContext';
import { ProjectStorageProvider } from './contexts/ProjectStorageContext';

// Load development tools
if (process.env.NODE_ENV === 'development' || window.location.hostname === 'localhost') {
  import('./dev/model-smoke-test');
  import('./dev/test-smoke');
}

function App() {
  return (
    <ChatProvider>
      <ProjectStorageProvider>
        <div style={{ minHeight: '100vh', backgroundColor: '#f0f0f0' }}>
          <TopBarV2 />
          <div style={{ display: 'flex', height: 'calc(100vh - 60px)' }}>
            <ProjectSidebar />
            <ProjectChatArea />
          </div>
        </div>
      </ProjectStorageProvider>
    </ChatProvider>
  );
}

export default App;
