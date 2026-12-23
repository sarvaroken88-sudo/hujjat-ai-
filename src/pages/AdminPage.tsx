import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bell,
  Bot,
  CheckCircle2,
  CreditCard,
  Eye,
  EyeOff,
  FileText,
  Globe,
  Home,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  RefreshCw,
  ScrollText,
  Search,
  Shield,
  Snowflake,
  Sparkles,
  TrendingUp,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { apiRequest, ApiError, setAdminToken } from '../lib/api';
import { formatDateTime, formatUzs, paymentStatusLabelUz } from '../lib/format';
import { useToast } from '../context/ToastContext';
import { SnowEffect } from '../components/SnowEffect';
import {
  DonutRingChart,
  DualCurveAreaChart,
  GradientBarChart,
  MiniSparkline,
} from '../components/AdminCharts';
import type { PaymentRecord, PlanCode, User } from '../types';

type AdminTab = 'overview' | 'market' | 'ai' | 'users' | 'payments' | 'logs' | 'security';
type AiProviderType = 'gemini' | 'openai_compatible';
type ThinkingLevel = 'minimal' | 'low' | 'medium';

interface AiConfig {
  provider: AiProviderType;
  providerLabel: string;
  model: string;
  baseUrl: string;
  apiKeyEnvVar: string;
  thinkingLevel: ThinkingLevel;
}

interface AiPreset {
  id: string;
  provider: AiProviderType;
  providerLabel: string;
  model: string;
  baseUrl: string;
  apiKeyEnvVar: string;
  description: string;
}

interface AiStatus {
  geminiConfigured: boolean;
  customEnvConfigured: boolean;
  activeReady: boolean;
}

interface MarketConfig {
  tamUsdMillions: number;
  samUsdMillions: number;
  somUsdMillions: number;
  targetUsersCount: number;
  avgArpuUzs: number;
  annualGrowthPct: number;
  note: string;
}

interface DashboardStats {
  totalUsers: number;
  totalDocuments: number;
  pendingPayments: number;
  totalRevenueUzs: number;
  highRiskDocuments: number;
  proAndBusinessUsers: number;
}

interface AnalyticsData {
  byRisk: { high: number; medium: number; low: number };
  byCategory: { name: string; count: number }[];
  byPlan: { free: number; pro: number; business: number };
  weeklySeries: { label: string; analyses: number; users: number }[];
  monthlySeries: { label: string; analyses: number; revenueUzs: number }[];
  marketConfig: MarketConfig;
}

interface AuditLogRecord {
  id: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  createdAt: string;
}

interface PlatformPublicSettings {
  cardNumber: string;
  cardHolder: string;
  bankDetails: string;
  supportEmail: string;
  supportPhone: string;
  allowRegistrations: boolean;
  adminUsername: string;
  snowEnabled: boolean;
  telegramBotUsername?: string;
  aiConfig: AiConfig;
  marketConfig: MarketConfig;
}

interface TelegramStatusInfo {
  tokenConfigured: boolean;
  adminChatConfigured: boolean;
  webhookSecretConfigured: boolean;
  autoPaymentSecretConfigured: boolean;
  ready: boolean;
}

const DEFAULT_MARKET: MarketConfig = {
  tamUsdMillions: 120,
  samUsdMillions: 38,
  somUsdMillions: 3.2,
  targetUsersCount: 250000,
  avgArpuUzs: 99000,
  annualGrowthPct: 34,
  note: '',
};

const DEFAULT_AI: AiConfig = {
  provider: 'gemini',
  providerLabel: 'Google Gemini',
  model: 'gemini-helium',
  baseUrl: '',
  apiKeyEnvVar: 'GEMINI_API_KEY',
  thinkingLevel: 'minimal',
};

