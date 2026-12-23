import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { ApiError, apiRequest } from '../../lib/api';
import { formatUzs } from '../../lib/format';
import type { PaymentRecord, Plan } from '../../types';

export function PlansPage() {
  const { user, refreshUser } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [method, setMethod] = useState<'click' | 'payme' | 'uzcard'>('click');
  const [loading, setLoading] = useState(true);
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<{ plans: Plan[] }>('/api/subscriptions/plans')
      .then((data) => setPlans(data.plans))
      .finally(() => setLoading(false));
  }, []);

  const handleSelectPlan = async (plan: Plan) => {
    setSubmittingId(plan.id);
    try {
      const data = await apiRequest<{ payment: PaymentRecord | null; message: string }>(
        '/api/subscriptions/checkout',
        {
          method: 'POST',
          body: JSON.stringify({ planCode: plan.id, method }),
        }
      );
      showToast(data.message, 'success');
      await refreshUser();
      if (data.payment) {
        navigate(`/dashboard/billing?code=${encodeURIComponent(data.payment.referenceCode)}`);
      }
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Xatolik yuz berdi.', 'error');
    } finally {
      setSubmittingId(null);
    }
  };

  if (loading) {
    return <div className="py-12 text-center text-sm text-slate-500">Yuklanmoqda...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Obuna rejalari
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Joriy tarifingiz: <strong className="text-slate-900 dark:text-white">{user?.planName}</strong>
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80">
          {(['click', 'payme', 'uzcard'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMethod(m)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg capitalize transition-colors ${
                method === m
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {m === 'uzcard' ? 'Uzcard / Humo' : m}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
        {plans.map((plan) => {
          const isCurrent = user?.planCode === plan.id;
          return (
            <div
              key={plan.id}
              className={`rounded-2xl border p-6 bg-white dark:bg-slate-900 flex flex-col justify-between ${
                plan.highlighted
                  ? 'border-blue-600 dark:border-blue-500'
                  : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    {plan.name}
                  </h2>
                  {isCurrent && (
                    <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                      Faol tarif
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{plan.audience}</p>
                <p className="mt-5 font-display text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                  {formatUzs(plan.priceMonthlyUzs)}
                  {plan.priceMonthlyUzs > 0 && (
                    <span className="text-xs font-normal text-slate-500"> / oy</span>
                  )}
                </p>

                <ul className="mt-5 space-y-2 text-sm text-slate-700 dark:text-slate-300 border-t border-slate-200 dark:border-slate-800 pt-4">
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <span className="text-blue-700 dark:text-blue-400">—</span>
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                disabled={isCurrent || submittingId === plan.id}
                onClick={() => handleSelectPlan(plan)}
                className={`mt-6 w-full rounded-xl py-2.5 px-4 text-sm font-semibold transition-colors disabled:opacity-60 ${
                  isCurrent
                    ? 'border border-slate-200 dark:border-slate-700 text-slate-500 cursor-default'
                    : 'bg-blue-700 text-white hover:bg-blue-800'
                }`}
              >
                {isCurrent
                  ? 'Amaldagi tarif'
                  : submittingId === plan.id
                    ? 'Yuborilmoqda...'
                    : 'Tanlash'}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
