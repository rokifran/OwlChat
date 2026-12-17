import { useEffect, useId, useRef } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useLang, type Key } from '../../contexts/LanguageContext';
import {
  Brain,
  Gauge,
  KeyRound,
  PlugZap,
  RefreshCw,
  Search,
  Server,
  UserRound,
  Users,
  Wrench,
  X,
  type LucideIcon,
} from 'lucide-react';
import { MyUsage } from './Pemakaian';
import { PasswordForm } from './Akun';
import { MemoriToggle } from './Memori';
import { UserMcpToggles, UserSkillToggles } from './ToolSkill';
import { AdminUsers } from './AdminUsers';
import { AdminUpdate } from './AdminUpdate';
import { ProviderAdmin } from './AdminProvider';
import { SearchAdmin } from './AdminSearch';
import { McpAdmin } from './AdminMcp';
import { SkillsAdmin } from './AdminSkills';
import { PriceEditor } from './AdminPrices';
import { ReasoningAdmin } from './AdminReasoning';
import '../usage.css';
import './settings.css';

interface Section {
  key: string;
  label: Key;
  icon: LucideIcon;
  adminOnly?: boolean;
  render: () => React.ReactNode;
}

// Sub-judul di dalam section — komponen kecil supaya bisa pakai t() di render.
function SubTitle({ k }: { k: Key }) {
  const { t } = useLang();
  return <h3 className="usage-subtitle">{t(k)}</h3>;
}

const SECTIONS: Section[] = [
  { key: 'pemakaian', label: 'set.pemakaian', icon: Gauge, render: () => <MyUsage /> },
  { key: 'akun', label: 'set.akun', icon: KeyRound, render: () => <PasswordForm /> },
  { key: 'memori', label: 'set.memori', icon: Brain, render: () => <MemoriToggle /> },
  {
    key: 'tool-skill',
    label: 'set.toolSkill',
    icon: Wrench,
    render: () => (
      <>
        <SubTitle k="set.mcpSubtitle" />
        <UserMcpToggles />
        <SubTitle k="set.skillSubtitle" />
        <UserSkillToggles />
      </>
    ),
  },
  { key: 'admin-user', label: 'set.users', icon: Users, adminOnly: true, render: () => <AdminUsers /> },
  { key: 'admin-provider', label: 'set.provider', icon: Server, adminOnly: true, render: () => (
    <>
      <ProviderAdmin />
      <SubTitle k="set.priceTable" />
      <PriceEditor />
      <SubTitle k="set.reasoningTable" />
      <ReasoningAdmin />
    </>
  ) },
  { key: 'admin-search', label: 'set.search', icon: Search, adminOnly: true, render: () => <SearchAdmin /> },
  { key: 'admin-mcp', label: 'set.mcp', icon: PlugZap, adminOnly: true, render: () => (
    <>
      <McpAdmin />
      <SubTitle k="set.skillSubtitle" />
      <SkillsAdmin />
    </>
  ) },
  { key: 'admin-update', label: 'set.update', icon: RefreshCw, adminOnly: true, render: () => <AdminUpdate /> },
];

