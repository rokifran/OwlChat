import { LogOut, PanelLeft, PanelLeftClose, SquarePen, MessageCircle, ChartColumn, Shield } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useChat } from '../contexts/ChatContext';
import ThemeMenu from './ThemeMenu';
import './sidebar.css';

// Kelompok riwayat (v2): Hari ini / Kemarin / 7 hari / Lebih lama.
function groupOf(updatedAt: string): string {
  const d = new Date(updatedAt);
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (d >= startToday) return 'Hari ini';
  if (d >= new Date(startToday.getTime() - 864e5)) return 'Kemarin';
  if (d >= new Date(startToday.getTime() - 7 * 864e5)) return '7 hari terakhir';
  return 'Lebih lama';
}

const GROUPS = ['Hari ini', 'Kemarin', '7 hari terakhir', 'Lebih lama'] as const;

export default function Sidebar({
  onClose,
  page,
  setPage,
  collapsed,
  onToggleCollapse,
}: {
  onClose?: () => void;
  page: 'chat' | 'usage' | 'admin';
  setPage: (p: 'chat' | 'usage' | 'admin') => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}) {
  const { user, logout } = useAuth();
  const { chats, activeChatId, openChat, newChat, deleteChat } = useChat();

  // Riwayat dikelompokkan waktu — urutan input dipertahankan per grup.
  const grouped = new Map<string, typeof chats>();
  for (const c of chats) {
    const g = groupOf(c.updated_at);
    if (!grouped.has(g)) grouped.set(g, []);
    grouped.get(g)!.push(c);
  }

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
        <ThemeMenu />
      </div>
      <button className="sidebar-new" onClick={newChat} title={collapsed ? 'Chat baru' : undefined}>
        <SquarePen className="icon" size={16} aria-hidden="true" />
        <span className="sidebar-new-label">Chat baru</span>
      </button>
      <p className="sidebar-label">Riwayat</p>
      <nav className="sidebar-list" aria-label="Riwayat chat">
        {page === 'chat' ? (
          <>
            {GROUPS.filter((g) => grouped.has(g)).map((g) => (
              <div key={g} className="sidebar-group">
                <p className="sidebar-group-label">{g}</p>
                {grouped.get(g)!.map((c) => (
                  <div key={c.id} className={`sidebar-item${c.id === activeChatId ? ' active' : ''}`}>
                    <button
                      className="sidebar-item-btn"
                      onClick={() => void openChat(c.id)}
                      aria-current={c.id === activeChatId ? 'page' : undefined}
                      title={c.title}
                    >
                      {c.title}
                    </button>
                    <button
                      className="sidebar-item-del"
                      title="Hapus chat"
                      aria-label={`Hapus ${c.title}`}
                      onClick={() => {
                        if (window.confirm(`Hapus chat "${c.title}"?`)) void deleteChat(c.id);
                      }}
                    >
                      ×
                    </button>
                  </div>
                ))}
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
          aria-current={page === 'chat' ? 'page' : undefined}
          title={collapsed ? 'Chat' : undefined}
        >
          <MessageCircle className="icon" size={16} aria-hidden="true" />
          <span className="sidebar-nav-label">Chat</span>
        </button>
        <button
          className={`sidebar-nav-btn${page === 'usage' ? ' active' : ''}`}
          onClick={() => setPage('usage')}
          aria-current={page === 'usage' ? 'page' : undefined}
          title={collapsed ? 'Pemakaian' : undefined}
        >
          <ChartColumn className="icon" size={16} aria-hidden="true" />
          <span className="sidebar-nav-label">Pemakaian</span>
        </button>
        {user?.isAdmin && (
          <button
            className={`sidebar-nav-btn${page === 'admin' ? ' active' : ''}`}
            onClick={() => setPage('admin')}
            aria-current={page === 'admin' ? 'page' : undefined}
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
