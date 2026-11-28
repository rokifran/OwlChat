import { useAuth } from '../contexts/AuthContext';
import { useChat } from '../contexts/ChatContext';
import './sidebar.css';

export default function Sidebar({ onClose }: { onClose?: () => void }) {
  const { user, logout } = useAuth();
  const { chats, activeChatId, openChat, newChat, deleteChat } = useChat();

  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <span aria-hidden="true">🦉</span>
        <span className="sidebar-name">OwlChat</span>
      </div>
      <button className="sidebar-new" onClick={newChat}>
        + Chat baru
      </button>
      <nav className="sidebar-list" aria-label="Riwayat chat">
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
      </nav>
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
