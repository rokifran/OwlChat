import { useEffect, useRef } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import {
  Brain,
  Gauge,
  KeyRound,
  PlugZap,
  Search,
  Server,
  Users,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { MyUsage } from './Pemakaian';
import { PasswordForm } from './Akun';
import { MemoriToggle } from './Memori';
import { UserMcpToggles, UserSkillToggles } from './ToolSkill';
import { AdminUsers } from './AdminUsers';
import { ProviderAdmin } from './AdminProvider';
import { SearchAdmin } from './AdminSearch';
import { McpAdmin } from './AdminMcp';
import { SkillsAdmin } from './AdminSkills';
import { PriceEditor } from './AdminPrices';
import '../usage.css';
import './settings.css';

interface Section {
  key: string;
  label: string;
  icon: LucideIcon;
  adminOnly?: boolean;
  render: () => React.ReactNode;
}

const SECTIONS: Section[] = [
  { key: 'pemakaian', label: 'Pemakaian', icon: Gauge, render: () => <MyUsage /> },
  { key: 'akun', label: 'Akun', icon: KeyRound, render: () => <PasswordForm /> },
  { key: 'memori', label: 'Memori', icon: Brain, render: () => <MemoriToggle /> },
  {
    key: 'tool-skill',
    label: 'Tool & Skill',
    icon: Wrench,
    render: () => (
      <>
        <h3 className="usage-subtitle">Alat tambahan (MCP)</h3>
        <UserMcpToggles />
        <h3 className="usage-subtitle">Skill</h3>
        <UserSkillToggles />
      </>
    ),
  },
  { key: 'admin-user', label: 'User', icon: Users, adminOnly: true, render: () => <AdminUsers /> },
  { key: 'admin-provider', label: 'Provider & Harga', icon: Server, adminOnly: true, render: () => (
    <>
      <ProviderAdmin />
      <h3 className="usage-subtitle">Tabel harga model (USD per juta token)</h3>
      <PriceEditor />
    </>
  ) },
  { key: 'admin-search', label: 'Mesin pencari', icon: Search, adminOnly: true, render: () => <SearchAdmin /> },
  { key: 'admin-mcp', label: 'MCP & Skill', icon: PlugZap, adminOnly: true, render: () => (
    <>
      <McpAdmin />
      <h3 className="usage-subtitle">Skill</h3>
      <SkillsAdmin />
    </>
  ) },
];

// Grup nav (T18): pemisah pengaturan user vs pengaturan admin — heading label,
// bukan garis saja, supaya makna terbaca screen reader.
const GROUP_USER = 'Pengaturan';
const GROUP_ADMIN = 'Admin';

// Hub Pengaturan (T09): satu gerbang dari username di sidebar; tiap bagian
// halaman sendiri; bagian Admin hanya untuk admin. Tanpa router — state `page`
// di App.tsx cukup.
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
  const sections = SECTIONS.filter((s) => !s.adminOnly || user?.isAdmin);
  const current = sections.find((s) => s.key === section) ?? sections[0]!;
  // Mobile: nav satu baris scroll — chip aktif selalu digeser ke tengah.
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    navRef.current?.querySelector('.active')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [current.key]);

  // Render nav per kelompok: user sections dulu, admin setelah label Admin.
  const nav: React.ReactNode[] = [];
  let lastAdmin = false;
  for (const s of sections) {
    if (s.adminOnly && !lastAdmin) {
      nav.push(
        <span key="grp-admin" className="usage-nav-group usage-nav-group--admin" aria-hidden="true">
          {GROUP_ADMIN}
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
        <Icon className="icon" size={14} aria-hidden="true" /> {s.label}
      </button>
    );
  }

  return (
    <div className="settings">
      <nav className="settings-nav" aria-label="Bagian pengaturan" ref={navRef}>
        <button className="settings-back" onClick={onBack}>
          ← Kembali ke chat
        </button>
        {/* Baris chip — di mobile jadi scroll horizontal sendiri. */}
        <div className="settings-nav-row">
          <span className="usage-nav-group" aria-hidden="true">
            {GROUP_USER}
          </span>
          {nav}
        </div>
      </nav>
      <div className="settings-content">{current.render()}</div>
    </div>
  );
}
