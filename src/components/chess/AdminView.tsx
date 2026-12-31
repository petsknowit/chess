import React, { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Bot,
  ChevronRight,
  Coins,
  Crown,
  Database,
  DollarSign,
  Globe,
  HardDrive,
  History,
  Image,
  LayoutDashboard,
  Library,
  Mail,
  Megaphone,
  Menu,
  Moon,
  Palette,
  Puzzle,
  RefreshCw,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Users,
  X,
  Zap,
  MessageSquareWarning,
  BarChart3,
  Sparkles,
  Grid,
  Wand2,
  Trophy,
  SearchCheck,
  Briefcase,
  Command,
  Radio,
  CreditCard,
  Flag,
  LifeBuoy,
  LockKeyhole,
  Swords,
  Wrench,
} from 'lucide-react';
import { academyApi, setAcademyToken } from '../../lib/api.ts';
import { AdminRevenueTab } from './admin/AdminRevenueTab.tsx';
import { AdminRevenueOpsPanel } from './admin/AdminRevenueOpsPanel.tsx';
import { AdminUsersTab } from './admin/AdminUsersTab.tsx';
import { AdminOpeningsPointsTab } from './admin/AdminOpeningsPointsTab.tsx';
import { AdminOpeningBreakdownsTab } from './admin/AdminOpeningBreakdownsTab.tsx';
import { AdminTutorialsTab } from './admin/AdminTutorialsTab.tsx';
import { AdminPlatformTab } from './admin/AdminPlatformTab.tsx';
import { AdminPuzzlesTab } from './admin/AdminPuzzlesTab.tsx';
import { AdminGamesTab } from './admin/AdminGamesTab.tsx';
import { AdminModerationTab } from './admin/AdminModerationTab.tsx';
import { AdminGrowthTab } from './admin/AdminGrowthTab.tsx';
import { AdminOpsTab } from './admin/AdminOpsTab.tsx';
import { AdminAiAssistantTab } from './admin/AdminAiAssistantTab.tsx';
import { AdminVisualLessonBuilder } from './admin/AdminVisualLessonBuilder.tsx';
import { AdminChessStudioTab } from './admin/AdminChessStudioTab.tsx';
import { AdminControlRoomTab } from './admin/AdminControlRoomTab.tsx';
import { AdminEngagementTab } from './admin/AdminEngagementTab.tsx';
import { AdminCommunicationTab } from './admin/AdminCommunicationTab.tsx';
import { AdminProtectionTab } from './admin/AdminProtectionTab.tsx';
import { AdminQualityControlTab } from './admin/AdminQualityControlTab.tsx';
import { AdminProductivityTab } from './admin/AdminProductivityTab.tsx';
import { AdminCommandPalette } from './admin/AdminCommandPalette.tsx';
import { AdminPricingTab } from './admin/AdminPricingTab.tsx';
import { AdminFeatureFlagsTab } from './admin/AdminFeatureFlagsTab.tsx';
import { AdminFeatureUnlocksTab } from './admin/AdminFeatureUnlocksTab.tsx';
import { AdminSupportTab } from './admin/AdminSupportTab.tsx';
import { AdminOpsToolsTab } from './admin/AdminOpsToolsTab.tsx';
import { AdminAdventureControlTab } from './admin/AdminAdventureControlTab.tsx';
import { AdminAppearanceTab } from './admin/AdminAppearanceTab.tsx';
import { AdminLearningEngagementTab } from './admin/AdminLearningEngagementTab.tsx';
import { AdminPhase2Tab } from './admin/AdminPhase2Tab.tsx';
import { AdminPhase3Tab } from './admin/AdminPhase3Tab.tsx';
import { AdminPhase4Tab } from './admin/AdminPhase4Tab.tsx';
import { AdminEndgameWorldTab } from './admin/AdminEndgameWorldTab.tsx';
import { AdminAnalyticsDashboardTab } from './admin/AdminAnalyticsDashboardTab.tsx';
import { AdminStorageTab } from './admin/AdminStorageTab.tsx';
import { OAuthButtons } from './OAuthButtons.tsx';
import type {
  AcademyUser,
  AdminRevenueMetrics,
  AdminUserRow,
  AuditLogEntry,
  Opening,
  PointsSummary,
} from '../../chess/types.ts';

interface AdminViewProps {
  user: AcademyUser;
  onRefreshOpenings: () => void;
  onRefreshSiteConfig?: () => void;
  onReplaceUser?: (next: AcademyUser) => void;
  onOwnPointsChanged?: (summary: PointsSummary, pointsBalance: number) => void;
  onExitAdmin?: () => void;
  onToggleTheme?: () => void;
}

type AdminTab =
  | 'control_room'
  | 'overview'
  | 'revenue'
  | 'pricing'
  | 'analytics'
  | 'engagement'
  | 'users'
  | 'support'
  | 'moderation'
  | 'communications'
  | 'openings'
  | 'opening_guides'
  | 'tutorials'
  | 'puzzles'
  | 'games'
  | 'quality'
  | 'ai_assistant'
  | 'lesson_builder'
  | 'chess_studio'
  | 'productivity'
  | 'seo'
  | 'media'
  | 'emails'
  | 'announcements'
  | 'platform'
  | 'feature_flags'
  | 'feature_unlocks'
  | 'appearance'
  | 'learning_engagement'
  | 'coach_analyzer'
  | 'phase3_gamification'
  | 'adventure_control'
  | 'endgame_world'
  | 'tournaments'
  | 'ops_tools'
  | 'protection'
  | 'security'
  | 'backups'
  | 'storage'
  | 'automations'
  | 'settings'
  | 'audit';

