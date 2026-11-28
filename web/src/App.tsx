import { useState } from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ChatProvider, useChat } from './contexts/ChatContext';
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

function Shell() {
  const { user, loading } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [page, setPage] = useState<'chat' | 'usage' | 'admin'>('chat');

  if (loading) {
    return <div className="splash-loading">Memuat…</div>;
  }
  if (!user) return <Login />;

  return (
    <div className="app">
      {menuOpen && (
        <div className="app-scrim" onClick={() => setMenuOpen(false)}>
          <div className="app-drawer" onClick={(e) => e.stopPropagation()}>
            <Sidebar onClose={() => setMenuOpen(false)} page={page} setPage={setPage} />
          </div>
        </div>
      )}
      <div className="app-sidebar-desktop">
        <Sidebar page={page} setPage={setPage} />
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
