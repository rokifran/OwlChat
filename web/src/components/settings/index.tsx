import { useEffect, useRef } from 'react';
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
  Users,
  Wrench,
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

// Grup nav (T18): pemisah pengaturan user vs pengaturan admin — heading label,
// bukan garis saja, supaya makna terbaca screen reader.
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
    <div className="settings">
      <nav className="settings-nav" aria-label={t('set.navAria')} ref={navRef}>
        <button className="settings-back" onClick={onBack}>
          {t('set.back')}
        </button>
        {/* Baris chip — di mobile jadi scroll horizontal sendiri. */}
        <div className="settings-nav-row">
          <span className="usage-nav-group" aria-hidden="true">
            {t('set.groupUser')}
          </span>
          {nav}
        </div>
      </nav>
      <div className="settings-content">{current.render()}</div>
    </div>
  );
}