interface NavGroup {
  heading: string;
  items: { id: AdminTab; label: string; desc: string; icon: typeof LayoutDashboard; perm: string }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    heading: 'Command & Insights',
    items: [
      { id: 'control_room', label: 'Control Room', desc: 'Live activity, health & emergency switches', icon: Radio, perm: 'dashboard.view' },
      { id: 'overview', label: 'Dashboard', desc: 'Academy KPIs, growth & health', icon: LayoutDashboard, perm: 'dashboard.view' },
      { id: 'revenue', label: 'Business & Revenue', desc: 'MRR, ARR, promos, trials & refunds', icon: DollarSign, perm: 'revenue.view' },
      { id: 'pricing', label: 'Subscriptions & Pricing', desc: 'Adjust plan prices, trials & tiers', icon: CreditCard, perm: 'billing.manage' },
      { id: 'analytics', label: 'Analytics & Reports', desc: 'Retention, engagement & exports', icon: BarChart3, perm: 'analytics.view' },
    ],
  },
  {
    heading: 'People & Engagement',
    items: [
      { id: 'engagement', label: 'Engagement & Events', desc: 'Challenges, tournaments, badges & paths', icon: Trophy, perm: 'points.manage' },
      { id: 'users', label: 'User Management', desc: 'Accounts, roles, unlocks & preview', icon: Users, perm: 'users.manage' },
      { id: 'support', label: 'Support Desk', desc: 'Member tickets, replies & notes', icon: LifeBuoy, perm: 'moderation.manage' },
      { id: 'communications', label: 'Communications & Inbox', desc: 'Broadcasts, campaigns & admin inbox', icon: Mail, perm: 'emails.manage' },
      { id: 'moderation', label: 'Community & Moderation', desc: 'Approvals, reports & spam rules', icon: MessageSquareWarning, perm: 'moderation.manage' },
    ],
  },
  {
    heading: 'AI & Chess Studio',
    items: [
      { id: 'ai_assistant', label: 'AI Admin Assistant', desc: 'Generate, check & approve content', icon: Sparkles, perm: 'ai.manage' },
      { id: 'lesson_builder', label: 'Visual Lesson Builder', desc: 'No-code interactive lesson studio', icon: Wand2, perm: 'tutorials.manage' },
      { id: 'chess_studio', label: 'Chess Studio & Trainers', desc: 'Board editor, FEN, PGN & blindfold', icon: Grid, perm: 'tutorials.manage' },
      { id: 'quality', label: 'Content Quality Control', desc: 'Scan illegal moves, FENs & SEO', icon: SearchCheck, perm: 'tutorials.manage' },
    ],
  },
  {
    heading: 'Curriculum',
    items: [
      { id: 'openings', label: 'Opening Explorer', desc: 'Library access & reward points', icon: Coins, perm: 'openings.manage' },
      { id: 'opening_guides', label: 'Opening Guides', desc: '38 strategy guides, validation & analytics', icon: BookOpen, perm: 'openings.manage' },
      { id: 'tutorials', label: 'Lessons & Courses', desc: 'Guided tutorials & quizzes', icon: BookOpen, perm: 'tutorials.manage' },
      { id: 'puzzles', label: 'Chess Puzzles', desc: 'Tactical library & daily puzzle', icon: Puzzle, perm: 'puzzles.manage' },
      { id: 'games', label: 'Game Library (PGN)', desc: 'Classic games & commentary', icon: Library, perm: 'games.manage' },
    ],
  },
  {
    heading: 'Growth & Productivity',
    items: [
      { id: 'productivity', label: 'Productivity Tools', desc: 'Calendar, tasks, diffs, docs & exports', icon: Briefcase, perm: 'dashboard.view' },
      { id: 'seo', label: 'SEO Management', desc: 'Meta tags, sitemap, robots & redirects', icon: Globe, perm: 'seo.manage' },
      { id: 'media', label: 'Media Library', desc: 'Images, diagrams & assets', icon: Image, perm: 'media.manage' },
      { id: 'emails', label: 'Email Templates', desc: 'Automated notification copy', icon: Mail, perm: 'emails.manage' },
      { id: 'announcements', label: 'Announcements', desc: 'Live site-wide banners', icon: Megaphone, perm: 'announcements.manage' },
    ],
  },
  {
    heading: 'Protection & System',
    items: [
      { id: 'protection', label: 'Website Protection', desc: 'IP rules, approvals & backup verify', icon: ShieldCheck, perm: 'security.manage' },
      { id: 'feature_flags', label: 'Feature Flags', desc: 'Live toggles, rollouts & targeting', icon: Flag, perm: 'settings.manage' },
      { id: 'feature_unlocks', label: 'Feature Unlocks', desc: 'Lock/unlock tools, points cost & Pro access', icon: LockKeyhole, perm: 'settings.manage' },
      { id: 'appearance', label: 'Appearance & Themes', desc: 'Classic/Cartoon modes, presets & piece art', icon: Palette, perm: 'settings.manage' },
      { id: 'learning_engagement', label: 'Learning & Engagement', desc: 'Daily puzzles, rewards, skills & paths', icon: Puzzle, perm: 'settings.manage' },
      { id: 'coach_analyzer', label: 'Coach & Analyzer', desc: 'AI Coach limits, Game Analyzer & Reports', icon: Bot, perm: 'settings.manage' },
      { id: 'phase3_gamification', label: 'Avatars & Adventure', desc: 'Customization, worlds & star progression', icon: Sparkles, perm: 'settings.manage' },
      { id: 'adventure_control', label: 'Adventure Control Center', desc: 'Worlds, levels, chess validator, events, players & analytics', icon: Globe, perm: 'adventure.view' },
      { id: 'endgame_world', label: 'Endgame World', desc: '10 endgame levels, FEN validator, star rules & stats', icon: Swords, perm: 'settings.manage' },
      { id: 'tournaments', label: 'Tournaments & Divisions', desc: 'Weekly events, divisions, prizes & anti-cheat', icon: Trophy, perm: 'settings.manage' },
      { id: 'ops_tools', label: 'Ops & Diagnostics', desc: 'Bulk grants, DB inspector & webhooks', icon: Wrench, perm: 'dashboard.view' },
      { id: 'platform', label: 'AI, Engine & Billing', desc: 'Coach, difficulty, plans & coupons', icon: Bot, perm: 'ai.manage' },
      { id: 'security', label: 'Security & Sessions', desc: 'Policies, logins & active sessions', icon: Shield, perm: 'security.manage' },
      { id: 'backups', label: 'Database & Backups', desc: 'Snapshots, restore & exports', icon: Database, perm: 'backups.manage' },
      { id: 'storage', label: 'Storage Management', desc: 'Audit assets, budget alerts & GCS policies', icon: HardDrive, perm: 'backups.manage' },
      { id: 'automations', label: 'Automation Rules', desc: 'Scheduled jobs & manual runs', icon: Zap, perm: 'automations.manage' },
      { id: 'settings', label: 'Global Site Settings', desc: 'Branding, maintenance & lockdown', icon: Settings, perm: 'settings.manage' },
      { id: 'audit', label: 'Admin Activity Logs', desc: 'Full staff mutation history', icon: History, perm: 'audit.view' },
    ],
  },
];

