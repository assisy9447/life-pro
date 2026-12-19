import ErrorBoundary from "./components/ErrorBoundary";
import { AuthProvider, useAuth } from "./components/auth/AuthContext";
import LoginScreen from "./components/auth/LoginScreen";
import Planner from "./components/planner/Planner";

function AppShell() {
  const { user, authReady } = useAuth();

  if (!authReady) {
    return (
      <div
        className="flex h-full w-full items-center justify-center gap-1.5"
        style={{ background: "var(--dl-bg)" }}
      >
        <span className="dl-dot" />
        <span className="dl-dot" style={{ animationDelay: "0.15s" }} />
        <span className="dl-dot" style={{ animationDelay: "0.3s" }} />
      </div>
    );
  }

  if (!user) {
    return <LoginScreen />;
  }

  return <Planner />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <div className="fixed inset-0 overflow-hidden">
          <AppShell />
        </div>
      </AuthProvider>
    </ErrorBoundary>
  );
}
