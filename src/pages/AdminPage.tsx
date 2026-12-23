import { ArrowLeft, Check, KeyRound, Lock, Shield, X } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Brand } from '../components/Brand';
import { useToast } from '../context/ToastContext';
import { ApiError, apiRequest, setAdminToken } from '../lib/api';
import { formatDateTime, formatUzs, paymentStatusLabelUz } from '../lib/format';
import type { AuditLogRecord, PaymentRecord, User } from '../types';

interface AdminDashboardData {
  stats: {
    totalUsers: number;
    totalDocuments: number;
    pendingPayments: number;
    totalRevenueUzs: number;
    highRiskDocuments: number;
    proAndBusinessUsers: number;
  };
}

interface BootstrapStatus {
  hasAdmin: boolean;
  passwordProtected: boolean;
  unlocked: boolean;
}

export function AdminPage() {
  const { showToast } = useToast();

  const [passwordProtected, setPasswordProtected] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const [unlockInput, setUnlockInput] = useState('');
  const [unlockError, setUnlockError] = useState('');

  const [newAdminPassword, setNewAdminPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  const [dashboard, setDashboard] = useState<AdminDashboardData | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [tab, setTab] = useState<'overview' | 'users' | 'payments' | 'logs' | 'security'>(
    'overview'
  );
  const [loading, setLoading] = useState(true);

  const loadAdminData = async () => {
    setLoading(true);
    try {
      const boot = await apiRequest<BootstrapStatus>('/api/admin/bootstrap-status', {
        skipAuthRefresh: true,
      });
      setPasswordProtected(boot.passwordProtected);
      setUnlocked(boot.unlocked);

      if (boot.unlocked) {
        const [dash, uRes, pRes, lRes] = await Promise.all([
          apiRequest<AdminDashboardData>('/api/admin/dashboard', { skipAuthRefresh: true }),
          apiRequest<{ users: User[] }>('/api/admin/users', { skipAuthRefresh: true }),
          apiRequest<{ payments: PaymentRecord[] }>('/api/admin/payments', {
            skipAuthRefresh: true,
          }),
          apiRequest<{ logs: AuditLogRecord[] }>('/api/admin/audit-logs', {
            skipAuthRefresh: true,
          }),
        ]);
        setDashboard(dash);
        setUsers(uRes.users);
        setPayments(pRes.payments);
        setLogs(lRes.logs);
      }
    } catch {
      showToast('Admin ma’lumotlarini yuklashda xatolik.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAdminData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleUnlock = async (e: FormEvent) => {
    e.preventDefault();
    setUnlockError('');
    try {
      const data = await apiRequest<{ adminToken: string }>('/api/admin/unlock', {
        method: 'POST',
        body: JSON.stringify({ password: unlockInput }),
        skipAuthRefresh: true,
      });
      setAdminToken(data.adminToken);
      setUnlockInput('');
      await loadAdminData();
      showToast('Admin panel ochildi.', 'success');
    } catch (err) {
      setUnlockError(err instanceof ApiError ? err.message : 'Parol noto‘g‘ri.');
    }
  };

  const handleSaveAdminPassword = async (e: FormEvent) => {
    e.preventDefault();
    setSavingPassword(true);
    try {
      const data = await apiRequest<{
        passwordProtected: boolean;
        adminToken: string | null;
        message: string;
      }>('/api/admin/password', {
        method: 'POST',
        body: JSON.stringify({ newPassword: newAdminPassword }),
        skipAuthRefresh: true,
      });
      setPasswordProtected(data.passwordProtected);
      setAdminToken(data.adminToken);
      setNewAdminPassword('');
      showToast(data.message, 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Saqlashda xatolik.', 'error');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleRemoveAdminPassword = async () => {
    setSavingPassword(true);
    try {
      const data = await apiRequest<{
        passwordProtected: boolean;
        adminToken: string | null;
        message: string;
      }>('/api/admin/password', {
        method: 'POST',
        body: JSON.stringify({ newPassword: '' }),
        skipAuthRefresh: true,
      });
      setPasswordProtected(data.passwordProtected);
      setAdminToken(null);
      showToast(data.message, 'info');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Xatolik.', 'error');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleUpdateUser = async (id: string, patch: Record<string, unknown>) => {
    try {
      const data = await apiRequest<{ user: User }>(`/api/admin/users/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
        skipAuthRefresh: true,
      });
      setUsers((prev) => prev.map((u) => (u.id === id ? data.user : u)));
      showToast('Foydalanuvchi yangilandi.', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Yangilab bo‘lmadi.', 'error');
    }
  };

  const handlePaymentAction = async (id: string, status: 'approved' | 'rejected') => {
    try {
      const data = await apiRequest<{ payment: PaymentRecord }>(`/api/admin/payments/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
        skipAuthRefresh: true,
      });
      setPayments((prev) => prev.map((p) => (p.id === id ? data.payment : p)));
      showToast(
        status === 'approved' ? 'To‘lov tasdiqlandi va tarif faollashdi.' : 'To‘lov rad etildi.',
        'success'
      );
      void loadAdminData();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Xatolik.', 'error');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="mx-auto max-w-7xl px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <Brand to="/admin" />
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {passwordProtected ? 'Admin panel' : 'Open Admin (Parolsiz)'}
            </span>
          </div>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-blue-700 dark:hover:text-blue-400"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Bosh sahifa</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-6 py-8">
        {loading ? (
          <div className="py-12 text-center text-sm text-slate-500">Yuklanmoqda...</div>
        ) : passwordProtected && !unlocked ? (
          <div className="max-w-md mx-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 space-y-5">
            <div className="text-center space-y-2">
              <Lock className="h-9 w-9 text-blue-700 dark:text-blue-400 mx-auto" />
              <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                Admin panel paroli
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                O‘zingiz o‘rnatgan admin parolini kiriting.
              </p>
            </div>
            {unlockError && (
              <div className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-2.5 text-sm text-red-700 dark:text-red-300">
                {unlockError}
              </div>
            )}
            <form onSubmit={handleUnlock} className="space-y-4">
              <input
                type="password"
                required
                value={unlockInput}
                onChange={(e) => setUnlockInput(e.target.value)}
                placeholder="Admin paroli"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-2.5 text-sm focus:border-blue-600 focus:outline-none"
              />
              <button
                type="submit"
                className="w-full rounded-xl bg-blue-700 py-2.5 px-4 text-sm font-semibold text-white hover:bg-blue-800"
              >
                Kirish
              </button>
            </form>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80">
              {(
                [
                  { id: 'overview', label: 'Statistika' },
                  { id: 'users', label: `Foydalanuvchilar (${users.length})` },
                  { id: 'payments', label: `To‘lovlar (${payments.length})` },
                  { id: 'logs', label: 'Audit jurnali' },
                  { id: 'security', label: 'Admin paroli' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap ${
                    tab === item.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {tab === 'overview' && dashboard && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                  <p className="text-xs text-slate-500">Jami foydalanuvchilar</p>
                  <p className="mt-2 font-mono text-2xl font-bold tabular-nums">
                    {dashboard.stats.totalUsers}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                  <p className="text-xs text-slate-500">Jami hujjat tahlillari</p>
                  <p className="mt-2 font-mono text-2xl font-bold tabular-nums">
                    {dashboard.stats.totalDocuments}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                  <p className="text-xs text-slate-500">Kutilayotgan to‘lovlar</p>
                  <p className="mt-2 font-mono text-2xl font-bold text-amber-700 dark:text-amber-400 tabular-nums">
                    {dashboard.stats.pendingPayments}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                  <p className="text-xs text-slate-500">Tasdiqlangan tushum</p>
                  <p className="mt-2 font-mono text-2xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {formatUzs(dashboard.stats.totalRevenueUzs)}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                  <p className="text-xs text-slate-500">Pro / Business obunachilar</p>
                  <p className="mt-2 font-mono text-2xl font-bold tabular-nums">
                    {dashboard.stats.proAndBusinessUsers}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                  <p className="text-xs text-slate-500">Yuqori xavfli hujjatlar</p>
                  <p className="mt-2 font-mono text-2xl font-bold text-red-700 dark:text-red-400 tabular-nums">
                    {dashboard.stats.highRiskDocuments}
                  </p>
                </div>
              </div>
            )}

            {tab === 'users' && (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 dark:bg-slate-950 text-xs text-slate-500 text-left">
                    <tr>
                      <th className="px-5 py-3 font-medium">Foydalanuvchi</th>
                      <th className="px-5 py-3 font-medium">Tarif</th>
                      <th className="px-5 py-3 font-medium">Tahlillar</th>
                      <th className="px-5 py-3 font-medium">Holat</th>
                      <th className="px-5 py-3 font-medium">Amal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {users.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-5 py-8 text-center text-xs text-slate-500">
                          Hozircha foydalanuvchilar yo‘q.
                        </td>
                      </tr>
                    ) : (
                      users.map((u) => (
                        <tr key={u.id}>
                          <td className="px-5 py-3">
                            <p className="font-semibold text-slate-900 dark:text-white">
                              {u.fullName}
                            </p>
                            <p className="text-xs text-slate-500">{u.email}</p>
                          </td>
                          <td className="px-5 py-3">
                            <select
                              value={u.planCode}
                              onChange={(e) =>
                                handleUpdateUser(u.id, { planCode: e.target.value })
                              }
                              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1 text-xs"
                            >
                              <option value="free">Bepul</option>
                              <option value="pro">Pro</option>
                              <option value="business">Business</option>
                            </select>
                          </td>
                          <td className="px-5 py-3 font-mono text-xs tabular-nums">
                            {u.usedThisMonth} / {u.monthlyLimit}
                          </td>
                          <td className="px-5 py-3 text-xs">
                            {u.isBlocked ? 'Bloklangan' : u.role === 'admin' ? 'Admin' : 'Faol'}
                          </td>
                          <td className="px-5 py-3">
                            <button
                              type="button"
                              onClick={() => handleUpdateUser(u.id, { isBlocked: !u.isBlocked })}
                              className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                            >
                              {u.isBlocked ? 'Blokdan chiqarish' : 'Bloklash'}
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {tab === 'payments' && (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 dark:bg-slate-950 text-xs text-slate-500 text-left">
                    <tr>
                      <th className="px-5 py-3 font-medium">Kod</th>
                      <th className="px-5 py-3 font-medium">Foydalanuvchi</th>
                      <th className="px-5 py-3 font-medium">Tarif</th>
                      <th className="px-5 py-3 font-medium text-right">Summa</th>
                      <th className="px-5 py-3 font-medium">Holat</th>
                      <th className="px-5 py-3 font-medium">Amal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {payments.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-5 py-8 text-center text-xs text-slate-500">
                          To‘lov so‘rovlari yo‘q.
                        </td>
                      </tr>
                    ) : (
                      payments.map((p) => (
                        <tr key={p.id}>
                          <td className="px-5 py-3 font-mono text-xs">{p.referenceCode}</td>
                          <td className="px-5 py-3 text-xs">
                            <p className="font-semibold">{p.userName}</p>
                            <p className="text-slate-500">{p.userEmail}</p>
                          </td>
                          <td className="px-5 py-3 text-xs uppercase font-semibold">{p.planCode}</td>
                          <td className="px-5 py-3 font-mono text-right tabular-nums">
                            {formatUzs(p.amountUzs)}
                          </td>
                          <td className="px-5 py-3 text-xs font-semibold">
                            {paymentStatusLabelUz(p.status)}
                          </td>
                          <td className="px-5 py-3">
                            {p.status === 'pending' && (
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => handlePaymentAction(p.id, 'approved')}
                                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                  <span>Tasdiqlash</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handlePaymentAction(p.id, 'rejected')}
                                  className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1 text-xs font-semibold text-red-600 hover:bg-red-50"
                                >
                                  <X className="h-3.5 w-3.5" />
                                  <span>Rad</span>
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {tab === 'logs' && (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-200 dark:divide-slate-800">
                {logs.length === 0 ? (
                  <p className="p-8 text-center text-xs text-slate-500">Hozircha jurnal bo‘sh.</p>
                ) : (
                  logs.map((log) => (
                    <div
                      key={log.id}
                      className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <span className="font-mono font-semibold text-slate-900 dark:text-white">
                          {log.action}
                        </span>
                        <span className="text-slate-500"> · {log.actorEmail || 'system'}</span>
                        <p className="text-slate-600 dark:text-slate-400 mt-0.5">{log.details}</p>
                      </div>
                      <span className="font-mono text-slate-500 tabular-nums shrink-0">
                        {formatDateTime(log.createdAt)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}

            {tab === 'security' && (
              <div className="max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
                <div className="flex items-start gap-3">
                  <Shield className="h-5 w-5 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5" />
                  <div>
                    <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                      Admin panel parolini boshqarish
                    </h2>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                      {passwordProtected
                        ? 'Hozir admin panel parol bilan himoyalangan.'
                        : 'Hozir parol o‘rnatilmagan (ochiq rejim). Xohlasangiz o‘zingiz parol qo‘yishingiz mumkin.'}
                    </p>
                  </div>
                </div>

                <form onSubmit={handleSaveAdminPassword} className="space-y-3 pt-2">
                  <div>
                    <label
                      htmlFor="admin-new-pass"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
                    >
                      {passwordProtected ? 'Yangi admin paroli' : 'Admin paroli (kamida 4 ta belgi)'}
                    </label>
                    <div className="relative">
                      <KeyRound className="h-4 w-4 text-slate-400 absolute left-3.5 top-3" />
                      <input
                        id="admin-new-pass"
                        type="password"
                        required
                        minLength={4}
                        value={newAdminPassword}
                        onChange={(e) => setNewAdminPassword(e.target.value)}
                        placeholder="O‘zingiz xohlagan parol"
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-4 py-2.5 text-sm focus:border-blue-600 focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="submit"
                      disabled={savingPassword}
                      className="rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
                    >
                      {savingPassword ? 'Saqlanmoqda...' : 'Parolni saqlash'}
                    </button>
                    {passwordProtected && (
                      <button
                        type="button"
                        disabled={savingPassword}
                        onClick={handleRemoveAdminPassword}
                        className="rounded-xl border border-red-200 dark:border-red-900 px-4 py-2.5 text-sm font-semibold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                      >
                        Parolni olib tashlash
                      </button>
                    )}
                  </div>
                </form>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
