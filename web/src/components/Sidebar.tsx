import { LogOut, PanelLeft, PanelLeftClose, SquarePen, MessageCircle, ChartColumn, Shield } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useChat } from '../contexts/ChatContext';
import './sidebar.css';

export default function Sidebar({
  onClose,
  page,
  setPage,
  themeButton,
  collapsed,
  onToggleCollapse,
}: {
  onClose?: () => void;
  page: 'chat' | 'usage' | 'admin';
  setPage: (p: 'chat' | 'usage' | 'admin') => void;
  themeButton?: React.ReactNode;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}) {
  const { user, logout } = useAuth();
  const { chats, activeChatId, openChat, newChat, deleteChat } = useChat();

  return (
    <aside className={`sidebar${collapsed ? ' sidebar-collapsed' : ''}`}>
      <div className="sidebar-brand">
        <span className="sidebar-owl" aria-hidden="true">🦉</span>
        <span className="sidebar-name">OwlChat</span>
        <span className="sidebar-brand-spacer" />
        {onToggleCollapse && (
          <button
            className="sidebar-toggle"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Buka sidebar' : 'Lipat sidebar'}
            aria-expanded={!collapsed}
            title={collapsed ? 'Buka sidebar' : 'Lipat sidebar'}
          >
            {collapsed ? (
              <PanelLeft className="icon" size={16} aria-hidden="true" />
            ) : (
              <PanelLeftClose className="icon" size={16} aria-hidden="true" />
            )}
          </button>
        )}
        {themeButton}
      </div>
      <button className="sidebar-new" onClick={newChat} title={collapsed ? 'Chat baru' : undefined}>
        <SquarePen className="icon" size={16} aria-hidden="true" />
        <span className="sidebar-new-label">Chat baru</span>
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
          title={collapsed ? 'Chat' : undefined}
        >
          <MessageCircle className="icon" size={16} aria-hidden="true" />
          <span className="sidebar-nav-label">Chat</span>
        </button>
        <button
          className={`sidebar-nav-btn${page === 'usage' ? ' active' : ''}`}
          onClick={() => setPage('usage')}
          title={collapsed ? 'Pemakaian' : undefined}
        >
          <ChartColumn className="icon" size={16} aria-hidden="true" />
          <span className="sidebar-nav-label">Pemakaian</span>
        </button>
        {user?.isAdmin && (
          <button
            className={`sidebar-nav-btn${page === 'admin' ? ' active' : ''}`}
            onClick={() => setPage('admin')}
            title={collapsed ? 'Admin' : undefined}
          >
            <Shield className="icon" size={16} aria-hidden="true" />
            <span className="sidebar-nav-label">Admin</span>
          </button>
        )}
      </div>
      <div className="sidebar-footer">
        <span className="sidebar-user">{user?.username}</span>
        <button className="sidebar-logout" onClick={() => void logout()} title={collapsed ? 'Keluar' : undefined}>
          <LogOut className="icon" size={15} aria-hidden="true" />
          <span className="sidebar-logout-label">Keluar</span>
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
