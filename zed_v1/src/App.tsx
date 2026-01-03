import { TopBarV2 } from './components/TopBar-v2';
import { Sidebar } from './components/Sidebar';
import { ChatAreaV2 } from './components/ChatArea-v2';
import { ChatProvider } from './contexts/ChatContext';

function App() {
  return (
    <ChatProvider>
      <div className="h-screen flex flex-col bg-slate-50">
        <TopBarV2 />
        <div className="flex-1 flex overflow-hidden">
          <Sidebar />
          <ChatAreaV2 />
        </div>
      </div>
    </ChatProvider>
  );
}

export default App;
