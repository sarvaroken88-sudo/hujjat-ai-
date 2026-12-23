import { useEffect, useState } from 'react';
import { apiRequest } from '../../lib/api';
import { formatDateTime, formatUzs, paymentStatusLabelUz } from '../../lib/format';
import type { PaymentRecord } from '../../types';

interface Requisites {
  cardNumber: string;
  cardHolder: string;
  bankDetails: string;
  supportPhone: string;
}

export function BillingPage() {
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [requisites, setRequisites] = useState<Requisites | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      apiRequest<{ payments: PaymentRecord[] }>('/api/payments/history'),
      apiRequest<{ requisites: Requisites }>('/api/payments/methods'),
    ])
      .then(([hist, methods]) => {
        setPayments(hist.payments);
        setRequisites(methods.requisites);
      })
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="py-12 text-center text-sm text-slate-500">Yuklanmoqda...</div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          To‘lovlar tarixi
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Obuna to‘lovlari va to‘lov rekvizitlari.
        </p>
      </div>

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
              <p className="text-xs text-slate-500 dark:text-slate-400">Aloqa</p>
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
                    <td className="px-6 py-3 uppercase text-xs font-semibold">{p.planCode}</td>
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