// Hub Pengaturan (T09) sebagai modal besar (T29): <dialog> native — focus trap,
// Esc, backdrop, dan background inert gratis. Chat di belakang tetap mounted.
// Grup nav (T18): heading "Umum"/"Admin" supaya makna terbaca screen reader.
export default function SettingsHub({
  section,
  onBack,
  onNavigate,
}: {
  section: string;
  onBack: () => void;
  onNavigate: (key: string) => void;
}) {
  const { user } = useAuth();
  const { t } = useLang();
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  // Esc milik dialog internal (konfirmasi/form admin) tidak boleh menutup modal.
  const escWasInner = useRef(false);
  const sections = SECTIONS.filter((s) => !s.adminOnly || user?.isAdmin);
  const current = sections.find((s) => s.key === section) ?? sections[0]!;

  // Buka modal sekali saat mount; tutup → fokus balik ke pemicu. Pemicu bisa
  // sudah unmount (item popover) — fallback ke tombol user sidebar.
  useEffect(() => {
    const d = dialogRef.current;
    const raw = document.activeElement as HTMLElement | null;
    // Pemicu dari popover sudah unmount saat efek ini jalan → activeElement
    // jatuh ke <body>; jangan simpan body, pakai fallback tombol sidebar.
    const prev = raw && raw !== document.body ? raw : null;
    if (d && !d.open) {
      d.showModal();
      // Fokus awal di bagian yang sedang dibuka (bukan tombol tutup bawaan
      // <dialog> — cincin fokus di X terlihat seperti tombol rusak).
      d.querySelector<HTMLElement>('.settings-nav-btn.active')?.focus();
    }
    return () => {
      // setTimeout (bukan rAF): Chromium melepas status inert background
      // beberapa tick setelah dialog di-unmount; focus() saat masih inert
      // diabaikan dan fokus jatuh ke <body>.
      setTimeout(() => {
        const target = prev?.isConnected ? prev : document.querySelector<HTMLElement>('.sidebar-user-btn');
        target?.focus();
      }, 0);
    };
  }, []);

  // Mobile: nav satu baris scroll — chip aktif selalu digeser ke tengah.
  useEffect(() => {
    navRef.current?.querySelector('.active')?.scrollIntoView({ inline: 'center', block: 'nearest' });
    contentRef.current?.scrollTo({ top: 0 });
  }, [current.key]);

  // Render nav per kelompok: user sections dulu, admin setelah label Admin.
  const nav: React.ReactNode[] = [];
  let lastAdmin = false;
  for (const s of sections) {
    if (s.adminOnly && !lastAdmin) {
      nav.push(
        <span key="grp-admin" className="usage-nav-group usage-nav-group--admin" aria-hidden="true">
          {t('set.groupAdmin')}
        </span>
      );
    }
    lastAdmin = s.adminOnly ?? false;
    const Icon = s.icon;
    nav.push(
      <button
        key={s.key}
        className={`settings-nav-btn${s.key === current.key ? ' active' : ''}`}
        aria-current={s.key === current.key ? 'page' : undefined}
        onClick={() => onNavigate(s.key)}
      >
        <Icon className="icon" size={14} aria-hidden="true" /> {t(s.label)}
      </button>
    );
  }

  return (
    <dialog
      className="settings-dialog"
      aria-labelledby={titleId}
      ref={dialogRef}
      onKeyDown={(e) => {
        // React root listener jalan sebelum handler window milik dialog
        // internal — overlay masih terlihat saat flag dicatat.
        if (e.key === 'Escape') escWasInner.current = !!dialogRef.current?.querySelector('.usage-overlay');
      }}
      onCancel={(e) => {
        // Cancel native datang setelah handler Escape internal menutup
        // overlay-nya, jadi pakai flag dari keydown, bukan DOM saat itu.
        if (escWasInner.current) {
          e.preventDefault();
          return;
        }
        onBack();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onBack();
      }}
    >
      <div className="settings">
        <header className="settings-head">
          <div className="settings-head-brand">
            <img className="settings-owl" src="/owlchat-icon.svg" alt="" aria-hidden="true" />
            <div className="settings-head-text">
              <h2 className="settings-title" id={titleId}>{t('set.title')}</h2>
              <p className="settings-subtitle">{t('set.subtitle')}</p>
            </div>
          </div>
          <button type="button" className="settings-close" onClick={onBack} aria-label={t('close')} title={t('close')}>
            <X size={18} aria-hidden="true" />
          </button>
        </header>
        <div className="settings-body">
          <nav className="settings-nav" aria-label={t('set.navAria')} ref={navRef}>
            {/* Baris chip — di mobile jadi scroll horizontal sendiri. */}
            <div className="settings-nav-row">
              <span className="usage-nav-group" aria-hidden="true">
                {t('set.groupUser')}
              </span>
              {nav}
            </div>
            {user && (
              <div className="settings-nav-user" aria-hidden="true">
                <UserRound className="icon" size={16} />
                <span className="settings-nav-username">{user.username}</span>
                <span className="settings-nav-role">
                  {user.isAdmin ? t('set.groupAdmin') : t('set.roleUser')}
                </span>
              </div>
            )}
          </nav>
          <div className="settings-content" ref={contentRef}>{current.render()}</div>
        </div>
      </div>
    </dialog>
  );
}
