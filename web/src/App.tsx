import { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { LanguageProvider, useLang } from './contexts/LanguageContext';
import { ChatProvider, useChat } from './contexts/ChatContext';
import Login from './components/Login';
import Sidebar from './components/Sidebar';
import ChatArea from './components/ChatArea';
import PreviewPanel from './components/PreviewPanel';
import ThemeMenu from './components/ThemeMenu';
import SettingsHub from './components/settings';
import './app.css';

function PreviewArea() {
  const { previewFile, setPreviewFile } = useChat();
  return <PreviewPanel file={previewFile} onClose={() => setPreviewFile(null)} />;
}

function ThemeButton() {
  return <ThemeMenu />;
}

function Shell() {
  const { user, loading } = useAuth();
  const { t } = useLang();
  const [menuOpen, setMenuOpen] = useState(false);
  // 'chat' | 'settings:<section>' — tanpa router, state cukup (T09).
  const [page, setPage] = useState<string>('chat');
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

  // Drawer mobile: fokus masuk saat dibuka, Esc menutup.
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('keydown', onKey);
    const id = requestAnimationFrame(() =>
      document.querySelector<HTMLElement>('.sidebar-close')?.focus()
    );
    return () => {
      document.removeEventListener('keydown', onKey);
      cancelAnimationFrame(id);
    };
  }, [menuOpen]);

  if (loading) {
    return <div className="splash-loading">{t('loading')}</div>;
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
            <Sidebar onClose={() => setMenuOpen(false)} page={page} setPage={setPage} />
          </div>
        </div>
      )}
      <div className={`app-sidebar-desktop${collapsed ? ' collapsed' : ''}`}>
        <Sidebar page={page} setPage={setPage} collapsed={collapsed} onToggleCollapse={toggleCollapse} />
      </div>
      <div className="app-main">
        {/* Chat tetap mounted saat pengaturan terbuka (T29): modal menutupi,
            posisi scroll & stream aktif tidak hilang saat ditutup. */}
        <ChatArea onOpenMenu={() => setMenuOpen(true)} />
        <PreviewArea />
        {page.startsWith('settings:') && (
          <SettingsHub
            section={page.slice('settings:'.length)}
            onBack={() => setPage('chat')}
            onNavigate={(key) => setPage(`settings:${key}`)}
          />
        )}
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <LanguageProvider>
        <ChatProvider>
          <Shell />
        </ChatProvider>
      </LanguageProvider>
    </AuthProvider>
  );
}
