import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Check, Copy, ExternalLink, RefreshCw, Send } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { apiRequest } from '../../lib/api';
import { formatDateTime, formatUzs, paymentStatusLabelUz } from '../../lib/format';
import type { PaymentRecord } from '../../types';

interface Requisites {
  cardNumber: string;
  cardHolder: string;
  bankDetails: string;
  supportPhone: string;
  telegramBotUsername?: string;
  telegramBotEnabled?: boolean;
}

function planDisplayName(code: string): string {
  if (code === 'pro') return 'Pro';
  if (code === 'business') return 'Max';
  return 'Bepul';
}

export function BillingPage() {
  const { refreshUser } = useAuth();
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();
  const focusCode = searchParams.get('code')?.toUpperCase() || '';

  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [requisites, setRequisites] = useState<Requisites | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const prevApprovedIds = useRef<Set<string>>(new Set());

  const fetchBilling = useCallback(
    async (silent = false) => {
      if (!silent) setRefreshing(true);
      try {
        const [hist, methods] = await Promise.all([
          apiRequest<{ payments: PaymentRecord[] }>('/api/payments/history'),
          apiRequest<{ requisites: Requisites }>('/api/payments/methods'),
        ]);

        // Detect newly approved payment automatically during live polling
        const nextApproved = new Set(
          hist.payments.filter((p) => p.status === 'approved').map((p) => p.id)
        );
        if (prevApprovedIds.current.size > 0 || silent) {
          const justApproved = hist.payments.find(
            (p) => p.status === 'approved' && !prevApprovedIds.current.has(p.id)
          );
          if (justApproved && silent) {
            showToast(
              `To‘lov tasdiqlandi (${justApproved.referenceCode})! ${planDisplayName(justApproved.planCode)} tarifi avtomatik faollashdi.`,
              'success'
            );
            void refreshUser();
          }
        }
        prevApprovedIds.current = nextApproved;

        setPayments(hist.payments);
        setRequisites(methods.requisites);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [refreshUser, showToast]
  );

  useEffect(() => {
    void fetchBilling(false);
  }, [fetchBilling]);

  const activePending = useMemo(() => {
    if (focusCode) {
      const exact = payments.find(
        (p) => p.referenceCode.toUpperCase() === focusCode && p.status === 'pending'
      );
      if (exact) return exact;
    }
    return payments.find((p) => p.status === 'pending') || null;
  }, [payments, focusCode]);

  // Automatic 5-second live polling while waiting for Telegram / auto-payment confirmation
  useEffect(() => {
    if (!activePending) return;
    const timer = window.setInterval(() => {
      void fetchBilling(true);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [activePending, fetchBilling]);

  const copyText = async (value: string, key: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      showToast(`${label} nusxalandi.`, 'info');
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      showToast('Nusxalab bo‘lmadi.', 'error');
    }
  };

  if (loading) {
    return <div className="py-12 text-center text-sm text-slate-500">Yuklanmoqda...</div>;
  }

  const tgBotUser = requisites?.telegramBotUsername?.trim().replace(/^@+/, '') || '';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            To‘lovlar va obuna
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Kartaga o‘tkazma, Telegram bot orqali tezkor tasdiqlash va avtomatik faollashuv.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void fetchBilling(false)}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          Holatni yangilash
        </button>
      </div>

      {activePending && requisites && (
        <section className="rounded-2xl border border-blue-200 dark:border-blue-800/80 bg-blue-50/70 dark:bg-blue-950/30 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-400">
                To‘lov kutilmoqda · Avtomatik tekshirilmoqda
              </p>
              <h2 className="mt-0.5 font-display text-lg font-bold text-slate-900 dark:text-white">
                {planDisplayName(activePending.planCode)} tarifi — {formatUzs(activePending.amountUzs)}
              </h2>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 px-3 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300">
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              Har 5 soniyada tekshiriladi
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs text-slate-500">Karta raqami</p>
                <p className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums truncate">
                  {requisites.cardNumber}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void copyText(requisites.cardNumber.replace(/\s+/g, ''), 'card', 'Karta raqami')}
                className="shrink-0 rounded-lg border border-slate-200 dark:border-slate-700 p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                aria-label="Karta raqamini nusxalash"
              >
                {copiedKey === 'card' ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
              </button>
            </div>

            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 flex items-center justify-between gap-2">
              <div>
                <p className="text-xs text-slate-500">Aniq summa</p>
                <p className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                  {formatUzs(activePending.amountUzs)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void copyText(String(activePending.amountUzs), 'amount', 'Summa')}
                className="shrink-0 rounded-lg border border-slate-200 dark:border-slate-700 p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                aria-label="Summani nusxalash"
              >
                {copiedKey === 'amount' ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
              </button>
            </div>

            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 flex items-center justify-between gap-2">
              <div>
                <p className="text-xs text-slate-500">To‘lov kodi (izohga yozing)</p>
                <p className="font-mono font-semibold text-blue-700 dark:text-blue-400 tabular-nums">
                  {activePending.referenceCode}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void copyText(activePending.referenceCode, 'code', 'To‘lov kodi')}
                className="shrink-0 rounded-lg border border-slate-200 dark:border-slate-700 p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                aria-label="Kodini nusxalash"
              >
                {copiedKey === 'code' ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Pul tushishi bilan Telegram bot orqali tasdiqlanadi va tarifingiz sahifani yangilamasdan ham faollashadi.
            </p>
            {tgBotUser && (
              <a
                href={`https://t.me/${tgBotUser}?start=${encodeURIComponent(activePending.referenceCode)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 transition-colors"
              >
                <Send className="h-3.5 w-3.5" />
                Telegram botda tekshirish
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
        </section>
      )}

      {requisites && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white mb-3">
            To‘lov rekvizitlari
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Karta raqami</p>
              <p className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                {requisites.cardNumber}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Qabul qiluvchi</p>
              <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                {requisites.cardHolder}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Aloqa / Telegram</p>
              <p className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                {requisites.supportPhone}
              </p>
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">{requisites.bankDetails}</p>
        </section>
      )}

      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
            To‘lov so‘rovlari
          </h2>
        </div>
        {payments.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            Hali birorta to‘lov so‘rovi mavjud emas.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-950 text-xs text-slate-500 dark:text-slate-400 text-left">
                <tr>
                  <th className="px-6 py-3 font-medium">Kod</th>
                  <th className="px-6 py-3 font-medium">Tarif</th>
                  <th className="px-6 py-3 font-medium">Usul</th>
                  <th className="px-6 py-3 font-medium text-right">Summa</th>
                  <th className="px-6 py-3 font-medium">Holat</th>
                  <th className="px-6 py-3 font-medium">Sana</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-6 py-3 font-mono text-xs tabular-nums">{p.referenceCode}</td>
                    <td className="px-6 py-3 text-xs font-semibold">{planDisplayName(p.planCode)}</td>
                    <td className="px-6 py-3 capitalize text-xs">{p.method}</td>
                    <td className="px-6 py-3 font-mono text-right tabular-nums">
                      {formatUzs(p.amountUzs)}
                    </td>
                    <td className="px-6 py-3 text-xs font-semibold">
                      <span
                        className={
                          p.status === 'approved'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : p.status === 'rejected'
                              ? 'text-red-700 dark:text-red-400'
                              : 'text-amber-700 dark:text-amber-400'
                        }
                      >
                        {paymentStatusLabelUz(p.status)}
                      </span>
                    </td>
                    <td className="px-6 py-3 text-xs text-slate-500 tabular-nums">
                      {formatDateTime(p.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
