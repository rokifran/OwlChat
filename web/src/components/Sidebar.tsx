import { SquarePen, MessageCircle, ChartColumn, Shield } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useChat } from '../contexts/ChatContext';
import './sidebar.css';

export default function Sidebar({
  onClose,
  page,
  setPage,
  themeButton,
}: {
  onClose?: () => void;
  page: 'chat' | 'usage' | 'admin';
  setPage: (p: 'chat' | 'usage' | 'admin') => void;
  themeButton?: React.ReactNode;
}) {
  const { user, logout } = useAuth();
  const { chats, activeChatId, openChat, newChat, deleteChat } = useChat();

  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <span aria-hidden="true">🦉</span>
        <span className="sidebar-name">OwlChat</span>
        <span className="sidebar-brand-spacer" />
        {themeButton}
      </div>
      <button className="sidebar-new" onClick={newChat}>
        <SquarePen className="icon" size={16} aria-hidden="true" /> Chat baru
      </button>
      <p className="sidebar-label">Riwayat</p>
      <nav className="sidebar-list" aria-label="Riwayat chat">
        {page === 'chat' ? (
          <>
            {chats.map((c) => (
              <div key={c.id} className={`sidebar-item${c.id === activeChatId ? ' active' : ''}`}>
                <button className="sidebar-item-btn" onClick={() => void openChat(c.id)}>
                  {c.title}
                </button>
                <button
                  className="sidebar-item-del"
                  title="Hapus chat"
                  aria-label={`Hapus ${c.title}`}
                  onClick={() => void deleteChat(c.id)}
                >
                  ×
                </button>
              </div>
            ))}
            {chats.length === 0 && <p className="sidebar-empty">Belum ada chat.</p>}
          </>
        ) : (
          <p className="sidebar-empty">Riwayat disembunyikan di halaman ini.</p>
        )}
      </nav>
      <div className="sidebar-nav">
        <button
          className={`sidebar-nav-btn${page === 'chat' ? ' active' : ''}`}
          onClick={() => setPage('chat')}
        >
          <MessageCircle className="icon" size={16} aria-hidden="true" /> Chat
        </button>
        <button
          className={`sidebar-nav-btn${page === 'usage' ? ' active' : ''}`}
          onClick={() => setPage('usage')}
        >
          <ChartColumn className="icon" size={16} aria-hidden="true" /> Pemakaian
        </button>
        {user?.isAdmin && (
          <button
            className={`sidebar-nav-btn${page === 'admin' ? ' active' : ''}`}
            onClick={() => setPage('admin')}
          >
            <Shield className="icon" size={16} aria-hidden="true" /> Admin
          </button>
        )}
      </div>
      <div className="sidebar-footer">
        <span className="sidebar-user">{user?.username}</span>
        <button className="sidebar-logout" onClick={() => void logout()}>
          Keluar
        </button>
      </div>
      {onClose && (
        <button className="sidebar-close" aria-label="Tutup menu" onClick={onClose}>
          ×
        </button>
      )}
    </aside>
  );
}
