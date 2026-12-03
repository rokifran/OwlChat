import { useEffect, useRef, useState } from 'react';
import { LogOut, PanelLeft, PanelLeftClose, SquarePen, MessageCircle, UserRound } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useChat } from '../contexts/ChatContext';
import UserPopover from './UserPopover';
import ConfirmDialog from './ConfirmDialog';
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
  page: string;
  setPage: (p: string) => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}) {
  const { user, logout } = useAuth();
  const { chats, activeChatId, openChat, newChat, deleteChat } = useChat();
  const [userPop, setUserPop] = useState(false);
  const [logoutConfirm, setLogoutConfirm] = useState(false);
  // Konfirmasi hapus chat — ConfirmDialog (pengganti window.confirm native).
  const [hapusChat, setHapusChat] = useState<{ id: number; title: string } | null>(null);
  const userBtnRef = useRef<HTMLButtonElement>(null);
  const logoutBtnRef = useRef<HTMLButtonElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const closeUserPop = () => {
    setUserPop(false);
    userBtnRef.current?.focus();
  };

  const batalLogout = () => {
    setLogoutConfirm(false);
    logoutBtnRef.current?.focus();
  };

  // Dialog konfirmasi: Esc/Batal menutup + fokus kembali; Tab terjebak di dialog.
  useEffect(() => {
    if (!logoutConfirm) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') batalLogout();
      if (e.key === 'Tab' && overlayRef.current) {
        const btns = [...overlayRef.current.querySelectorAll<HTMLButtonElement>('button')];
        if (!btns.length) return;
        const first = btns[0]!;
        const last = btns[btns.length - 1]!;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    const id = requestAnimationFrame(() =>
      overlayRef.current?.querySelector<HTMLButtonElement>('.logout-cancel')?.focus()
    );
    return () => {
      document.removeEventListener('keydown', onKey);
      cancelAnimationFrame(id);
    };
  }, [logoutConfirm]);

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
        <img className="sidebar-owl" src="/owlchat-icon.svg" alt="" aria-hidden="true" />
        <span className="sidebar-name">
          Owl<span className="sidebar-name-accent">Chat</span>
        </span>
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
      </div>
      <button className="sidebar-new" onClick={() => { newChat(); setPage('chat'); }} title={collapsed ? 'Chat baru' : undefined}>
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
                      onClick={() => setHapusChat({ id: c.id, title: c.title })}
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
      </div>
      <div className="sidebar-footer">
        <button
          className="sidebar-user-btn"
          ref={userBtnRef}
          onClick={() => setUserPop((o) => !o)}
          aria-expanded={userPop}
          aria-haspopup="dialog"
          title={collapsed ? 'Pengaturan' : 'Pengaturan'}
          aria-label={`Pengaturan (${user?.username ?? ''})`}
        >
          <UserRound className="icon" size={15} aria-hidden="true" />
          <span className="sidebar-user">{user?.username}</span>
        </button>
        {userPop && (
          <UserPopover onSettings={() => { setUserPop(false); setPage('settings:pemakaian'); }} onClose={closeUserPop} />
        )}
        <button
          className="sidebar-logout"
          ref={logoutBtnRef}
          onClick={() => setLogoutConfirm(true)}
          title={collapsed ? 'Keluar' : undefined}
        >
          <LogOut className="icon" size={15} aria-hidden="true" />
          <span className="sidebar-logout-label">Keluar</span>
        </button>
      </div>
      {logoutConfirm && (
        <div
          className="usage-overlay"
          onClick={(e) => {
            if (e.target === e.currentTarget) batalLogout();
          }}
        >
          <div
            className="usage-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="logout-confirm-title"
            ref={overlayRef}
          >
            <header className="usage-dialog-head">
              <h4 id="logout-confirm-title">Keluar dari OwlChat?</h4>
            </header>
            <p className="usage-dialog-hint">
              Percakapan &amp; file tetap tersimpan — tinggal masuk lagi nanti.
            </p>
            <div className="usage-dialog-actions">
              <button type="button" className="logout-cancel" onClick={batalLogout}>
                Batal
              </button>
              <button type="button" className="usage-danger" onClick={() => void logout()}>
                Keluar
              </button>
            </div>
          </div>
        </div>
      )}
      {onClose && (
        <button className="sidebar-close" aria-label="Tutup menu" onClick={onClose}>
          ×
        </button>
      )}
      {hapusChat && (
        <ConfirmDialog
          title={`Hapus chat "${hapusChat.title}"?`}
          confirmLabel="Hapus"
          onConfirm={() => {
            void deleteChat(hapusChat.id);
            setHapusChat(null);
          }}
          onCancel={() => setHapusChat(null)}
        />
      )}
    </aside>
  );
}