const ALL_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

const WIDGET_LABELS: { key: string; label: string }[] = [
  { key: 'kpis', label: 'Core KPIs' },
  { key: 'revenueChart', label: 'Revenue Trend' },
  { key: 'tierMix', label: 'User Tier Mix' },
  { key: 'popularOpenings', label: 'Popular Openings' },
  { key: 'topTutorials', label: 'Top Tutorials' },
  { key: 'recentUsers', label: 'Recent Registrations' },
  { key: 'recentAudit', label: 'Recent Activity' },
  { key: 'readiness', label: 'System Health & SEO' },
];

export const AdminView: React.FC<AdminViewProps> = ({
  user,
  onRefreshOpenings,
  onRefreshSiteConfig,
  onReplaceUser,
  onOwnPointsChanged,
  onExitAdmin,
  onToggleTheme,
}) => {
  const [tab, setTab] = useState<AdminTab>('control_room');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [roleId, setRoleId] = useState<string>(user.role);
  const [permsLoaded, setPermsLoaded] = useState(false);
  const [allOpenings, setAllOpenings] = useState<Opening[]>([]);
  const [studioFenForLesson, setStudioFenForLesson] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Global search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<{ type: string; id: string; title: string; subtitle: string; tab: string }[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);

  // Widget customization
  const [showWidgetsMenu, setShowWidgetsMenu] = useState(false);
  const [widgets, setWidgets] = useState<Record<string, boolean>>({
    kpis: true,
    revenueChart: true,
    tierMix: true,
    popularOpenings: true,
    topTutorials: true,
    recentUsers: true,
    recentAudit: true,
    readiness: true,
  });

  // Admin login gate state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  // Overview data
  const [dashStats, setDashStats] = useState<{
    totalUsers: number;
    premiumUsers: number;
    freeUsers: number;
    dau: number;
    wau: number;
    mau: number;
    activeSessions: number;
    activeRooms: number;
    tutorialsCompleted: number;
    totalGames: number;
    avgProgressPct: number;
    mrrCents: number;
    retention7dPct: number;
  } | null>(null);
  const [masterStats, setMasterStats] = useState<{
    activeToday: number;
    activeWeek: number;
    activeMonth: number;
    newRegs7d: number;
    totalOpenings: number;
    totalLessons: number;
    totalPuzzles: number;
    totalGamesLib: number;
    pendingApprovals: number;
    reportedItems: number;
    failedLogins24h: number;
    totalBackups: number;
    missingMeta: number;
    indexedPages: number;
  } | null>(null);
  const [popularOpenings, setPopularOpenings] = useState<{ id: string; name: string; eco: string; premium: boolean; unlocks: number }[]>([]);
  const [topTutorials, setTopTutorials] = useState<{ id: string; title: string; category: string; difficulty: string; published: boolean; completions: number }[]>([]);
  const [siteStatus, setSiteStatus] = useState<{ maintenanceMode: boolean; emergencyLockdown: boolean; registrationEnabled: boolean } | null>(null);
  const [overviewRev, setOverviewRev] = useState<AdminRevenueMetrics | null>(null);
  const [recentRegs, setRecentRegs] = useState<AdminUserRow[]>([]);
  const [recentAudit, setRecentAudit] = useState<AuditLogEntry[]>([]);
  const [health, setHealth] = useState<{
    database: string;
    websocketRooms: number;
    aiCoachConfigured: boolean;
    aiCoachEnabled: boolean;
  } | null>(null);
  const [auditEntries, setAuditEntries] = useState<AuditLogEntry[]>([]);
  const [auditFilter, setAuditFilter] = useState('');

  const notify = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3500);
  };

  const hasPerm = (p: string) => permissions.includes('*') || permissions.includes(p);

  const refreshOpeningsAll = async () => {
    onRefreshOpenings();
    try {
      const res = await academyApi.getOpenings(true);
      setAllOpenings(res.openings);
    } catch {
      // ignore
    }
  };

  const loadDashboard = async () => {
    setRefreshing(true);
    try {
      const [d, m, ops, rev] = await Promise.all([
        academyApi.adminDashboard(),
        academyApi.adminMasterOverview().catch(() => null),
        academyApi.getOpenings(true),
        academyApi.adminRevenue('30d').catch(() => null),
      ]);
      setDashStats(d.stats);
      setRecentRegs(d.recentRegistrations);
      setRecentAudit(d.recentAudit);
      setHealth(d.systemHealth);
      setAllOpenings(ops.openings);
      if (rev) setOverviewRev(rev.metrics);
      if (m) {
        setMasterStats(m.stats);
        setPopularOpenings(m.popularOpenings);
        setTopTutorials(m.topTutorials);
        setSiteStatus(m.siteStatus);
        if (Object.keys(m.widgets || {}).length > 0) {
          setWidgets((prev) => ({ ...prev, ...m.widgets }));
        }
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load dashboard.');
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    let active = true;
    setPermsLoaded(false);
    (async () => {
      try {
        const p = await academyApi.adminMyPermissions();
        if (!active) return;
        setPermissions(p.permissions);
        setRoleId(p.roleId);
        if (p.permissions.includes('*') || p.permissions.includes('dashboard.view')) {
          await loadDashboard();
        }
      } catch {
        if (active) setPermissions([]);
      } finally {
        if (active) setPermsLoaded(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [user.id, user.role]);

  useEffect(() => {
    if (tab === 'audit' && hasPerm('audit.view')) {
      academyApi.adminAuditLog().then((r) => setAuditEntries(r.entries)).catch(() => {});
    }
  }, [tab, permissions]);

  // Debounced Global Search
  useEffect(() => {
    if (searchQuery.trim().length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = window.setTimeout(() => {
      academyApi
        .adminGlobalSearch(searchQuery.trim())
        .then((r) => {
          setSearchResults(r.results);
          setSearchOpen(true);
        })
        .catch(() => {});
    }, 220);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  const toggleWidget = async (key: string) => {
    const next = { ...widgets, [key]: widgets[key] === false };
    setWidgets(next);
    try {
      await academyApi.adminSaveWidgets(next);
      notify('Dashboard layout saved.');
    } catch {
      // ignore
    }
  };

  const handleAdminSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setSigningIn(true);
    setLoginError(null);
    try {
      const res = await academyApi.login(loginEmail, loginPassword);
      setAcademyToken(res.token);
      onReplaceUser?.(res.user);
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setSigningIn(false);
    }
  };

  if (!permsLoaded) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center bg-slate-50 dark:bg-[#101827]">
        <div className="text-center">
          <ShieldCheck className="mx-auto h-9 w-9 text-[#E5B85C]" />
          <p className="mt-3 text-sm font-medium text-slate-600 dark:text-[#AAB7C9]">
            Verifying administrator permissions...
          </p>
        </div>
      </div>
    );
  }

  if (user.role !== 'admin' && !hasPerm('dashboard.view')) {
    return (
      <div className="flex min-h-[calc(100vh-3.5rem)] items-center justify-center bg-slate-50 p-4 dark:bg-[#101827]">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-xl dark:border-slate-700/60 dark:bg-[#182235]">
          <div className="text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#E5B85C]/15">
              <ShieldCheck className="h-6 w-6 text-[#C6922B] dark:text-[#E5B85C]" />
            </div>
            <h1 className="mt-4 text-xl font-bold text-slate-900 dark:text-[#F8FAFC]">
              Chess Master Admin
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-[#AAB7C9]">
              This account ({user.email}) does not have administrator access. Sign in with an authorized account using Google, iCloud, or email.
            </p>
          </div>
          <div className="mt-6">
            <OAuthButtons
              onSuccess={(_tok, nextUser) => onReplaceUser?.(nextUser)}
              onError={setLoginError}
              disabled={signingIn}
            />
          </div>
          <div className="my-5 flex items-center gap-3 text-[11px] font-medium uppercase tracking-wider text-slate-400">
            <span className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
            Or sign in with email
            <span className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
          </div>
          <form onSubmit={handleAdminSignIn} className="space-y-3">
            <input
              type="email"
              required
              value={loginEmail}
              onChange={(e) => setLoginEmail(e.target.value)}
              placeholder="Admin email"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#E5B85C] focus:outline-none dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
            />
            <input
              type="password"
              required
              value={loginPassword}
              onChange={(e) => setLoginPassword(e.target.value)}
              placeholder="Password"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#E5B85C] focus:outline-none dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
            />
            {loginError && (
              <p className="rounded-lg bg-red-500/15 px-3 py-2 text-xs font-medium text-red-600 dark:text-[#EF4444]">
                {loginError}
              </p>
            )}
            <button
              type="submit"
              disabled={signingIn}
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 transition hover:border-[#E5B85C] dark:border-slate-700 dark:bg-[#202D42] dark:text-[#F8FAFC]"
            >
              Sign in to Admin
            </button>
          </form>
          {onExitAdmin && (
            <button
              type="button"
              onClick={onExitAdmin}
              className="mt-4 inline-flex w-full items-center justify-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-[#AAB7C9] dark:hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Return to Academy
            </button>
          )}
        </div>
      </div>
    );
  }

  const activeItem = ALL_ITEMS.find((i) => i.id === tab) || ALL_ITEMS[0];
  const pieData = dashStats
    ? [
        { name: 'Free Users', value: Math.max(0, dashStats.freeUsers) },
        { name: 'Premium Users', value: Math.max(0, dashStats.premiumUsers) },
      ]
    : [];
  const filteredAudit = auditFilter.trim()
    ? auditEntries.filter(
        (a) =>
          a.action.toLowerCase().includes(auditFilter.toLowerCase()) ||
          a.actorName.toLowerCase().includes(auditFilter.toLowerCase()) ||
          a.target.toLowerCase().includes(auditFilter.toLowerCase()) ||
          a.details.toLowerCase().includes(auditFilter.toLowerCase())
      )
    : auditEntries;

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between overflow-y-auto">
      <div className="space-y-5 p-4">
        <div className="flex items-center justify-between px-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E5B85C]/15">
              <Crown className="h-5 w-5 text-[#C6922B] dark:text-[#E5B85C]" />
            </div>
            <div>
              <p className="text-xs font-extrabold tracking-wide text-slate-900 dark:text-[#F8FAFC]">CHESS MASTER ADMIN</p>
              <p className="text-[11px] font-medium text-slate-500 dark:text-[#AAB7C9] capitalize">
                {roleId.replace(/_/g, ' ')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="rounded-lg p-1 text-slate-400 hover:text-slate-900 lg:hidden dark:hover:text-white"
            aria-label="Close sidebar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="space-y-4">
          {NAV_GROUPS.map((group) => {
            const items = group.items.filter((i) => hasPerm(i.perm));
            if (items.length === 0) return null;
            return (
              <div key={group.heading} className="space-y-0.5">
                <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-widest text-slate-400 dark:text-slate-500">
                  {group.heading}
                </p>
                {items.map(({ id, label, icon: Icon }) => {
                  const active = tab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setTab(id);
                        setMobileNavOpen(false);
                      }}
                      className={`flex w-full items-center justify-between rounded-xl px-3 py-1.5 text-left text-xs font-semibold transition ${
                        active
                          ? 'bg-[#E5B85C] text-[#101827] shadow-sm'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-[#AAB7C9] dark:hover:bg-[#202D42] dark:hover:text-[#F8FAFC]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 truncate">
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{label}</span>
                      </span>
                      {active && <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-70" />}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-slate-200 p-4 space-y-3 dark:border-slate-800">
        <div className="flex items-center gap-2.5 px-1">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-[#E5B85C] dark:bg-[#202D42]">
            {user.name.slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-slate-900 dark:text-[#F8FAFC]">{user.name}</p>
            <p className="truncate text-[11px] text-slate-500 dark:text-[#AAB7C9]">{user.email}</p>
          </div>
        </div>
        {onExitAdmin && (
          <button
            type="button"
            onClick={onExitAdmin}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-[#E5B85C] dark:border-slate-700 dark:bg-[#202D42] dark:text-[#F8FAFC]"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Academy
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-[#101827] dark:text-[#F8FAFC]">
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white lg:sticky lg:top-0 lg:block lg:h-screen dark:border-slate-800 dark:bg-[#141D2E]">
        {sidebarContent}
      </aside>

      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/60" onClick={() => setMobileNavOpen(false)} />
          <aside className="relative z-10 h-full w-64 border-r border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#141D2E]">
            {sidebarContent}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-sm sm:px-6 dark:border-slate-800 dark:bg-[#101827]/95">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden dark:text-[#AAB7C9] dark:hover:bg-[#182235]"
              aria-label="Open admin navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-base font-bold text-slate-900 sm:text-lg dark:text-[#F8FAFC]">
                {activeItem.label}
              </h1>
              <p className="hidden truncate text-xs text-slate-500 sm:block dark:text-[#AAB7C9]">
                {activeItem.desc}
              </p>
            </div>
          </div>

          {/* Global Admin Search */}
          <div className="relative hidden md:block w-72">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onFocus={() => searchResults.length > 0 && setSearchOpen(true)}
              onBlur={() => window.setTimeout(() => setSearchOpen(false), 180)}
              placeholder="Search users, openings, puzzles..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-xs text-slate-900 focus:border-[#E5B85C] focus:outline-none dark:border-slate-700 dark:bg-[#182235] dark:text-[#F8FAFC]"
            />
            {searchOpen && searchResults.length > 0 && (
              <div className="absolute right-0 mt-1.5 w-80 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-[#182235]">
                {searchResults.map((r) => (
                  <button
                    key={`${r.type}-${r.id}`}
                    type="button"
                    onMouseDown={() => {
                      setTab(r.tab as AdminTab);
                      setSearchOpen(false);
                      setSearchQuery('');
                    }}
                    className="flex w-full items-center justify-between gap-2 border-b border-slate-100 px-3 py-2 text-left text-xs last:border-0 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-[#202D42]"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-900 dark:text-[#F8FAFC]">{r.title}</p>
                      <p className="truncate text-[11px] text-slate-500">{r.subtitle}</p>
                    </div>
                    <span className="shrink-0 text-[10px] font-semibold uppercase text-amber-600 dark:text-[#E5B85C]">
                      {r.type}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {toast && (
              <span className="hidden rounded-lg border border-[#E5B85C]/50 bg-[#E5B85C]/15 px-3 py-1.5 text-xs font-semibold text-amber-800 xl:inline-block dark:text-[#E5B85C]">
                {toast}
              </span>
            )}
            {tab === 'overview' && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowWidgetsMenu((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#E5B85C] dark:border-slate-700 dark:bg-[#182235] dark:text-[#F8FAFC]"
                  title="Customize Dashboard"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Widgets</span>
                </button>
                {showWidgetsMenu && (
                  <div className="absolute right-0 mt-1.5 w-56 rounded-xl border border-slate-200 bg-white p-3 shadow-2xl space-y-2 z-40 dark:border-slate-700 dark:bg-[#182235]">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Customize Widgets</p>
                    {WIDGET_LABELS.map((w) => (
                      <label key={w.key} className="flex items-center gap-2 text-xs cursor-pointer">
                        <input
                          type="checkbox"
                          checked={widgets[w.key] !== false}
                          onChange={() => void toggleWidget(w.key)}
                        />
                        {w.label}
                      </label>
                    ))}
                  </div>
                )}
              </div>
            )}
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#E5B85C] dark:border-slate-700 dark:bg-[#182235] dark:text-[#F8FAFC]"
              title="Open Command Palette (Cmd/Ctrl+K)"
            >
              <Command className="h-3.5 w-3.5 text-[#E5B85C]" />
              <span className="hidden sm:inline">⌘K</span>
            </button>
            <button
              type="button"
              onClick={() => void loadDashboard()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#E5B85C] dark:border-slate-700 dark:bg-[#182235] dark:text-[#F8FAFC]"
              title="Refresh data"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
            {onToggleTheme && (
              <button
                type="button"
                onClick={onToggleTheme}
                className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-[#AAB7C9] dark:hover:bg-[#182235]"
                aria-label="Toggle color theme"
              >
                {user.preferences.themeMode === 'dark' ? (
                  <Sun className="h-4 w-4 text-[#E5B85C]" />
                ) : (
                  <Moon className="h-4 w-4" />
                )}
              </button>
            )}
          </div>
        </header>

        {/* Active Lockdown / Maintenance Indicator */}
        {siteStatus && (siteStatus.emergencyLockdown || siteStatus.maintenanceMode) && (
          <div className="flex items-center justify-between gap-3 border-b border-red-500/30 bg-red-500/10 px-6 py-2 text-xs font-semibold text-red-700 dark:text-red-300">
            <span className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4" />
              {siteStatus.emergencyLockdown
                ? 'Emergency Lockdown is ACTIVE — non-admin users are blocked.'
                : 'Maintenance Mode is ACTIVE — learners see the maintenance notice.'}
            </span>
            <button type="button" onClick={() => setTab('settings')} className="underline">
              Manage
            </button>
          </div>
        )}

        {toast && (
          <div className="mx-4 mt-3 rounded-xl border border-[#E5B85C]/50 bg-[#E5B85C]/15 px-3.5 py-2 text-xs font-semibold text-amber-800 xl:hidden dark:text-[#E5B85C]">
            {toast}
          </div>
        )}

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 space-y-6">
          {tab === 'overview' && dashStats && (
            <div className="space-y-6">
              {widgets.kpis !== false && (
                <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                  {[
                    { label: 'Total Registered Users', value: dashStats.totalUsers.toLocaleString(), sub: `${dashStats.premiumUsers} Pro · ${dashStats.freeUsers} Free · +${masterStats?.newRegs7d ?? 0} this wk`, tone: 'default' },
                    { label: 'Active Today / Wk / Mo', value: `${masterStats?.activeToday ?? dashStats.dau} / ${masterStats?.activeWeek ?? dashStats.wau} / ${masterStats?.activeMonth ?? dashStats.mau}`, sub: `${dashStats.retention7dPct}% 7-day retention`, tone: 'green' },
                    { label: 'Monthly Recurring Revenue', value: `$${(dashStats.mrrCents / 100).toFixed(2)}`, sub: `ARR $${((dashStats.mrrCents * 12) / 100).toFixed(2)}`, tone: 'gold' },
                    { label: 'Lessons, Openings & Puzzles', value: `${masterStats?.totalLessons ?? 0} / ${allOpenings.length} / ${masterStats?.totalPuzzles ?? 0}`, sub: `${masterStats?.totalGamesLib ?? 0} PGN games archived`, tone: 'default' },
                    { label: 'Pending Approvals', value: String(masterStats?.pendingApprovals ?? 0), sub: `${masterStats?.reportedItems ?? 0} reported/flagged items`, tone: (masterStats?.reportedItems ?? 0) > 0 ? 'gold' : 'default' },
                    { label: 'Failed Logins (24h)', value: String(masterStats?.failedLogins24h ?? 0), sub: `${dashStats.activeSessions} active sessions`, tone: 'default' },
                    { label: 'SEO Health', value: `${masterStats?.indexedPages ?? 0} pages`, sub: `${masterStats?.missingMeta ?? 0} missing meta items`, tone: 'green' },
                    { label: 'System & Backups', value: health?.database === 'healthy' ? 'Operational' : 'Check', sub: `${masterStats?.totalBackups ?? 0} DB snapshots saved`, tone: health?.database === 'healthy' ? 'green' : 'default' },
                  ].map((card) => (
                    <div
                      key={card.label}
                      className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#182235]"
                    >
                      <p className="text-[11px] font-medium text-slate-500 dark:text-[#AAB7C9]">{card.label}</p>
                      <p
                        className={`mt-1.5 text-2xl font-bold tabular-nums tracking-tight ${
                          card.tone === 'gold'
                            ? 'text-amber-600 dark:text-[#E5B85C]'
                            : card.tone === 'green'
                              ? 'text-emerald-600 dark:text-[#22C55E]'
                              : 'text-slate-900 dark:text-[#F8FAFC]'
                        }`}
                      >
                        {card.value}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-400 dark:text-[#AAB7C9]/80">{card.sub}</p>
                    </div>
                  ))}
                </div>
              )}

              {(widgets.revenueChart !== false || widgets.tierMix !== false) && (
                <div className="grid gap-4 lg:grid-cols-3">
                  {widgets.revenueChart !== false && (
                    <div className={`${widgets.tierMix !== false ? 'lg:col-span-2' : 'lg:col-span-3'} rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/60 dark:bg-[#182235]`}>
                      <div className="mb-3 flex items-center justify-between">
                        <div>
                          <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Revenue Trend (30 Days)</h3>
                          <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">Subscriptions &amp; opening course sales</p>
                        </div>
                        <button type="button" onClick={() => setTab('revenue')} className="text-xs font-semibold text-amber-600 hover:underline dark:text-[#E5B85C]">
                          Full report →
                        </button>
                      </div>
                      <div className="h-56 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart data={overviewRev?.revenueSeries || []}>
                            <defs>
                              <linearGradient id="ovGold" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#E5B85C" stopOpacity={0.35} />
                                <stop offset="95%" stopColor="#E5B85C" stopOpacity={0} />
                              </linearGradient>
                            </defs>
                            <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                            <XAxis dataKey="date" tick={{ fill: '#94A3B8', fontSize: 11 }} />
                            <YAxis tick={{ fill: '#94A3B8', fontSize: 11 }} tickFormatter={(v) => `$${v}`} />
                            <Tooltip
                              contentStyle={{ backgroundColor: '#101827', borderColor: '#334155', borderRadius: 10, fontSize: 12 }}
                              formatter={(val: unknown) => [`$${Number(val).toFixed(2)}`, 'Revenue']}
                            />
                            <Area type="monotone" dataKey="revenueDollars" stroke="#E5B85C" strokeWidth={2} fill="url(#ovGold)" />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  )}

                  {widgets.tierMix !== false && (
                    <div className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-col dark:border-slate-700/60 dark:bg-[#182235]">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">User Tier Mix</h3>
                      <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">Free vs Premium members</p>
                      <div className="h-44 w-full mt-2">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie data={pieData} dataKey="value" nameKey="name" innerRadius={46} outerRadius={68} paddingAngle={3}>
                              <Cell fill="#475569" />
                              <Cell fill="#E5B85C" />
                            </Pie>
                            <Tooltip contentStyle={{ backgroundColor: '#101827', borderColor: '#334155', borderRadius: 10, fontSize: 12 }} />
                          </PieChart>
                        </ResponsiveContainer>
                      </div>
                      <div className="mt-auto grid grid-cols-2 gap-2 pt-2 text-xs">
                        <div className="flex items-center gap-2">
                          <span className="h-2.5 w-2.5 rounded-full bg-slate-500" />
                          <span className="text-slate-600 dark:text-[#AAB7C9]">Free: <strong className="text-slate-900 tabular-nums dark:text-[#F8FAFC]">{dashStats.freeUsers}</strong></span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="h-2.5 w-2.5 rounded-full bg-[#E5B85C]" />
                          <span className="text-slate-600 dark:text-[#AAB7C9]">Pro: <strong className="text-amber-600 tabular-nums dark:text-[#E5B85C]">{dashStats.premiumUsers}</strong></span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {(widgets.popularOpenings !== false || widgets.topTutorials !== false) && (
                <div className="grid gap-4 lg:grid-cols-2">
                  {widgets.popularOpenings !== false && (
                    <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/60 dark:bg-[#182235]">
                      <div className="mb-3 flex items-center justify-between">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Most Popular Openings</h3>
                        <button type="button" onClick={() => setTab('openings')} className="text-xs font-semibold text-amber-600 hover:underline dark:text-[#E5B85C]">Manage</button>
                      </div>
                      <div className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
                        {popularOpenings.map((o) => (
                          <div key={o.id} className="flex items-center justify-between py-2.5">
                            <span className="font-semibold text-slate-900 dark:text-[#F8FAFC]">{o.name} <span className="font-mono text-[11px] font-normal text-slate-400">{o.eco}</span></span>
                            <span className="tabular-nums text-amber-600 dark:text-[#E5B85C] font-semibold">{o.unlocks} unlocks</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {widgets.topTutorials !== false && (
                    <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/60 dark:bg-[#182235]">
                      <div className="mb-3 flex items-center justify-between">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Top Tutorials &amp; Guides</h3>
                        <button type="button" onClick={() => setTab('tutorials')} className="text-xs font-semibold text-amber-600 hover:underline dark:text-[#E5B85C]">Manage</button>
                      </div>
                      <div className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
                        {topTutorials.map((t) => (
                          <div key={t.id} className="flex items-center justify-between py-2.5">
                            <div className="min-w-0 pr-2">
                              <p className="truncate font-semibold text-slate-900 dark:text-[#F8FAFC]">{t.title}</p>
                              <p className="text-[11px] text-slate-400">{t.category} · {t.difficulty}</p>
                            </div>
                            <span className="shrink-0 tabular-nums text-emerald-600 dark:text-[#22C55E] font-semibold">{t.completions} done</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="grid gap-4 lg:grid-cols-3">
                {widgets.recentUsers !== false && (
                  <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/60 dark:bg-[#182235]">
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Recent Registrations</h3>
                      <button type="button" onClick={() => setTab('users')} className="text-xs font-semibold text-amber-600 hover:underline dark:text-[#E5B85C]">View all</button>
                    </div>
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                      {recentRegs.map((u) => (
                        <div key={u.id} className="flex items-center justify-between py-2.5">
                          <div className="min-w-0 pr-2">
                            <p className="truncate font-semibold text-slate-900 dark:text-[#F8FAFC]">{u.name}</p>
                            <p className="truncate text-[11px] text-slate-500 dark:text-[#AAB7C9]">{u.email}</p>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="font-mono font-semibold text-amber-600 tabular-nums dark:text-[#E5B85C]">{u.pointsBalance} pts</p>
                            <p className="text-[11px] capitalize text-slate-400">{u.subscription}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {widgets.recentAudit !== false && (
                  <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/60 dark:bg-[#182235]">
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC] flex items-center gap-1.5">
                        <Activity className="h-4 w-4 text-[#E5B85C]" /> Recent Activity
                      </h3>
                      <button type="button" onClick={() => setTab('audit')} className="text-xs font-semibold text-amber-600 hover:underline dark:text-[#E5B85C]">Audit log</button>
                    </div>
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                      {recentAudit.slice(0, 6).map((a) => (
                        <div key={a.id} className="py-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate font-mono text-[11px] font-semibold text-amber-700 dark:text-[#E5B85C]">{a.action}</span>
                            <span className="shrink-0 text-[11px] text-slate-400 tabular-nums">{new Date(a.createdAt).toLocaleDateString()}</span>
                          </div>
                          <p className="truncate text-[11px] text-slate-500 dark:text-[#AAB7C9]">{a.actorName} · {a.target}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {widgets.readiness !== false && (
                  <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-700/60 dark:bg-[#182235]">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC] flex items-center gap-1.5">
                      <Database className="h-4 w-4 text-[#E5B85C]" /> Platform Readiness
                    </h3>
                    {[
                      { label: 'SQLite Database', value: health?.database === 'healthy' ? 'Connected' : 'Check', ok: health?.database === 'healthy' },
                      { label: 'Registrations', value: siteStatus?.registrationEnabled === false ? 'Paused' : 'Open', ok: siteStatus?.registrationEnabled !== false },
                      { label: 'Live Rooms Socket', value: `${health?.websocketRooms ?? 0} active`, ok: true },
                      { label: 'AI Coach', value: health?.aiCoachConfigured ? (health.aiCoachEnabled ? 'Enabled' : 'Paused') : 'No Key', ok: Boolean(health?.aiCoachConfigured && health?.aiCoachEnabled) },
                      { label: 'SEO Issues', value: `${masterStats?.missingMeta ?? 0} flagged`, ok: (masterStats?.missingMeta ?? 0) === 0 },
                    ].map((item) => (
                      <div key={item.label} className="flex items-center justify-between border-b border-slate-100 pb-2 text-xs last:border-0 last:pb-0 dark:border-slate-800">
                        <span className="text-slate-600 dark:text-[#AAB7C9]">{item.label}</span>
                        <span className={`font-semibold ${item.ok ? 'text-emerald-600 dark:text-[#22C55E]' : 'text-amber-600 dark:text-[#E5B85C]'}`}>
                          {item.value}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'control_room' && (
            <AdminControlRoomTab
              onNotify={notify}
              onNavigateTab={(t) => setTab(t as AdminTab)}
              onRefreshSiteConfig={() => {
                onRefreshSiteConfig?.();
                void loadDashboard();
              }}
            />
          )}
          {(tab === 'revenue' || tab === 'analytics') && (
            <div className="space-y-6">
              {tab === 'analytics' && (
                <AdminAnalyticsDashboardTab onNavigateTab={(t) => setTab(t as AdminTab)} />
              )}
              <AdminRevenueTab openings={allOpenings} onOpenPricing={() => setTab('pricing')} />
              {tab === 'revenue' && <AdminRevenueOpsPanel onNotify={notify} />}
            </div>
          )}
          {tab === 'pricing' && <AdminPricingTab onNotify={notify} />}
          {tab === 'engagement' && <AdminEngagementTab onNotify={notify} />}
          {tab === 'support' && <AdminSupportTab onNotify={notify} />}
          {tab === 'communications' && (
            <AdminCommunicationTab onNotify={notify} onNavigateTab={(t) => setTab(t as AdminTab)} />
          )}
          {tab === 'quality' && <AdminQualityControlTab onNotify={notify} />}
          {tab === 'productivity' && <AdminProductivityTab onNotify={notify} />}
          {tab === 'protection' && <AdminProtectionTab onNotify={notify} />}
          {tab === 'users' && (
            <AdminUsersTab
              openings={allOpenings}
              currentUserId={user.id}
              onNotify={notify}
              onOwnPointsChanged={onOwnPointsChanged}
            />
          )}
          {tab === 'moderation' && <AdminModerationTab onNotify={notify} />}
          {tab === 'openings' && (
            <AdminOpeningsPointsTab
              openings={allOpenings}
              currentUserId={user.id}
              boardTheme={user.preferences.boardTheme}
              pieceStyle={user.preferences.pieceStyle}
              onRefreshOpenings={() => void refreshOpeningsAll()}
              onNotify={notify}
              onOwnPointsChanged={onOwnPointsChanged}
            />
          )}
          {tab === 'opening_guides' && <AdminOpeningBreakdownsTab />}
          {tab === 'tutorials' && (
            <AdminTutorialsTab
              boardTheme={user.preferences.boardTheme}
              pieceStyle={user.preferences.pieceStyle}
              onNotify={notify}
            />
          )}
          {tab === 'puzzles' && <AdminPuzzlesTab preferences={user.preferences} onNotify={notify} />}
          {tab === 'games' && <AdminGamesTab onNotify={notify} />}
          {tab === 'ai_assistant' && <AdminAiAssistantTab preferences={user.preferences} onNotify={notify} />}
          {tab === 'lesson_builder' && (
            <AdminVisualLessonBuilder
              preferences={user.preferences}
              initialFen={studioFenForLesson}
              onNotify={notify}
            />
          )}
          {tab === 'chess_studio' && (
            <AdminChessStudioTab
              preferences={user.preferences}
              onNotify={notify}
              onSendFenToLesson={(fen) => {
                setStudioFenForLesson(fen);
                setTab('lesson_builder');
              }}
            />
          )}
          {(tab === 'seo' || tab === 'media' || tab === 'emails' || tab === 'announcements') && (
            <AdminGrowthTab initialSection={tab} onNotify={notify} />
          )}
          {tab === 'platform' && <AdminPlatformTab onNotify={notify} onOpenPricing={() => setTab('pricing')} />}
          {tab === 'feature_flags' && <AdminFeatureFlagsTab onNotify={notify} />}
          {tab === 'feature_unlocks' && <AdminFeatureUnlocksTab onNotify={notify} />}
          {tab === 'appearance' && <AdminAppearanceTab onNotify={notify} />}
          {tab === 'learning_engagement' && <AdminLearningEngagementTab />}
          {tab === 'coach_analyzer' && <AdminPhase2Tab />}
          {tab === 'phase3_gamification' && <AdminPhase3Tab />}
          {tab === 'adventure_control' && <AdminAdventureControlTab onNotify={notify} />}
          {tab === 'endgame_world' && <AdminEndgameWorldTab onNotify={notify} />}
          {tab === 'tournaments' && <AdminPhase4Tab onNotify={notify} />}
          {tab === 'ops_tools' && <AdminOpsToolsTab onNotify={notify} />}
          {tab === 'storage' && <AdminStorageTab onNotify={notify} />}
          {(tab === 'security' || tab === 'backups' || tab === 'automations' || tab === 'settings') && (
            <AdminOpsTab
              initialSection={tab}
              onNotify={notify}
              onSiteSettingsChanged={() => {
                onRefreshSiteConfig?.();
                void loadDashboard();
              }}
            />
          )}
          {tab === 'audit' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <input
                  value={auditFilter}
                  onChange={(e) => setAuditFilter(e.target.value)}
                  placeholder="Filter by action, actor, or target..."
                  className="w-full max-w-sm rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#182235] dark:text-[#F8FAFC]"
                />
                <span className="text-xs text-slate-500 tabular-nums dark:text-[#AAB7C9]">
                  {filteredAudit.length} entries
                </span>
              </div>
              <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#182235]">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-700 dark:text-[#AAB7C9]">
                    <tr>
                      <th className="py-2 pr-3 font-semibold">Timestamp</th>
                      <th className="py-2 pr-3 font-semibold">Actor</th>
                      <th className="py-2 pr-3 font-semibold">Action</th>
                      <th className="py-2 pr-3 font-semibold">Target</th>
                      <th className="py-2 font-semibold">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredAudit.map((a) => (
                      <tr key={a.id}>
                        <td className="py-2.5 pr-3 text-slate-400 tabular-nums whitespace-nowrap">{new Date(a.createdAt).toLocaleString()}</td>
                        <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-[#F8FAFC]">{a.actorName}</td>
                        <td className="py-2.5 pr-3 font-mono text-amber-700 dark:text-[#E5B85C]">{a.action}</td>
                        <td className="py-2.5 pr-3 text-slate-600 dark:text-[#AAB7C9]">{a.target}</td>
                        <td className="py-2.5 text-slate-500 dark:text-[#AAB7C9]">{a.details}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </main>
      </div>

      <AdminCommandPalette
        open={paletteOpen}
        items={NAV_GROUPS.flatMap((g) =>
          g.items
            .filter((i) => hasPerm(i.perm))
            .map((i) => ({ id: i.id, label: i.label, desc: i.desc, group: g.heading }))
        )}
        onClose={() => setPaletteOpen(false)}
        onSelect={(id) => setTab(id as AdminTab)}
      />
    </div>
  );
};
