import { useState } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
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

const THEME_LABEL: Record<ReturnType<typeof useTheme>[0], string> = {
  system: 'Tema: sistem',
  light: 'Tema: terang',
  dark: 'Tema: gelap',
};

function ThemeButton() {
  const [theme, cycle] = useTheme();
  return (
    <button
      className="theme-btn"
      onClick={cycle}
      title={THEME_LABEL[theme]}
      aria-label={THEME_LABEL[theme]}
    >
      {theme === 'system' && <Monitor size={16} aria-hidden="true" />}
      {theme === 'light' && <Moon size={16} aria-hidden="true" />}
      {theme === 'dark' && <Sun size={16} aria-hidden="true" />}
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
