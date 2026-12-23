import {
  ArrowLeft,
  Bookmark,
  Loader2,
  Printer,
  Send,
  Trash2,
} from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { RiskLabel } from '../../components/RiskLabel';
import { useToast } from '../../context/ToastContext';
import { ApiError, apiRequest } from '../../lib/api';
import { formatBytes, formatDateTime, riskLabelUz, riskTextColor } from '../../lib/format';
import type { ChatMessage, DocumentAnalysis } from '../../types';

export function AnalysisDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [doc, setDoc] = useState<DocumentAnalysis | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [question, setQuestion] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    apiRequest<{ document: DocumentAnalysis }>(`/api/documents/${id}`)
      .then((data) => setDoc(data.document))
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Hujjat topilmadi.'))
      .finally(() => setLoading(false));
  }, [id]);

  const handleToggleSave = async () => {
    if (!doc) return;
    try {
      const data = await apiRequest<{ document: DocumentAnalysis }>(
        `/api/documents/${doc.id}/save`,
        {
          method: 'PATCH',
          body: JSON.stringify({ isSaved: !doc.isSaved }),
        }
      );
      setDoc(data.document);
      showToast(
        data.document.isSaved ? 'Saqlanganlarga qo‘shildi.' : 'Saqlanganlardan olib tashlandi.',
        'success'
      );
    } catch {
      showToast('Holatni yangilab bo‘lmadi.', 'error');
    }
  };

  const handleDelete = async () => {
    if (!doc) return;
    try {
      await apiRequest(`/api/documents/${doc.id}`, { method: 'DELETE' });
      showToast('Tahlil o‘chirildi.', 'success');
      navigate('/dashboard/analyses');
    } catch {
      showToast('O‘chirishda xatolik.', 'error');
    }
  };

  const handleAsk = async (e: FormEvent) => {
    e.preventDefault();
    if (!doc || !question.trim()) return;
    setSending(true);
    try {
      const data = await apiRequest<{ messages: ChatMessage[] }>(
        `/api/documents/${doc.id}/chat`,
        {
          method: 'POST',
          body: JSON.stringify({ question: question.trim() }),
        }
      );
      setDoc({ ...doc, chatMessages: data.messages });
      setQuestion('');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Javob olib bo‘lmadi.', 'error');
    } finally {
      setSending(false);
    }
  };

  if (loading) {
    return <div className="py-12 text-center text-sm text-slate-500">Tahlil yuklanmoqda...</div>;
  }

  if (error || !doc) {
    return (
      <div className="space-y-4">
        <Link
          to="/dashboard/analyses"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-700 dark:text-blue-400"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Tahlillarga qaytish</span>
        </Link>
        <div className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-5 text-sm text-red-700 dark:text-red-300">
          {error || 'Hujjat topilmadi.'}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <Link
          to="/dashboard/analyses"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-blue-700 dark:hover:text-blue-400"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Barcha tahlillar</span>
        </Link>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleToggleSave}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
              doc.isSaved
                ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-400'
                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Bookmark className="h-3.5 w-3.5" />
            <span>{doc.isSaved ? 'Saqlangan' : 'Saqlash'}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Chop etish</span>
          </button>
          <button
            type="button"
            onClick={handleDelete}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>O‘chirish</span>
          </button>
        </div>
      </div>

      {/* Header card */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {doc.category} · {doc.fileName} ·{' '}
              <span className="font-mono tabular-nums">{formatBytes(doc.fileSizeBytes)}</span> ·{' '}
              {formatDateTime(doc.createdAt)}
            </p>
            <h1 className="mt-1.5 font-display text-2xl font-bold text-slate-900 dark:text-white">
              {doc.title}
            </h1>
          </div>
          <div className="shrink-0">
            <RiskLabel level={doc.riskLevel} />
          </div>
        </div>

        <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-1.5">
            Umumiy xulosa
          </h2>
          <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">{doc.summary}</p>
          {doc.riskReason && (
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              Xavf bahosi asosi: {doc.riskReason}
            </p>
          )}
        </div>

        {doc.plainLanguageExplanation && (
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-1.5">
              Oddiy tilda tushuntirish
            </h2>
            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
              {doc.plainLanguageExplanation}
            </p>
          </div>
        )}
      </section>

      {/* Risky Clauses */}
      {doc.riskyClauses.length > 0 && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            E’tibor talab qiluvchi va xavfli bandlar ({doc.riskyClauses.length})
          </h2>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {doc.riskyClauses.map((clause, idx) => (
              <div key={`${clause.title}_${idx}`} className="py-4 first:pt-0 last:pb-0 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {idx + 1}. {clause.title}
                  </h3>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    <span className={`font-semibold ${riskTextColor(clause.severity)}`}>
                      {riskLabelUz(clause.severity)}
                    </span>{' '}
                    · {clause.pageRef}
                  </span>
                </div>
                {clause.quote && (
                  <blockquote className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 px-4 py-2.5 text-xs text-slate-600 dark:text-slate-400 italic">
                    “{clause.quote}”
                  </blockquote>
                )}
                <p className="text-sm text-slate-700 dark:text-slate-300">{clause.explanation}</p>
                {clause.suggestion && (
                  <p className="text-xs text-blue-700 dark:text-blue-400">
                    Tavsiya: {clause.suggestion}
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Financial Terms & Obligations */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {doc.financialTerms.length > 0 && (
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white mb-4">
              Moliyaviy shartlar va jarimalar
            </h2>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {doc.financialTerms.map((term, i) => (
                <div key={`${term.label}_${i}`} className="py-2.5 flex items-start justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-white">{term.label}</p>
                    {term.note && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">{term.note}</p>
                    )}
                  </div>
                  <p className="font-mono text-sm font-semibold text-slate-900 dark:text-white tabular-nums text-right shrink-0">
                    {term.value}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        {doc.obligations.length > 0 && (
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white mb-4">
              Asosiy majburiyatlar
            </h2>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {doc.obligations.map((ob, i) => (
                <div key={`${ob.party}_${i}`} className="py-2.5 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      {ob.party}
                    </span>
                    <span className="font-mono tabular-nums">{ob.deadline}</span>
                  </div>
                  <p className="text-sm text-slate-700 dark:text-slate-300">{ob.obligation}</p>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Recommendations */}
      {doc.recommendations.length > 0 && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white mb-3">
            Tavsiyalar (Imzolashdan oldin)
          </h2>
          <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-300">
            {doc.recommendations.map((rec, i) => (
              <li key={i} className="flex items-start gap-2.5">
                <span className="font-mono text-xs text-blue-700 dark:text-blue-400 mt-1">
                  0{i + 1}.
                </span>
                <span>{rec}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Glossary */}
      {doc.glossary.length > 0 && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white mb-3">
            Atamalar lug‘ati
          </h2>
          <dl className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
            {doc.glossary.map((g, i) => (
              <div key={i}>
                <dt className="font-semibold text-slate-900 dark:text-white">{g.term}</dt>
                <dd className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">{g.meaning}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {/* Inline AI Chat */}
      <section className="no-print rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
          AI bilan suhbat
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Ushbu hujjat bo‘yicha aniqlashtiruvchi savol bering — javob faqat hujjat ma’lumotiga
          tayanib shakllantiriladi.
        </p>

        {doc.chatMessages.length > 0 && (
          <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
            {doc.chatMessages.map((msg) => (
              <div
                key={msg.id}
                className={`rounded-xl px-4 py-3 text-sm leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-blue-700 text-white ml-8'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 mr-8'
                }`}
              >
                <p className="whitespace-pre-line">{msg.content}</p>
              </div>
            ))}
          </div>
        )}

        <form onSubmit={handleAsk} className="flex items-center gap-2">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Masalan: Shartnomani muddatidan oldin bekor qilsam jarima bormi?"
            className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-2.5 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending || !question.trim()}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap"
          >
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            <span className="hidden sm:inline">Yuborish</span>
          </button>
        </form>
      </section>
    </div>
  );
}
