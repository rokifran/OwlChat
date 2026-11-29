import { useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ChatProvider, useChat } from './contexts/ChatContext';
import { useTheme } from './contexts/ThemeContext';
import Login from './components/Login';
import Sidebar from './components/Sidebar';
import ChatArea from './components/ChatArea';
import PreviewPanel from './components/PreviewPanel';
import { UsageView, AdminView } from './components/Usage';
import './app.css';

function PreviewArea() {
  const { previewFile, setPreviewFile } = useChat();
  return <PreviewPanel file={previewFile} onClose={() => setPreviewFile(null)} />;
}

function ThemeButton() {
  const [theme, toggle] = useTheme();
  return (
    <button
      className="theme-btn"
      onClick={toggle}
      title={theme === 'light' ? 'Mode gelap' : 'Mode terang'}
      aria-label="Ganti tema"
    >
      {theme === 'light' ? <Moon size={16} aria-hidden="true" /> : <Sun size={16} aria-hidden="true" />}
    </button>
  );
}

function Shell() {
  const { user, loading } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [page, setPage] = useState<'chat' | 'usage' | 'admin'>('chat');
  // Sidebar desktop: collapsed dipersist di localStorage (rail icon-only).
  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem('owlchat_sidebar') === 'collapsed'
  );
  const toggleCollapse = () =>
    setCollapsed((c) => {
      const next = !c;
      localStorage.setItem('owlchat_sidebar', next ? 'collapsed' : 'open');
      return next;
    });

  if (loading) {
    return <div className="splash-loading">Memuat…</div>;
  }
  if (!user) return (
    <>
      <div className="theme-corner">
        <ThemeButton />
      </div>
      <Login />
    </>
  );

  return (
    <div className="app">
      {menuOpen && (
        <div className="app-scrim" onClick={() => setMenuOpen(false)}>
          <div className="app-drawer" onClick={(e) => e.stopPropagation()}>
            <Sidebar onClose={() => setMenuOpen(false)} page={page} setPage={setPage} themeButton={<ThemeButton />} />
          </div>
        </div>
      )}
      <div className={`app-sidebar-desktop${collapsed ? ' collapsed' : ''}`}>
        <Sidebar
          page={page}
          setPage={setPage}
          themeButton={<ThemeButton />}
          collapsed={collapsed}
          onToggleCollapse={toggleCollapse}
        />
      </div>
      <div className="app-main">
        {page === 'chat' && <ChatArea onOpenMenu={() => setMenuOpen(true)} />}
        {page === 'usage' && <UsageView />}
        {page === 'admin' && <AdminView />}
        {page === 'chat' && <PreviewArea />}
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
