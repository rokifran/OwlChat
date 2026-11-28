import { useState } from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ChatProvider } from './contexts/ChatContext';
import Login from './components/Login';
import Sidebar from './components/Sidebar';
import ChatArea from './components/ChatArea';
import './app.css';

function Shell() {
  const { user, loading } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);

  if (loading) {
    return <div className="splash-loading">Memuat…</div>;
  }
  if (!user) return <Login />;

  return (
    <div className="app">
      {menuOpen && (
        <div className="app-scrim" onClick={() => setMenuOpen(false)}>
          <div className="app-drawer" onClick={(e) => e.stopPropagation()}>
            <Sidebar onClose={() => setMenuOpen(false)} />
          </div>
        </div>
      )}
      <div className="app-sidebar-desktop">
        <Sidebar />
      </div>
      <div className="app-main">
        <ChatArea onOpenMenu={() => setMenuOpen(true)} />
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <ChatProvider>
        <Shell />
      </ChatProvider>
    </AuthProvider>
  );
}
