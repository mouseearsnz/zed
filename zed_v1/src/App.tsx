import { TopBarV2 } from './components/TopBar-v2';
import logoUrl from './assets/logo.png';
import { ProjectSidebar } from './components/ProjectSidebar';
import { ProjectChatArea } from './components/ProjectChatArea';
import { ChatProvider } from './contexts/ChatContext';
import { ProjectStorageProvider } from './contexts/ProjectStorageContext';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { EntitlementProvider } from './contexts/EntitlementContext';
import { LoginScreen } from './components/LoginScreen';
import { SubscriptionBanner } from './components/SubscriptionBanner';
import { TrialWelcomeModal } from './components/TrialWelcomeModal';
import { PrivacyEulaModal } from './components/PrivacyEulaModal';
import { SupabaseAuth } from './services/auth/supabase-auth';

// Load development tools
if (process.env.NODE_ENV === 'development' || window.location.hostname === 'localhost') {
  import('./dev/model-smoke-test');
  import('./dev/openrouter-model-smoke-test');
  import('./dev/entitlement-harness').then(m => m.initEntitlementHarness());
}

// ── Check if Supabase auth is configured ────────────────────────────────
const AUTH_ENABLED = SupabaseAuth.isConfigured();

// ── Main app layout (shared by both auth and no-auth paths) ─────────────
function MainApp() {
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

// ── Auth Gate ───────────────────────────────────────────────────────────
// Shows LoginScreen when not authenticated; otherwise renders the main app
// wrapped in EntitlementProvider for subscription gating.
function AuthGate() {
  const { isAuthenticated, isLoading } = useAuth();

  // Show a loading spinner while restoring session
  if (isLoading) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: '#f9fafb' }}>
        <div style={{ textAlign: 'center' }}>
          <img src={logoUrl} alt="Loading" className="animate-spin" style={{ width: '3rem', height: '3rem', marginBottom: '0.5rem' }} />
          <p style={{ color: '#6b7280', fontSize: '0.875rem' }}>Loading...</p>
        </div>
      </div>
    );
  }

  // Not logged in — show login screen
  if (!isAuthenticated) {
    return <LoginScreen />;
  }

  // Logged in — show main app with entitlement enforcement
  return (
    <EntitlementProvider>
      <PrivacyEulaModal />
      <TrialWelcomeModal />
      <SubscriptionBanner />
      <MainApp />
    </EntitlementProvider>
  );
}

// ── Root App ────────────────────────────────────────────────────────────
// When Supabase is not configured (no .env credentials), skip auth
// entirely and render the app as before. This prevents a white screen
// during development without a Supabase project.
function App() {
  if (!AUTH_ENABLED) {
    return <MainApp />;
  }

  return (
    <AuthProvider>
      <AuthGate />
    </AuthProvider>
  );
}

export default App;
