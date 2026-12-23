import { Bookmark, FileText, Search, Trash2, UploadCloud } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { RiskLabel } from '../../components/RiskLabel';
import { useToast } from '../../context/ToastContext';
import { ApiError, apiRequest } from '../../lib/api';
import { formatDate } from '../../lib/format';
import type { DocumentAnalysis } from '../../types';

export function AnalysesPage({ savedOnly = false }: { savedOnly?: boolean }) {
  const { showToast } = useToast();
  const [docs, setDocs] = useState<DocumentAnalysis[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [riskFilter, setRiskFilter] = useState<'all' | 'high' | 'medium' | 'low'>('all');

  const load = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (savedOnly) qs.set('saved', 'true');
      if (search.trim()) qs.set('search', search.trim());
      if (riskFilter !== 'all') qs.set('risk', riskFilter);
      const data = await apiRequest<{ documents: DocumentAnalysis[] }>(
        `/api/documents?${qs.toString()}`
      );
      setDocs(data.documents);
    } catch {
      showToast('Tahlillarni yuklashda xatolik.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 150);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedOnly, riskFilter, search]);

  const handleToggleSave = async (doc: DocumentAnalysis) => {
    try {
      const data = await apiRequest<{ document: DocumentAnalysis }>(
        `/api/documents/${doc.id}/save`,
        {
          method: 'PATCH',
          body: JSON.stringify({ isSaved: !doc.isSaved }),
        }
      );
      setDocs((prev) =>
        savedOnly && !data.document.isSaved
          ? prev.filter((item) => item.id !== doc.id)
          : prev.map((item) => (item.id === doc.id ? data.document : item))
      );
      showToast(
        data.document.isSaved ? 'Saqlanganlarga qo‘shildi.' : 'Saqlanganlardan olib tashlandi.',
        'success'
      );
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Xatolik yuz berdi.', 'error');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiRequest(`/api/documents/${id}`, { method: 'DELETE' });
      setDocs((prev) => prev.filter((d) => d.id !== id));
      showToast('Tahlil o‘chirildi.', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'O‘chirib bo‘lmadi.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            {savedOnly ? 'Saqlangan tahlillar' : 'Barcha tahlillar'}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {savedOnly
              ? 'Muhim deb belgilangan hujjat tahlillaringiz.'
              : 'Yuklangan va tahlil qilingan barcha hujjatlaringiz.'}
          </p>
        </div>
        <Link
          to="/dashboard/upload"
          className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
        >
          <UploadCloud className="h-4 w-4" />
          <span>Yangi tahlil</span>
        </Link>
      </div>

      {/* Filters */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Hujjat nomi yoki mazmuni bo‘yicha qidirish..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none"
          />
        </div>

        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80 overflow-x-auto">
          {(
            [
              { id: 'all', label: 'Barchasi' },
              { id: 'high', label: 'Yuqori xavf' },
              { id: 'medium', label: 'O‘rta' },
              { id: 'low', label: 'Past' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setRiskFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                riskFilter === tab.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Table / List */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Yuklanmoqda...</div>
        ) : docs.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <FileText className="h-8 w-8 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
            <p className="text-sm font-medium text-slate-900 dark:text-white">
              Hujjatlar topilmadi
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {savedOnly
                ? 'Hali birorta tahlilni saqlanganlarga qo‘shmagansiz.'
                : 'Filtrlarni o‘zgartiring yoki yangi hujjat yuklang.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {docs.map((doc) => (
              <div
                key={doc.id}
                className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
              >
                <Link to={`/dashboard/analyses/${doc.id}`} className="min-w-0 flex-1">
                  <p className="font-semibold text-sm text-slate-900 dark:text-white hover:text-blue-700 dark:hover:text-blue-400 truncate">
                    {doc.title}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                    {doc.category} · {doc.fileName} · {formatDate(doc.createdAt)}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 line-clamp-1">
                    {doc.summary}
                  </p>
                </Link>

                <div className="flex items-center gap-3 shrink-0">
                  <RiskLabel level={doc.riskLevel} />
                  <button
                    type="button"
                    onClick={() => handleToggleSave(doc)}
                    className={`p-2 rounded-lg transition-colors ${
                      doc.isSaved
                        ? 'text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60'
                        : 'text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                    aria-label="Saqlash"
                  >
                    <Bookmark className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(doc.id)}
                    className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                    aria-label="O‘chirish"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
