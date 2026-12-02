import { useAuth } from '../../contexts/AuthContext';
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
  adminOnly?: boolean;
  render: () => React.ReactNode;
}

const SECTIONS: Section[] = [
  { key: 'pemakaian', label: 'Pemakaian', render: () => <MyUsage /> },
  { key: 'akun', label: 'Akun', render: () => <PasswordForm /> },
  { key: 'memori', label: 'Memori', render: () => <MemoriToggle /> },
  {
    key: 'tool-skill',
    label: 'Tool & Skill',
    render: () => (
      <>
        <h3 className="usage-subtitle">Alat tambahan (MCP)</h3>
        <UserMcpToggles />
        <h3 className="usage-subtitle">Skill</h3>
        <UserSkillToggles />
      </>
    ),
  },
  { key: 'admin-user', label: 'User', adminOnly: true, render: () => <AdminUsers /> },
  { key: 'admin-provider', label: 'Provider & Harga', adminOnly: true, render: () => (
    <>
      <ProviderAdmin />
      <h3 className="usage-subtitle">Tabel harga model (USD per juta token)</h3>
      <PriceEditor />
    </>
  ) },
  { key: 'admin-search', label: 'Mesin pencari', adminOnly: true, render: () => <SearchAdmin /> },
  { key: 'admin-mcp', label: 'MCP & Skill', adminOnly: true, render: () => (
    <>
      <McpAdmin />
      <h3 className="usage-subtitle">Skill</h3>
      <SkillsAdmin />
    </>
  ) },
];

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

  return (
    <div className="settings">
      <nav className="settings-nav" aria-label="Bagian pengaturan">
        <button className="settings-back" onClick={onBack}>
          ← Kembali ke chat
        </button>
        {sections.map((s) => (
          <button
            key={s.key}
            className={`settings-nav-btn${s.key === current.key ? ' active' : ''}`}
            aria-current={s.key === current.key ? 'page' : undefined}
            onClick={() => onNavigate(s.key)}
          >
            {s.label}
          </button>
        ))}
      </nav>
      <div className="settings-content">{current.render()}</div>
    </div>
  );
}
