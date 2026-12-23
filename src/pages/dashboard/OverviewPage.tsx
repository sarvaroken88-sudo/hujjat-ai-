import { ArrowRight, Bookmark, FileText, ShieldAlert, UploadCloud } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { RiskLabel } from '../../components/RiskLabel';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../lib/api';
import { formatDate } from '../../lib/format';
import type { DocumentStats } from '../../types';

export function OverviewPage() {
  const { user } = useAuth();
  const [stats, setStats] = useState<DocumentStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest<DocumentStats>('/api/documents/stats')
      .then((data) => setStats(data))
      .catch(() => setError('Statistikani yuklab bo‘lmadi.'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-8 w-56 bg-slate-200 dark:bg-slate-800 rounded-lg" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-2xl bg-slate-200 dark:bg-slate-800" />
          ))}
        </div>
        <div className="h-64 rounded-2xl bg-slate-200 dark:bg-slate-800" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Xush kelibsiz, {user?.fullName}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Hujjat tahlillaringiz holati va oylik foydalanish statistikasi.
          </p>
        </div>
        <Link
          to="/dashboard/upload"
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
        >
          <UploadCloud className="h-4 w-4" />
          <span>Hujjat yuklash</span>
        </Link>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Jami tahlillar</p>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {stats?.totalAnalyses ?? 0}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Yuqori xavf</p>
          <p className="mt-2 font-mono text-2xl font-bold text-red-700 dark:text-red-400 tabular-nums">
            {stats?.highRiskCount ?? 0}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Saqlanganlar</p>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {stats?.savedCount ?? 0}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Oylik limit</p>
          <p className="mt-2 font-mono text-2xl font-bold text-blue-700 dark:text-blue-400 tabular-nums">
            {stats?.remainingThisMonth ?? 0} / {stats?.monthlyLimit ?? 5}
          </p>
        </div>
      </div>

      {/* Categories & Recent */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              So‘nggi tahlillar
            </h2>
            <Link
              to="/dashboard/analyses"
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline"
            >
              <span>Barchasi</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {!stats || stats.recent.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <FileText className="h-8 w-8 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-900 dark:text-white">
                Hali birorta hujjat tahlil qilinmagan
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Birinchi shartnoma yoki rasmiy hujjatni yuklab, bir necha soniyada oddiy izoh oling.
              </p>
              <Link
                to="/dashboard/upload"
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
              >
                <UploadCloud className="h-4 w-4" />
                <span>Birinchi hujjatni yuklash</span>
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {stats.recent.map((doc) => (
                <Link
                  key={doc.id}
                  to={`/dashboard/analyses/${doc.id}`}
                  className="flex items-center justify-between gap-4 px-6 py-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {doc.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      {doc.category} · {formatDate(doc.createdAt)}
                      {doc.isSaved ? ' · Saqlangan' : ''}
                    </p>
                  </div>
                  <div className="shrink-0 flex items-center gap-3">
                    {doc.isSaved && (
                      <Bookmark className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                    )}
                    <RiskLabel level={doc.riskLevel} />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        <section className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white mb-4">
              Hujjat turlari
            </h2>
            {!stats || stats.categories.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Hujjatlar tahlil qilingach, turlar kesimida taqsimot bu yerda ko‘rinadi.
              </p>
            ) : (
              <div className="space-y-3">
                {stats.categories.map((cat) => {
                  const pct =
                    stats.totalAnalyses > 0
                      ? Math.round((cat.count / stats.totalAnalyses) * 100)
                      : 0;
                  return (
                    <div key={cat.name}>
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="font-medium text-slate-700 dark:text-slate-300">
                          {cat.name}
                        </span>
                        <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                          {cat.count} ta ({pct}%)
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-blue-600"
                          style={{ width: `${Math.max(4, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800 flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400">
            <ShieldAlert className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
            <span>Asl fayllar tahlil tugashi bilan server xotirasidan avtomatik o‘chiriladi.</span>
          </div>
        </section>
      </div>
    </div>
  );
}