export function AdminPage() {
  const { showToast: notify } = useToast();

  // Auth gate state
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [unlocked, setUnlocked] = useState(false);
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);

  // Shell UI state
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [snowEnabled, setSnowEnabled] = useState(true);
  const [donutMode, setDonutMode] = useState<'plan' | 'risk'>('risk');
  const [loadingData, setLoadingData] = useState(false);

  // Backend data
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [settings, setSettings] = useState<PlatformPublicSettings | null>(null);

  // AI provider state
  const [aiConfig, setAiConfig] = useState<AiConfig>(DEFAULT_AI);
  const [aiStatus, setAiStatus] = useState<AiStatus>({
    geminiConfigured: false,
    customEnvConfigured: false,
    activeReady: false,
  });
  const [aiPresets, setAiPresets] = useState<AiPreset[]>([]);
  const [savingAi, setSavingAi] = useState(false);

  // Market size form state
  const [marketForm, setMarketForm] = useState<MarketConfig>(DEFAULT_MARKET);
  const [savingMarket, setSavingMarket] = useState(false);

  // Security / credentials state
  const [newAdminUsername, setNewAdminUsername] = useState('');
  const [newAdminPassword, setNewAdminPassword] = useState('');
  const [confirmAdminPassword, setConfirmAdminPassword] = useState('');
  const [savingCreds, setSavingCreds] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);

  // Platform settings editable copy
  const [settingsForm, setSettingsForm] = useState({
    cardNumber: '',
    cardHolder: '',
    bankDetails: '',
    supportEmail: '',
    supportPhone: '',
    telegramBotUsername: '',
    allowRegistrations: true,
  });

  // Telegram bot status & actions
  const [tgStatus, setTgStatus] = useState<TelegramStatusInfo>({
    tokenConfigured: false,
    adminChatConfigured: false,
    webhookSecretConfigured: false,
    autoPaymentSecretConfigured: false,
    ready: false,
  });
  const [tgBusy, setTgBusy] = useState(false);

  const loadAllData = useCallback(async () => {
    setLoadingData(true);
    try {
      const [dashRes, analyticsRes, usersRes, paymentsRes, logsRes, settingsRes, aiRes, tgRes] =
        await Promise.all([
          apiRequest<{ stats: DashboardStats }>('/api/admin/dashboard'),
          apiRequest<AnalyticsData>('/api/admin/analytics'),
          apiRequest<{ users: User[] }>('/api/admin/users'),
          apiRequest<{ payments: PaymentRecord[] }>('/api/admin/payments'),
          apiRequest<{ logs: AuditLogRecord[] }>('/api/admin/audit-logs'),
          apiRequest<{ settings: PlatformPublicSettings }>('/api/admin/settings'),
          apiRequest<{ aiConfig: AiConfig; status: AiStatus; presets: AiPreset[] }>(
            '/api/admin/ai-config'
          ),
          apiRequest<{ status: TelegramStatusInfo }>('/api/admin/telegram/status'),
        ]);

      setStats(dashRes.stats);
      setAnalytics(analyticsRes);
      setUsers(usersRes.users);
      setPayments(paymentsRes.payments);
      setLogs(logsRes.logs);
      setSettings(settingsRes.settings);
      setSnowEnabled(Boolean(settingsRes.settings.snowEnabled));
      setNewAdminUsername(settingsRes.settings.adminUsername || 'admin123');
      setSettingsForm({
        cardNumber: settingsRes.settings.cardNumber || '',
        cardHolder: settingsRes.settings.cardHolder || '',
        bankDetails: settingsRes.settings.bankDetails || '',
        supportEmail: settingsRes.settings.supportEmail || '',
        supportPhone: settingsRes.settings.supportPhone || '',
        telegramBotUsername: settingsRes.settings.telegramBotUsername || '',
        allowRegistrations: Boolean(settingsRes.settings.allowRegistrations),
      });

      const mCfg = analyticsRes.marketConfig || settingsRes.settings.marketConfig || DEFAULT_MARKET;
      setMarketForm(mCfg);

      setAiConfig(aiRes.aiConfig);
      setAiStatus(aiRes.status);
      setAiPresets(aiRes.presets);
      setTgStatus(tgRes.status);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setAdminToken(null);
        setUnlocked(false);
        return;
      }
      const message = err instanceof Error ? err.message : 'Ma’lumotlarni yuklashda xatolik.';
      notify(message, 'error');
    } finally {
      setLoadingData(false);
    }
  }, [notify]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const status = await apiRequest<{
          hasAdmin: boolean;
          passwordProtected: boolean;
          unlocked: boolean;
          snowEnabled?: boolean;
        }>('/api/admin/bootstrap-status', { skipAuthRefresh: true });
        if (!active) return;
        if (typeof status.snowEnabled === 'boolean') {
          setSnowEnabled(status.snowEnabled);
        }
        setUnlocked(Boolean(status.unlocked));
      } catch {
        if (!active) return;
        setUnlocked(false);
      } finally {
        if (active) setCheckingAuth(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (unlocked) {
      void loadAllData();
    }
  }, [unlocked, loadAllData]);

  const handleUnlock = async (e: FormEvent) => {
    e.preventDefault();
    setLoginError('');
    if (!loginUsername.trim() || !loginPassword) {
      setLoginError('Login va parolni kiriting.');
      return;
    }
    setLoginBusy(true);
    try {
      const res = await apiRequest<{
        adminToken: string;
        adminUsername: string;
      }>('/api/admin/unlock', {
        method: 'POST',
        skipAuthRefresh: true,
        body: JSON.stringify({
          username: loginUsername.trim(),
          password: loginPassword,
        }),
      });
      setAdminToken(res.adminToken);
      setLoginPassword('');
      setUnlocked(true);
      notify('Admin panelga muvaffaqiyatli kirdingiz.', 'success');
    } catch (err) {
      setLoginError(
        err instanceof Error ? err.message : 'Login yoki parol noto‘g‘ri.'
      );
    } finally {
      setLoginBusy(false);
    }
  };

  const handleLogout = () => {
    setAdminToken(null);
    setUnlocked(false);
    setLoginPassword('');
    notify('Admin paneldan chiqdingiz.', 'info');
  };

  const handleToggleSnow = async () => {
    const next = !snowEnabled;
    setSnowEnabled(next);
    if (!unlocked) return;
    try {
      await apiRequest('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({ snowEnabled: next }),
      });
      notify(next ? 'Qor effekti yoqildi.' : 'Qor effekti o‘chirildi.', 'info');
    } catch (err) {
      setSnowEnabled(!next);
      notify(err instanceof Error ? err.message : 'Sozlama saqlanmadi.', 'error');
    }
  };

  const handleSaveAiConfig = async (e: FormEvent) => {
    e.preventDefault();
    setSavingAi(true);
    try {
      await apiRequest('/api/admin/ai-config', {
        method: 'PATCH',
        body: JSON.stringify(aiConfig),
      });
      const fresh = await apiRequest<{
        aiConfig: AiConfig;
        status: AiStatus;
        presets: AiPreset[];
      }>('/api/admin/ai-config');
      setAiConfig(fresh.aiConfig);
      setAiStatus(fresh.status);
      setAiPresets(fresh.presets);
      notify(`AI sozlamasi saqlandi: ${fresh.aiConfig.providerLabel} · ${fresh.aiConfig.model}`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'AI sozlamasini saqlashda xatolik.', 'error');
    } finally {
      setSavingAi(false);
    }
  };

  const handleApplyPreset = (preset: AiPreset) => {
    setAiConfig((prev) => ({
      ...prev,
      provider: preset.provider,
      providerLabel: preset.providerLabel,
      model: preset.model,
      baseUrl: preset.baseUrl,
      apiKeyEnvVar: preset.apiKeyEnvVar,
    }));
  };

  const handleSaveMarket = async (e: FormEvent) => {
    e.preventDefault();
    setSavingMarket(true);
    try {
      const res = await apiRequest<{ marketConfig: MarketConfig }>('/api/admin/market', {
        method: 'PATCH',
        body: JSON.stringify(marketForm),
      });
      setMarketForm(res.marketConfig);
      setAnalytics((prev) => (prev ? { ...prev, marketConfig: res.marketConfig } : prev));
      notify('Bozor hajmi ko‘rsatkichlari yangilandi.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Saqlashda xatolik yuz berdi.', 'error');
    } finally {
      setSavingMarket(false);
    }
  };

  const handleUserUpdate = async (
    id: string,
    patch: Partial<{ planCode: PlanCode; isBlocked: boolean; emailVerified: boolean }>
  ) => {
    try {
      const res = await apiRequest<{ user: User }>(`/api/admin/users/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setUsers((prev) => prev.map((u) => (u.id === id ? res.user : u)));
      notify('Foydalanuvchi yangilandi.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Yangilashda xatolik.', 'error');
    }
  };

  const handlePaymentDecision = async (id: string, status: 'approved' | 'rejected') => {
    try {
      const res = await apiRequest<{ payment: PaymentRecord }>(`/api/admin/payments/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setPayments((prev) => prev.map((p) => (p.id === id ? res.payment : p)));
      notify(
        status === 'approved' ? 'To‘lov tasdiqlandi va tarif faollashdi.' : 'To‘lov rad etildi.',
        status === 'approved' ? 'success' : 'info'
      );
      void loadAllData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'To‘lovni yangilashda xatolik.', 'error');
    }
  };

  const handleUpdateCredentials = async (e: FormEvent) => {
    e.preventDefault();
    if (newAdminPassword && newAdminPassword !== confirmAdminPassword) {
      notify('Yangi parollar bir-biriga mos emas.', 'error');
      return;
    }
    setSavingCreds(true);
    try {
      const res = await apiRequest<{
        adminUsername: string;
        adminToken: string;
        message: string;
      }>('/api/admin/password', {
        method: 'POST',
        body: JSON.stringify({
          newUsername: newAdminUsername.trim(),
          newPassword: newAdminPassword || undefined,
        }),
      });
      setAdminToken(res.adminToken);
      setNewAdminPassword('');
      setConfirmAdminPassword('');
      setSettings((prev) => (prev ? { ...prev, adminUsername: res.adminUsername } : prev));
      notify(res.message || 'Login va parol yangilandi.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Yangilashda xatolik.', 'error');
    } finally {
      setSavingCreds(false);
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await apiRequest<{ settings: PlatformPublicSettings }>('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({ ...settingsForm, snowEnabled }),
      });
      setSettings(res.settings);
      notify('Platforma sozlamalari saqlandi.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Sozlamalarni saqlashda xatolik.', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.planCode.toLowerCase().includes(q)
    );
  }, [users, searchQuery]);

  const filteredPayments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return payments;
    return payments.filter(
      (p) =>
        p.userEmail.toLowerCase().includes(q) ||
        p.userName.toLowerCase().includes(q) ||
        p.referenceCode.toLowerCase().includes(q)
    );
  }, [payments, searchQuery]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter(
      (l) =>
        l.action.toLowerCase().includes(q) ||
        l.details.toLowerCase().includes(q) ||
        l.actorEmail.toLowerCase().includes(q)
    );
  }, [logs, searchQuery]);

  const donutSegments = useMemo(() => {
    if (!analytics) {
      return [
        { label: 'Yuqori xavf', value: 0, color: '#F43F5E' },
        { label: 'O‘rta xavf', value: 0, color: '#0EA5E9' },
        { label: 'Past xavf', value: 0, color: '#22C55E' },
      ];
    }
    if (donutMode === 'plan') {
      return [
        { label: 'Bepul', value: analytics.byPlan.free, color: '#0EA5E9' },
        { label: 'Pro', value: analytics.byPlan.pro, color: '#22C55E' },
        { label: 'Max', value: analytics.byPlan.business, color: '#F43F5E' },
      ];
    }
    return [
      { label: 'Past xavf', value: analytics.byRisk.low, color: '#22C55E' },
      { label: 'Yuqori xavf', value: analytics.byRisk.high, color: '#F43F5E' },
      { label: 'O‘rta xavf', value: analytics.byRisk.medium, color: '#0EA5E9' },
    ];
  }, [analytics, donutMode]);

  const navGroups: { label: string; items: { id: AdminTab; title: string; icon: typeof LayoutDashboard; badge?: number }[] }[] = [
    {
      label: 'Asosiy',
      items: [
        { id: 'overview', title: 'Boshqaruv paneli', icon: LayoutDashboard },
        { id: 'market', title: 'Bozor hajmi', icon: Globe },
      ],
    },
    {
      label: 'AI va tizim',
      items: [
        { id: 'ai', title: 'AI provayderlar', icon: Bot },
        { id: 'users', title: 'Foydalanuvchilar', icon: Users },
        {
          id: 'payments',
          title: 'To‘lovlar',
          icon: CreditCard,
          badge: stats?.pendingPayments || 0,
        },
        { id: 'logs', title: 'Audit jurnali', icon: ScrollText },
      ],
    },
    {
      label: 'Sozlamalar',
      items: [{ id: 'security', title: 'Login va parol', icon: Shield }],
    },
  ];

  // Loading state while verifying session
  if (checkingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0D1117] text-slate-300">
        <SnowEffect enabled={snowEnabled} />
        <div className="flex items-center gap-3 text-sm">
          <RefreshCw className="h-4 w-4 animate-spin text-sky-400" />
          Yuklanmoqda...
        </div>
      </div>
    );
  }

  // Protected Admin Login Gate
  if (!unlocked) {
    return (
      <div className="relative flex min-h-screen flex-col items-center justify-center bg-[#0D1117] px-4 py-10 text-slate-100">
        <SnowEffect enabled={snowEnabled} />

        <div className="absolute top-4 right-4 z-10 flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleToggleSnow()}
            title="Qor effekti"
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
              snowEnabled
                ? 'border-sky-500/40 bg-sky-500/15 text-sky-300'
                : 'border-[#262C36] bg-[#161B22] text-slate-400 hover:text-slate-200'
            }`}
          >
            <Snowflake className="h-3.5 w-3.5" />
            Qor {snowEnabled ? 'yoniq' : 'o‘chiq'}
          </button>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#262C36] bg-[#161B22] px-3 py-2 text-xs font-medium text-slate-300 hover:bg-[#1C222B] hover:text-white"
          >
            <Home className="h-3.5 w-3.5" />
            Bosh sahifa
          </Link>
        </div>

        <div className="relative z-10 w-full max-w-md rounded-2xl border border-[#262C36] bg-[#161B22]/95 p-8 shadow-2xl">
          <div className="mb-6 flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-blue-600 text-white">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-xl font-bold tracking-tight text-white">
                Hujjat AI · Admin
              </h1>
              <p className="text-xs text-slate-400">
                Himoyalangan boshqaruv paneli
              </p>
            </div>
          </div>

          <form onSubmit={handleUnlock} className="space-y-4">
            <div>
              <label
                htmlFor="admin-login"
                className="mb-1.5 block text-xs font-medium text-slate-300"
              >
                Admin login
              </label>
              <input
                id="admin-login"
                type="text"
                autoComplete="username"
                value={loginUsername}
                onChange={(e) => setLoginUsername(e.target.value)}
                placeholder="Loginni kiriting"
                className="w-full rounded-xl border border-[#2B3340] bg-[#0D1117] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
              />
            </div>

            <div>
              <label
                htmlFor="admin-password"
                className="mb-1.5 block text-xs font-medium text-slate-300"
              >
                Parol
              </label>
              <div className="relative">
                <input
                  id="admin-password"
                  type={showLoginPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-[#2B3340] bg-[#0D1117] px-3.5 py-2.5 pr-10 text-sm text-white placeholder-slate-500 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
                />
                <button
                  type="button"
                  onClick={() => setShowLoginPassword((s) => !s)}
                  className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-slate-200"
                  aria-label={showLoginPassword ? 'Parolni yashirish' : 'Parolni ko‘rsatish'}
                >
                  {showLoginPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {loginError && (
              <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                {loginError}
              </div>
            )}

            <button
              type="submit"
              disabled={loginBusy}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-95 disabled:opacity-60"
            >
              {loginBusy ? (
                <>
                  <RefreshCw className="h-4 w-4 animate-spin" />
                  Tekshirilmoqda...
                </>
              ) : (
                <>
                  <Shield className="h-4 w-4" />
                  Kirish
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const activeMarket = analytics?.marketConfig || marketForm;
  const tamSafe = Math.max(0.1, activeMarket.tamUsdMillions);
  const samPct = Math.min(100, Math.round((activeMarket.samUsdMillions / tamSafe) * 100));
  const somPct = Math.min(100, Math.max(2, Math.round((activeMarket.somUsdMillions / tamSafe) * 100)));

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center justify-between border-b border-[#262C36] px-4">
        <Link
          to="/"
          className="flex items-center gap-2.5 overflow-hidden text-white"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-sky-500 to-blue-600 text-sm font-bold text-white">
            H
          </span>
          {!sidebarCollapsed && (
            <span className="truncate font-display text-lg font-bold tracking-tight">
              Hujjat AI
            </span>
          )}
        </Link>
        <button
          type="button"
          onClick={() => setSidebarCollapsed((c) => !c)}
          className="hidden h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-[#1C222B] hover:text-white lg:flex"
          aria-label="Yon menyuni yig‘ish"
        >
          {sidebarCollapsed ? <ArrowRight className="h-4 w-4" /> : <ArrowLeft className="h-4 w-4" />}
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-[#1C222B] hover:text-white lg:hidden"
          aria-label="Menyuni yopish"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {navGroups.map((group) => (
          <div key={group.label}>
            {!sidebarCollapsed && (
              <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                {group.label}
              </p>
            )}
            <div className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    title={sidebarCollapsed ? item.title : undefined}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-[#262C36] text-white'
                        : 'text-slate-400 hover:bg-[#1C222B] hover:text-slate-200'
                    } ${sidebarCollapsed ? 'justify-center px-2' : ''}`}
                  >
                    <Icon
                      className={`h-[18px] w-[18px] shrink-0 ${
                        isActive ? 'text-sky-400' : 'text-slate-400'
                      }`}
                    />
                    {!sidebarCollapsed && (
                      <>
                        <span className="flex-1 truncate text-left">{item.title}</span>
                        {item.badge && item.badge > 0 ? (
                          <span className="rounded-md bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                            {item.badge}
                          </span>
                        ) : null}
                      </>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="space-y-1 border-t border-[#262C36] p-3">
        <Link
          to="/"
          className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-400 transition-colors hover:bg-[#1C222B] hover:text-white ${
            sidebarCollapsed ? 'justify-center px-2' : ''
          }`}
        >
          <Home className="h-4 w-4 shrink-0" />
          {!sidebarCollapsed && <span>Saytga qaytish</span>}
        </Link>
        <button
          type="button"
          onClick={handleLogout}
          className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-rose-400 transition-colors hover:bg-rose-500/10 hover:text-rose-300 ${
            sidebarCollapsed ? 'justify-center px-2' : ''
          }`}
        >
          <LogOut className="h-4 w-4 shrink-0" />
          {!sidebarCollapsed && <span>Chiqish</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#0D1117] text-slate-100">
      <SnowEffect enabled={snowEnabled} />

      {/* Desktop Sidebar */}
      <aside
        className={`hidden shrink-0 border-r border-[#262C36] bg-[#12161C] transition-all duration-200 lg:block ${
          sidebarCollapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        <div className="sticky top-0 h-screen">{renderSidebarContent()}</div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 h-full w-64 border-r border-[#262C36] bg-[#12161C]">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Topbar */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-[#262C36] bg-[#12161C]/95 px-4 backdrop-blur lg:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#262C36] text-slate-300 hover:bg-[#1C222B] lg:hidden"
              aria-label="Menyu"
            >
              <Menu className="h-4 w-4" />
            </button>

            <div className="relative w-full max-w-sm">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Qidirish..."
                className="w-full rounded-lg border border-[#262C36] bg-[#1A2029] py-2 pr-3 pl-9 text-sm text-slate-100 placeholder-slate-500 outline-none focus:border-sky-500"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => void handleToggleSnow()}
              title="Qor effektini yoqish/o‘chirish"
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors ${
                snowEnabled
                  ? 'border-sky-500/40 bg-sky-500/15 text-sky-300'
                  : 'border-[#262C36] bg-[#1A2029] text-slate-400 hover:text-slate-200'
              }`}
            >
              <Snowflake className="h-4 w-4" />
              <span className="hidden sm:inline">Qor</span>
            </button>

            <button
              type="button"
              onClick={() => void loadAllData()}
              disabled={loadingData}
              title="Ma’lumotlarni yangilash"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#262C36] bg-[#1A2029] text-slate-300 transition-colors hover:bg-[#222A35] hover:text-white"
            >
              <RefreshCw className={`h-4 w-4 ${loadingData ? 'animate-spin' : ''}`} />
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('payments')}
              title="Kutilayotgan to‘lovlar"
              className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-[#262C36] bg-[#1A2029] text-slate-300 transition-colors hover:bg-[#222A35] hover:text-white"
            >
              <Bell className="h-4 w-4" />
              {(stats?.pendingPayments ?? 0) > 0 && (
                <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white tabular-nums">
                  {stats?.pendingPayments}
                </span>
              )}
            </button>

            <div className="hidden h-7 w-px bg-[#262C36] sm:block" />

            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-sky-500 to-indigo-600 text-xs font-bold text-white">
                SA
              </div>
              <div className="hidden text-left leading-tight sm:block">
                <p className="text-sm font-semibold text-white">Sarvar</p>
                <p className="text-[11px] text-slate-400">
                  Admin · {settings?.adminUsername || 'admin123'}
                </p>
              </div>
            </div>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 p-4 lg:p-6">
          {/* OVERVIEW TAB */}
          {activeTab === 'overview' && (
            <div className="space-y-5">
              {/* Top Row: Dual Curve Chart (8 cols) + Vertical Gradient Bars (4 cols) */}
              <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
                <section className="rounded-xl border border-[#262C36] bg-[#161B22] p-5 xl:col-span-8">
                  <div className="mb-4 flex items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-semibold text-white">
                        Platforma dinamikasi
                      </h2>
                      <p className="text-xs text-slate-400">
                        So‘nggi 7 kundagi tahlillar va yangi foydalanuvchilar
                      </p>
                    </div>
                    <span className="rounded-lg border border-[#262C36] bg-[#0D1117] px-2.5 py-1 text-xs text-slate-300 tabular-nums">
                      7 kun
                    </span>
                  </div>
                  <DualCurveAreaChart
                    data={(analytics?.weeklySeries || []).map((w) => ({
                      label: w.label,
                      primary: w.analyses,
                      secondary: w.users,
                    }))}
                    primaryLabel="Tahlillar"
                    secondaryLabel="Yangi userlar"
                  />
                </section>

                <section className="rounded-xl border border-[#262C36] bg-[#161B22] p-5 xl:col-span-4">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-semibold text-white">
                        Oylik faollik
                      </h2>
                      <p className="text-xs text-slate-400">
                        So‘nggi 6 oylik hujjat tahlillari
                      </p>
                    </div>
                  </div>
                  <GradientBarChart
                    data={(analytics?.monthlySeries || []).map((m) => ({
                      label: m.label,
                      value: m.analyses,
                    }))}
                    unitLabel="tahlil"
                  />
                </section>
              </div>

              {/* Bottom Row: Donut Ring (4 cols) + 2x2/2x3 Sparkline KPI Cards (8 cols) */}
              <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
                <section className="rounded-xl border border-[#262C36] bg-[#161B22] p-5 xl:col-span-4">
                  <div className="mb-4 flex items-center justify-between gap-2">
                    <h2 className="text-base font-semibold text-white">
                      {donutMode === 'risk' ? 'Xavf darajasi' : 'Tariflar kesimi'}
                    </h2>
                    <div className="flex rounded-lg border border-[#262C36] bg-[#0D1117] p-0.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setDonutMode('risk')}
                        className={`rounded-md px-2 py-1 font-medium transition-colors ${
                          donutMode === 'risk'
                            ? 'bg-[#262C36] text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        Xavf
                      </button>
                      <button
                        type="button"
                        onClick={() => setDonutMode('plan')}
                        className={`rounded-md px-2 py-1 font-medium transition-colors ${
                          donutMode === 'plan'
                            ? 'bg-[#262C36] text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        Tarif
                      </button>
                    </div>
                  </div>
                  <DonutRingChart segments={donutSegments} />
                </section>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:col-span-8">
                  <div className="flex flex-col justify-between rounded-xl border border-[#262C36] bg-[#161B22] p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-medium text-slate-400">
                          Jami foydalanuvchilar
                        </p>
                        <p className="mt-1 text-3xl font-bold tracking-tight text-white tabular-nums">
                          {stats?.totalUsers ?? 0}
                        </p>
                      </div>
                      <Users className="h-6 w-6 text-sky-400" />
                    </div>
                    <div className="mt-5 flex items-end justify-between gap-3">
                      <MiniSparkline color="blue" />
                      <span className="text-xs font-semibold text-emerald-400 tabular-nums">
                        {stats?.proAndBusinessUsers ?? 0} pulli
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col justify-between rounded-xl border border-[#262C36] bg-[#161B22] p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-medium text-slate-400">
                          Tasdiqlangan tushum
                        </p>
                        <p className="mt-1 text-2xl font-bold tracking-tight text-white tabular-nums">
                          {formatUzs(stats?.totalRevenueUzs ?? 0)}
                        </p>
                      </div>
                      <CreditCard className="h-6 w-6 text-rose-400" />
                    </div>
                    <div className="mt-5 flex items-end justify-between gap-3">
                      <MiniSparkline color="rose" />
                      <span className="text-xs font-semibold text-amber-400 tabular-nums">
                        {stats?.pendingPayments ?? 0} kutilmoqda
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col justify-between rounded-xl border border-[#262C36] bg-[#161B22] p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-medium text-slate-400">
                          Jami tahlillar
                        </p>
                        <p className="mt-1 text-3xl font-bold tracking-tight text-white tabular-nums">
                          {stats?.totalDocuments ?? 0}
                        </p>
                      </div>
                      <FileText className="h-6 w-6 text-emerald-400" />
                    </div>
                    <div className="mt-5 flex items-end justify-between gap-3">
                      <MiniSparkline color="emerald" />
                      <span className="text-xs font-semibold text-rose-400 tabular-nums">
                        {stats?.highRiskDocuments ?? 0} yuqori xavf
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveTab('market')}
                    className="flex flex-col justify-between rounded-xl border border-[#262C36] bg-[#161B22] p-5 text-left transition-colors hover:border-amber-500/50"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-medium text-slate-400">
                          Bozor salohiyati (SOM)
                        </p>
                        <p className="mt-1 text-3xl font-bold tracking-tight text-white tabular-nums">
                          ${activeMarket.somUsdMillions}M
                        </p>
                      </div>
                      <TrendingUp className="h-6 w-6 text-amber-400" />
                    </div>
                    <div className="mt-5 flex items-end justify-between gap-3">
                      <MiniSparkline color="amber" />
                      <span className="text-xs font-semibold text-emerald-400 tabular-nums">
                        +{activeMarket.annualGrowthPct}% yiliga
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('ai')}
                    className="flex items-center justify-between gap-4 rounded-xl border border-[#262C36] bg-[#161B22] p-5 text-left transition-colors hover:border-sky-500/50 sm:col-span-2"
                  >
                    <div className="flex min-w-0 items-center gap-3.5">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
                        <Bot className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-400">
                          Hozir ulangan AI modeli
                        </p>
                        <p className="truncate text-base font-semibold text-white">
                          {aiConfig.providerLabel} · {aiConfig.model}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium ${
                          aiStatus.activeReady
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-amber-500/15 text-amber-300'
                        }`}
                      >
                        <span
                          className={`h-2 w-2 rounded-full ${
                            aiStatus.activeReady ? 'bg-emerald-400' : 'bg-amber-400'
                          }`}
                        />
                        {aiStatus.activeReady ? 'Ulangan' : 'Kalit kutilmoqda'}
                      </span>
                    </div>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* MARKET SIZE (BOZOR HAJMI) TAB */}
          {activeTab === 'market' && (
            <div className="space-y-5">
              <div>
                <h1 className="font-display text-2xl font-bold text-white">
                  Bozor hajmi (TAM / SAM / SOM)
                </h1>
                <p className="mt-1 text-sm text-slate-400">
                  Hujjat AI uchun bozor bahosi, maqsadli auditoriya va tushum prognozi
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div className="rounded-xl border border-[#262C36] bg-[#161B22] p-5">
                  <p className="text-xs font-medium uppercase tracking-wider text-sky-400">
                    TAM · Umumiy bozor
                  </p>
                  <p className="mt-2 text-3xl font-bold text-white tabular-nums">
                    ${activeMarket.tamUsdMillions}M
                  </p>
                  <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-[#0D1117]">
                    <div className="h-full w-full rounded-full bg-gradient-to-r from-sky-500 to-blue-600" />
                  </div>
                  <p className="mt-2 text-xs text-slate-400">
                    Mintaqadagi raqamli hujjat va yuridik AI bozori
                  </p>
                </div>

                <div className="rounded-xl border border-[#262C36] bg-[#161B22] p-5">
                  <p className="text-xs font-medium uppercase tracking-wider text-orange-400">
                    SAM · Xizmat bozori
                  </p>
                  <p className="mt-2 text-3xl font-bold text-white tabular-nums">
                    ${activeMarket.samUsdMillions}M
                  </p>
                  <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-[#0D1117]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-rose-500 to-orange-400"
                      style={{ width: `${samPct}%` }}
                    />
                  </div>
                  <p className="mt-2 text-xs text-slate-400">
                    TAM ulushi: {samPct}% (O‘zbekiston SMB va foydalanuvchilari)
                  </p>
                </div>

                <div className="rounded-xl border border-[#262C36] bg-[#161B22] p-5">
                  <p className="text-xs font-medium uppercase tracking-wider text-emerald-400">
                    SOM · Erishiladigan ulush
                  </p>
                  <p className="mt-2 text-3xl font-bold text-white tabular-nums">
                    ${activeMarket.somUsdMillions}M
                  </p>
                  <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-[#0D1117]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400"
                      style={{ width: `${somPct}%` }}
                    />
                  </div>
                  <p className="mt-2 text-xs text-slate-400">
                    Yillik o‘sish prognozi: +{activeMarket.annualGrowthPct}%
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
                <section className="rounded-xl border border-[#262C36] bg-[#161B22] p-5 xl:col-span-5">
                  <h2 className="text-base font-semibold text-white">
                    Daromad prognozi (reja)
                  </h2>
                  <p className="mt-1 text-xs text-slate-400">
                    {activeMarket.targetUsersCount.toLocaleString('uz-UZ')} maqsadli foydalanuvchi ×{' '}
                    {formatUzs(activeMarket.avgArpuUzs)} o‘rtacha ARPU
                  </p>

                  <div className="mt-5 space-y-3">
                    {[
                      { label: '1% konversiya (boshlang‘ich)', pct: 0.01, color: 'bg-sky-500' },
                      { label: '3% konversiya (o‘sish)', pct: 0.03, color: 'bg-orange-400' },
                      { label: '5% konversiya (yetakchi)', pct: 0.05, color: 'bg-emerald-500' },
                    ].map((row) => {
                      const paying = Math.round(activeMarket.targetUsersCount * row.pct);
                      const monthly = paying * activeMarket.avgArpuUzs;
                      return (
                        <div
                          key={row.label}
                          className="rounded-xl border border-[#262C36] bg-[#0D1117] p-3.5"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                            <span className="flex items-center gap-2">
                              <span className={`h-2 w-2 rounded-full ${row.color}`} />
                              {row.label}
                            </span>
                            <span className="tabular-nums">{paying.toLocaleString('uz-UZ')} mijoz</span>
                          </div>
                          <p className="mt-1.5 text-lg font-bold text-white tabular-nums">
                            {formatUzs(monthly)} <span className="text-xs font-normal text-slate-500">/ oy</span>
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </section>

                <section className="rounded-xl border border-[#262C36] bg-[#161B22] p-5 xl:col-span-7">
                  <h2 className="mb-4 text-base font-semibold text-white">
                    Ko‘rsatkichlarni tahrirlash
                  </h2>
                  <form onSubmit={handleSaveMarket} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-400">
                        TAM ($ mln)
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        min="0.1"
                        value={marketForm.tamUsdMillions}
                        onChange={(e) =>
                          setMarketForm((p) => ({ ...p, tamUsdMillions: Number(e.target.value) }))
                        }
                        className="w-full rounded-lg border border-[#2B3340] bg-[#0D1117] px-3 py-2 text-sm text-white tabular-nums outline-none focus:border-sky-500"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-400">
                        SAM ($ mln)
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        min="0.1"
                        value={marketForm.samUsdMillions}
                        onChange={(e) =>
                          setMarketForm((p) => ({ ...p, samUsdMillions: Number(e.target.value) }))
                        }
                        className="w-full rounded-lg border border-[#2B3340] bg-[#0D1117] px-3 py-2 text-sm text-white tabular-nums outline-none focus:border-sky-500"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-400">
                        SOM ($ mln)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        value={marketForm.somUsdMillions}
                        onChange={(e) =>
                          setMarketForm((p) => ({ ...p, somUsdMillions: Number(e.target.value) }))
                        }
                        className="w-full rounded-lg border border-[#2B3340] bg-[#0D1117] px-3 py-2 text-sm text-white tabular-nums outline-none focus:border-sky-500"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-400">
                        Yillik o‘sish (%)
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        value={marketForm.annualGrowthPct}
                        onChange={(e) =>
                          setMarketForm((p) => ({ ...p, annualGrowthPct: Number(e.target.value) }))
                        }
                        className="w-full rounded-lg border border-[#2B3340] bg-[#0D1117] px-3 py-2 text-sm text-white tabular-nums outline-none focus:border-sky-500"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-400">
                        Maqsadli auditoriya (soni)
                      </label>
                      <input
                        type="number"
                        min="1"
                        value={marketForm.targetUsersCount}
                        onChange={(e) =>
                          setMarketForm((p) => ({ ...p, targetUsersCount: Number(e.target.value) }))
                        }
                        className="w-full rounded-lg border border-[#2B3340] bg-[#0D1117] px-3 py-2 text-sm text-white tabular-nums outline-none focus:border-sky-500"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-400">
                        O‘rtacha ARPU (so‘m/oy)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="1000"
                        value={marketForm.avgArpuUzs}
                        onChange={(e) =>
                          setMarketForm((p) => ({ ...p, avgArpuUzs: Number(e.target.value) }))
                        }
                        className="w-full rounded-lg border border-[#2B3340] bg-[#0D1117] px-3 py-2 text-sm text-white tabular-nums outline-none focus:border-sky-500"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-medium text-slate-400">
                        Izoh
                      </label>
                      <textarea
                        rows={2}
                        value={marketForm.note}
                        onChange={(e) => setMarketForm((p) => ({ ...p, note: e.target.value }))}
                        placeholder="Bozor tahlili haqida qisqacha izoh..."
                        className="w-full rounded-lg border border-[#2B3340] bg-[#0D1117] px-3 py-2 text-sm text-white placeholder-slate-500 outline-none focus:border-sky-500"
                      />
                    </div>
                    <div className="sm:col-span-2 flex justify-end">
                      <button
                        type="submit"
                        disabled={savingMarket}
                        className="rounded-lg bg-gradient-to-r from-sky-500 to-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-60"
                      >
                        {savingMarket ? 'Saqlanmoqda...' : 'Saqlash'}
                      </button>
                    </div>
                  </form>
                </section>
              </div>
            </div>
          )}

          {/* AI PROVIDERS TAB */}
          {activeTab === 'ai' && (
            <div className="space-y-5">
              <div>
                <h1 className="font-display text-2xl font-bold text-white">
                  AI provayderlar va model almashtirish
                </h1>
                <p className="mt-1 text-sm text-slate-400">
                  Hujjat tahlili qaysi AI ga ulanganini ko‘ring yoki boshqa modelga o‘tkazing
                </p>
              </div>

              <div className="rounded-xl border border-[#262C36] bg-[#161B22] p-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-blue-600 text-white">
                      <Sparkles className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-xs font-medium text-slate-400">Faol AI ulanishi</p>
                      <p className="text-lg font-bold text-white">
                        {aiConfig.providerLabel} · <span className="font-mono text-sky-400">{aiConfig.model}</span>
                      </p>
                      <p className="text-xs text-slate-500">
                        Kalit manbasi: <span className="font-mono text-slate-300">{aiConfig.apiKeyEnvVar}</span>
                        {aiConfig.baseUrl ? ` · ${aiConfig.baseUrl}` : ' · Google SDK'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                        aiStatus.activeReady
                          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                          : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                      }`}
                    >
                      {aiStatus.activeReady ? (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      ) : (
                        <AlertTriangle className="h-3.5 w-3.5" />
                      )}
                      {aiStatus.activeReady ? 'Tayyor va ulangan' : 'Serverda API kalit topilmadi'}
                    </span>
                  </div>
                </div>
              </div>

              <div>
                <h2 className="mb-3 text-sm font-semibold text-slate-200">
                  Tezkor shablonlar (bir klikda tanlash)
                </h2>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {aiPresets.map((preset) => {
                    const selected =
                      aiConfig.provider === preset.provider && aiConfig.model === preset.model;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleApplyPreset(preset)}
                        className={`rounded-xl border p-4 text-left transition-colors ${
                          selected
                            ? 'border-sky-500 bg-sky-500/10'
                            : 'border-[#262C36] bg-[#161B22] hover:border-slate-500'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-white">
                            {preset.providerLabel}
                          </span>
                          <span
                            className={`rounded px-2 py-0.5 text-[10px] font-semibold uppercase ${
                              preset.provider === 'gemini'
                                ? 'bg-sky-500/15 text-sky-300'
                                : 'bg-orange-500/15 text-orange-300'
                            }`}
                          >
                            {preset.provider === 'gemini' ? 'Gemini' : 'Tashqi API'}
                          </span>
                        </div>
                        <p className="mt-1 font-mono text-xs text-sky-400">{preset.model}</p>
                        <p className="mt-2 text-xs text-slate-400">{preset.description}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <section className="rounded-xl border border-[#262C36] bg-[#161B22] p-5">
                <h2 className="mb-4 text-base font-semibold text-white">
                  Ulanish sozlamalari
                </h2>
                <form onSubmit={handleSaveAiConfig} className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-400">
                      Provayder turi
                    </label>
                    <select
                      value={aiConfig.provider}
                      onChange={(e) => {
                        const provider = e.target.value as AiProviderType;
                        setAiConfig((p) => ({
                          ...p,
                          provider,
                          providerLabel: provider === 'gemini' ? 'Google Gemini' : 'Tashqi AI',
                          apiKeyEnvVar: provider === 'gemini' ? 'GEMINI_API_KEY' : 'OPENAI_API_KEY',
                          baseUrl: provider === 'gemini' ? '' : p.baseUrl || 'https://api.openai.com/v1',
                        }));
                      }}
                      className="w-full rounded-lg border border-[#2B3340] bg-[#0D1117] px-3 py-2 text-sm text-white outline-none focus:border-sky-500"
                    >
                      <option value="gemini">Google Gemini (ichki SDK)</option>
                      <option value="openai_compatible">OpenAI-mos tashqi AI (GPT, DeepSeek, Groq...)</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-400">
                      Ko‘rinadigan nomi
                    </label>
                    <input
                      type="text"
                      value={aiConfig.providerLabel}
                      onChange={(e) => setAiConfig((p) => ({ ...p, providerLabel: e.target.value }))}
                      className="w-full rounded-lg border border-[#2B3340] bg-[#0D1117] px-3 py-2 text-sm text-white outline-none focus:border-sky-500"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-400">
                      Model nomi
                    </label>
                    <input
                      type="text"
                      value={aiConfig.model}
                      onChange={(e) => setAiConfig((p) => ({ ...p, model: e.target.value }))}
                      placeholder="gemini-helium"
                      className="w-full rounded-lg border border-[#2B3340] bg-[#0D1117] px-3 py-2 font-mono text-sm text-white outline-none focus:border-sky-500"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-400">
                      Fikrlash darajasi (tezlik / aniqlik)
                    </label>
                    <select
                      value={aiConfig.thinkingLevel}
                      onChange={(e) =>
                        setAiConfig((p) => ({ ...p, thinkingLevel: e.target.value as ThinkingLevel }))
                      }
                      className="w-full rounded-lg border border-[#2B3340] bg-[#0D1117] px-3 py-2 text-sm text-white outline-none focus:border-sky-500"
                    >
                      <option value="minimal">Minimal (eng tezkor)</option>
                      <option value="low">Past (muvozanatli)</option>
                      <option value="medium">O‘rtacha (chuqur tahlil)</option>
                    </select>
                  </div>

                  {aiConfig.provider === 'openai_compatible' && (
                    <>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-400">
                          Base URL
                        </label>
                        <input
                          type="url"
                          value={aiConfig.baseUrl}
                          onChange={(e) => setAiConfig((p) => ({ ...p, baseUrl: e.target.value }))}
                          placeholder="https://api.openai.com/v1"
                          className="w-full rounded-lg border border-[#2B3340] bg-[#0D1117] px-3 py-2 font-mono text-sm text-white outline-none focus:border-sky-500"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-400">
                          Server Env o‘zgaruvchi nomi
                        </label>
                        <input
                          type="text"
                          value={aiConfig.apiKeyEnvVar}
                          onChange={(e) =>
                            setAiConfig((p) => ({
                              ...p,
                              apiKeyEnvVar: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, ''),
                            }))
                          }
                          placeholder="OPENAI_API_KEY"
                          className="w-full rounded-lg border border-[#2B3340] bg-[#0D1117] px-3 py-2 font-mono text-sm text-white outline-none focus:border-sky-500"
                        />
                      </div>
                    </>
                  )}

                  <div className="md:col-span-2 rounded-lg border border-[#262C36] bg-[#0D1117] p-3.5 text-xs text-slate-400">
                    Xavfsizlik uchun maxfiy API kalitlar brauzer orqali kiritilmaydi. Tashqi AI ulashda
                    kalitni serverdagi <span className="font-semibold text-slate-200">Settings → Secrets</span> bo‘limiga{' '}
                    <span className="font-mono text-sky-400">{aiConfig.apiKeyEnvVar}</span> nomi bilan qo‘shing.
                  </div>

                  <div className="md:col-span-2 flex justify-end">
                    <button
                      type="submit"
                      disabled={savingAi}
                      className="rounded-lg bg-gradient-to-r from-sky-500 to-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-60"
                    >
                      {savingAi ? 'Saqlanmoqda...' : 'AI sozlamasini qo‘llash'}
                    </button>
                  </div>
                </form>
              </section>
            </div>
          )}

          {/* USERS TAB */}
          {activeTab === 'users' && (
            <section className="rounded-xl border border-[#262C36] bg-[#161B22]">
              <div className="flex items-center justify-between border-b border-[#262C36] p-5">
                <div>
                  <h1 className="font-display text-xl font-bold text-white">Foydalanuvchilar</h1>
                  <p className="text-xs text-slate-400">
                    Jami {filteredUsers.length} ta ro‘yxatdan o‘tgan foydalanuvchi
                  </p>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-left text-sm">
                  <thead className="border-b border-[#262C36] bg-[#12161C] text-xs uppercase text-slate-400">
                    <tr>
                      <th className="px-5 py-3">Foydalanuvchi</th>
                      <th className="px-4 py-3">Tarif</th>
                      <th className="px-4 py-3">Email holati</th>
                      <th className="px-4 py-3">Holat</th>
                      <th className="px-5 py-3 text-right">Amallar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#262C36]">
                    {filteredUsers.map((u) => (
                      <tr key={u.id} className="hover:bg-[#1C222B]">
                        <td className="px-5 py-3.5">
                          <p className="font-medium text-white">{u.fullName}</p>
                          <p className="text-xs text-slate-400">{u.email}</p>
                        </td>
                        <td className="px-4 py-3.5">
                          <select
                            value={u.planCode}
                            onChange={(e) =>
                              void handleUserUpdate(u.id, { planCode: e.target.value as PlanCode })
                            }
                            className="rounded-lg border border-[#2B3340] bg-[#0D1117] px-2.5 py-1.5 text-xs text-white outline-none focus:border-sky-500"
                          >
                            <option value="free">Bepul</option>
                            <option value="pro">Pro</option>
                            <option value="business">Max</option>
                          </select>
                        </td>
                        <td className="px-4 py-3.5">
                          <button
                            type="button"
                            onClick={() =>
                              void handleUserUpdate(u.id, { emailVerified: !u.emailVerified })
                            }
                            className={`rounded-md px-2 py-1 text-xs font-medium ${
                              u.emailVerified
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : 'bg-amber-500/15 text-amber-300'
                            }`}
                          >
                            {u.emailVerified ? 'Tasdiqlangan' : 'Tasdiqlanmagan'}
                          </button>
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`text-xs font-medium ${
                              u.isBlocked ? 'text-rose-400' : 'text-emerald-400'
                            }`}
                          >
                            {u.isBlocked ? 'Bloklangan' : 'Faol'}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <button
                            type="button"
                            onClick={() => void handleUserUpdate(u.id, { isBlocked: !u.isBlocked })}
                            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                              u.isBlocked
                                ? 'border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/10'
                                : 'border-rose-500/40 text-rose-300 hover:bg-rose-500/10'
                            }`}
                          >
                            {u.isBlocked ? 'Blokdan ochish' : 'Bloklash'}
                          </button>
                        </td>
                      </tr>
                    ))}
                    {filteredUsers.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-5 py-10 text-center text-sm text-slate-500">
                          Foydalanuvchilar topilmadi.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* PAYMENTS TAB */}
          {activeTab === 'payments' && (
            <section className="rounded-xl border border-[#262C36] bg-[#161B22]">
              <div className="border-b border-[#262C36] p-5">
                <h1 className="font-display text-xl font-bold text-white">To‘lovlar</h1>
                <p className="text-xs text-slate-400">
                  Kutilayotgan to‘lovlarni tasdiqlang yoki rad eting
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead className="border-b border-[#262C36] bg-[#12161C] text-xs uppercase text-slate-400">
                    <tr>
                      <th className="px-5 py-3">Kod / Sana</th>
                      <th className="px-4 py-3">Foydalanuvchi</th>
                      <th className="px-4 py-3">Tarif</th>
                      <th className="px-4 py-3">Summa</th>
                      <th className="px-4 py-3">Holat</th>
                      <th className="px-5 py-3 text-right">Amallar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#262C36]">
                    {filteredPayments.map((p) => (
                      <tr key={p.id} className="hover:bg-[#1C222B]">
                        <td className="px-5 py-3.5">
                          <p className="font-mono text-xs font-semibold text-white">{p.referenceCode}</p>
                          <p className="text-xs text-slate-400">{formatDateTime(p.createdAt)}</p>
                        </td>
                        <td className="px-4 py-3.5">
                          <p className="font-medium text-white">{p.userName}</p>
                          <p className="text-xs text-slate-400">{p.userEmail}</p>
                        </td>
                        <td className="px-4 py-3.5 uppercase text-xs font-semibold text-sky-400">
                          {p.planCode}
                        </td>
                        <td className="px-4 py-3.5 font-medium text-white tabular-nums">
                          {formatUzs(p.amountUzs)}
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`rounded-md px-2 py-1 text-xs font-medium ${
                              p.status === 'approved'
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : p.status === 'rejected'
                                  ? 'bg-rose-500/15 text-rose-300'
                                  : 'bg-amber-500/15 text-amber-300'
                            }`}
                          >
                            {paymentStatusLabelUz(p.status)}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          {p.status === 'pending' ? (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => void handlePaymentDecision(p.id, 'approved')}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Tasdiqlash
                              </button>
                              <button
                                type="button"
                                onClick={() => void handlePaymentDecision(p.id, 'rejected')}
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 px-3 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/10"
                              >
                                <XCircle className="h-3.5 w-3.5" />
                                Rad
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-500">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                    {filteredPayments.length === 0 && (
                      <tr>
                        <td colSpan={6} className="px-5 py-10 text-center text-sm text-slate-500">
                          To‘lov so‘rovlari mavjud emas.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* AUDIT LOGS TAB */}
          {activeTab === 'logs' && (
            <section className="rounded-xl border border-[#262C36] bg-[#161B22]">
              <div className="border-b border-[#262C36] p-5">
                <h1 className="font-display text-xl font-bold text-white">Audit jurnali</h1>
                <p className="text-xs text-slate-400">
                  Tizimdagi so‘nggi muhim amallar tarixi
                </p>
              </div>
              <div className="divide-y divide-[#262C36]">
                {filteredLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 hover:bg-[#1C222B]"
                  >
                    <div className="flex items-start gap-3">
                      <Activity className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
                      <div>
                        <p className="text-sm font-medium text-white">
                          <span className="font-mono text-xs text-sky-300">{log.action}</span> ·{' '}
                          {log.details}
                        </p>
                        <p className="text-xs text-slate-400">{log.actorEmail}</p>
                      </div>
                    </div>
                    <span className="text-xs text-slate-500 tabular-nums">
                      {formatDateTime(log.createdAt)}
                    </span>
                  </div>
                ))}
                {filteredLogs.length === 0 && (
                  <div className="px-5 py-10 text-center text-sm text-slate-500">
                    Jurnal yozuvlari topilmadi.
                  </div>
                )}
              </div>
            </section>
          )}

          {/* SECURITY & SETTINGS TAB */}
          {activeTab === 'security' && (
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
              <section className="rounded-xl border border-[#262C36] bg-[#161B22] p-5">
                <h2 className="mb-1 text-base font-semibold text-white">
                  Admin login va parolini o‘zgartirish
                </h2>
                <p className="mb-4 text-xs text-slate-400">
                  Admin panelga faqat ushbu login va parol orqali kirish mumkin
                </p>
                <form onSubmit={handleUpdateCredentials} className="space-y-4">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-400">
                      Admin login
                    </label>
                    <input
                      type="text"
                      value={newAdminUsername}
                      onChange={(e) => setNewAdminUsername(e.target.value)}
                      className="w-full rounded-lg border border-[#2B3340] bg-[#0D1117] px-3 py-2 text-sm text-white outline-none focus:border-sky-500"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-400">
                      Yangi parol (o‘zgartirmaslik uchun bo‘sh qoldiring)
                    </label>
                    <input
                      type="password"
                      value={newAdminPassword}
                      onChange={(e) => setNewAdminPassword(e.target.value)}
                      placeholder="Kamida 6 ta belgi"
                      className="w-full rounded-lg border border-[#2B3340] bg-[#0D1117] px-3 py-2 text-sm text-white placeholder-slate-500 outline-none focus:border-sky-500"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-400">
                      Yangi parolni tasdiqlang
                    </label>
                    <input
                      type="password"
                      value={confirmAdminPassword}
                      onChange={(e) => setConfirmAdminPassword(e.target.value)}
                      placeholder="Qayta kiriting"
                      className="w-full rounded-lg border border-[#2B3340] bg-[#0D1117] px-3 py-2 text-sm text-white placeholder-slate-500 outline-none focus:border-sky-500"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={savingCreds}
                    className="rounded-lg bg-gradient-to-r from-sky-500 to-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-60"
                  >
                    {savingCreds ? 'Saqlanmoqda...' : 'Login va parolni saqlash'}
                  </button>
                </form>
              </section>

              <section className="rounded-xl border border-[#262C36] bg-[#161B22] p-5">
                <h2 className="mb-1 text-base font-semibold text-white">
                  Platforma sozlamalari
                </h2>
                <p className="mb-4 text-xs text-slate-400">
                  To‘lov rekvizitlari, qo‘llab-quvvatlash va vizual effektlar
                </p>
                <form onSubmit={handleSaveSettings} className="space-y-3.5">
                  <div className="flex items-center justify-between rounded-lg border border-[#262C36] bg-[#0D1117] px-3.5 py-2.5">
                    <span className="text-sm text-slate-200">Qor effekti (Admin panel)</span>
                    <button
                      type="button"
                      onClick={() => void handleToggleSnow()}
                      className={`rounded-md px-3 py-1 text-xs font-semibold ${
                        snowEnabled
                          ? 'bg-sky-500 text-white'
                          : 'bg-[#262C36] text-slate-300'
                      }`}
                    >
                      {snowEnabled ? 'Yoqilgan' : 'O‘chirilgan'}
                    </button>
                  </div>

                  <div className="flex items-center justify-between rounded-lg border border-[#262C36] bg-[#0D1117] px-3.5 py-2.5">
                    <span className="text-sm text-slate-200">Yangi ro‘yxatdan o‘tish</span>
                    <button
                      type="button"
                      onClick={() =>
                        setSettingsForm((p) => ({
                          ...p,
                          allowRegistrations: !p.allowRegistrations,
                        }))
                      }
                      className={`rounded-md px-3 py-1 text-xs font-semibold ${
                        settingsForm.allowRegistrations
                          ? 'bg-emerald-600 text-white'
                          : 'bg-[#262C36] text-slate-300'
                      }`}
                    >
                      {settingsForm.allowRegistrations ? 'Ruxsat' : 'Yopiq'}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs text-slate-400">Karta raqami</label>
                      <input
                        type="text"
                        value={settingsForm.cardNumber}
                        onChange={(e) =>
                          setSettingsForm((p) => ({ ...p, cardNumber: e.target.value }))
                        }
                        className="w-full rounded-lg border border-[#2B3340] bg-[#0D1117] px-3 py-2 text-sm text-white outline-none focus:border-sky-500"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs text-slate-400">Karta egasi</label>
                      <input
                        type="text"
                        value={settingsForm.cardHolder}
                        onChange={(e) =>
                          setSettingsForm((p) => ({ ...p, cardHolder: e.target.value }))
                        }
                        className="w-full rounded-lg border border-[#2B3340] bg-[#0D1117] px-3 py-2 text-sm text-white outline-none focus:border-sky-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs text-slate-400">Support email</label>
                      <input
                        type="email"
                        value={settingsForm.supportEmail}
                        onChange={(e) =>
                          setSettingsForm((p) => ({ ...p, supportEmail: e.target.value }))
                        }
                        className="w-full rounded-lg border border-[#2B3340] bg-[#0D1117] px-3 py-2 text-sm text-white outline-none focus:border-sky-500"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs text-slate-400">Support telefon</label>
                      <input
                        type="text"
                        value={settingsForm.supportPhone}
                        onChange={(e) =>
                          setSettingsForm((p) => ({ ...p, supportPhone: e.target.value }))
                        }
                        className="w-full rounded-lg border border-[#2B3340] bg-[#0D1117] px-3 py-2 text-sm text-white outline-none focus:border-sky-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs text-slate-400">
                      Telegram bot username (@ belgisisiz)
                    </label>
                    <input
                      type="text"
                      value={settingsForm.telegramBotUsername}
                      onChange={(e) =>
                        setSettingsForm((p) => ({
                          ...p,
                          telegramBotUsername: e.target.value.replace(/^@+/, ''),
                        }))
                      }
                      placeholder="hujjat_ai_bot"
                      className="w-full rounded-lg border border-[#2B3340] bg-[#0D1117] px-3 py-2 font-mono text-sm text-white placeholder-slate-500 outline-none focus:border-sky-500"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={savingSettings}
                    className="rounded-lg bg-gradient-to-r from-sky-500 to-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-60"
                  >
                    {savingSettings ? 'Saqlanmoqda...' : 'Sozlamalarni saqlash'}
                  </button>
                </form>
              </section>

              <section className="rounded-xl border border-[#262C36] bg-[#161B22] p-5 xl:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-white">
                      Telegram Bot va Avto-to‘lov ulanishi
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-400">
                      Pul tushganda bot orqali 1 klikda tasdiqlash yoki bank/SMS webhook orqali avtomatik yoqish
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1 text-xs font-semibold ${
                      tgStatus.ready
                        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                        : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                    }`}
                  >
                    {tgStatus.ready ? 'Bot ulangan' : 'Secrets kutilmoqda'}
                  </span>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
                  {[
                    { name: 'TELEGRAM_BOT_TOKEN', ok: tgStatus.tokenConfigured },
                    { name: 'TELEGRAM_ADMIN_CHAT_ID', ok: tgStatus.adminChatConfigured },
                    { name: 'TELEGRAM_WEBHOOK_SECRET', ok: tgStatus.webhookSecretConfigured },
                    { name: 'PAYMENT_WEBHOOK_SECRET', ok: tgStatus.autoPaymentSecretConfigured },
                  ].map((item) => (
                    <div
                      key={item.name}
                      className="rounded-lg border border-[#262C36] bg-[#0D1117] px-3 py-2.5 flex items-center justify-between gap-2"
                    >
                      <span className="font-mono text-[11px] text-slate-300 truncate">{item.name}</span>
                      <span
                        className={`shrink-0 font-semibold ${
                          item.ok ? 'text-emerald-400' : 'text-slate-500'
                        }`}
                      >
                        {item.ok ? 'Bor' : 'Yo‘q'}
                      </span>
                    </div>
                  ))}
                </div>

                <p className="mt-3 text-xs text-slate-400">
                  Maxfiy bot tokenni serverdagi <strong className="text-slate-200">Settings → Secrets</strong> bo‘limiga qo‘shing.
                  Avtomatik tasdiqlash manzili: <span className="font-mono text-sky-400">/api/payments/auto-confirm</span>
                </p>

                <div className="mt-4 flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    disabled={tgBusy || !tgStatus.ready}
                    onClick={() => {
                      setTgBusy(true);
                      apiRequest<{ message: string }>('/api/admin/telegram/test', {
                        method: 'POST',
                      })
                        .then((r) => notify(r.message, 'success'))
                        .catch((err) =>
                          notify(err instanceof Error ? err.message : 'Xatolik.', 'error')
                        )
                        .finally(() => setTgBusy(false));
                    }}
                    className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-4 py-2 text-xs font-semibold text-sky-300 hover:bg-sky-500/25 disabled:opacity-50"
                  >
                    Test xabar yuborish
                  </button>
                  <button
                    type="button"
                    disabled={tgBusy || !tgStatus.tokenConfigured}
                    onClick={() => {
                      setTgBusy(true);
                      apiRequest<{ message: string }>('/api/admin/telegram/set-webhook', {
                        method: 'POST',
                        body: JSON.stringify({ baseUrl: window.location.origin }),
                      })
                        .then((r) => notify(r.message, 'success'))
                        .catch((err) =>
                          notify(err instanceof Error ? err.message : 'Xatolik.', 'error')
                        )
                        .finally(() => setTgBusy(false));
                    }}
                    className="rounded-lg border border-[#2B3340] bg-[#0D1117] px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-[#1C222B] disabled:opacity-50"
                  >
                    Webhookni ulash
                  </button>
                </div>
              </section>
            </div>
          )}
        </main>

        <footer className="border-t border-[#262C36] bg-[#12161C] px-6 py-3 text-center text-xs text-slate-500">
          Hujjat AI © {new Date().getFullYear()} · Barcha huquqlar himoyalangan.
        </footer>
      </div>
    </div>
  );
}
