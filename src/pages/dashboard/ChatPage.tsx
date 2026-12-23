import { Loader2, MessageSquare, Send } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useToast } from '../../context/ToastContext';
import { ApiError, apiRequest } from '../../lib/api';
import type { ChatMessage, DocumentAnalysis } from '../../types';

export function ChatPage() {
  const { showToast } = useToast();
  const [docs, setDocs] = useState<DocumentAnalysis[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    apiRequest<{ documents: DocumentAnalysis[] }>('/api/documents')
      .then((data) => {
        setDocs(data.documents);
        if (data.documents.length > 0) setSelectedId(data.documents[0].id);
      })
      .finally(() => setLoading(false));
  }, []);

  const activeDoc = docs.find((d) => d.id === selectedId) ?? null;

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeDoc || !question.trim()) return;
    setSending(true);
    try {
      const data = await apiRequest<{ messages: ChatMessage[] }>(
        `/api/documents/${activeDoc.id}/chat`,
        {
          method: 'POST',
          body: JSON.stringify({ question: question.trim() }),
        }
      );
      setDocs((prev) =>
        prev.map((d) => (d.id === activeDoc.id ? { ...d, chatMessages: data.messages } : d))
      );
      setQuestion('');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Javob olib bo‘lmadi.', 'error');
    } finally {
      setSending(false);
    }
  };

  if (loading) {
    return <div className="py-12 text-center text-sm text-slate-500">Yuklanmoqda...</div>;
  }

  if (docs.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center">
        <MessageSquare className="h-8 w-8 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
        <h1 className="font-display text-lg font-bold text-slate-900 dark:text-white">
          Suhbat uchun hujjat yo‘q
        </h1>
        <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
          Avval kamida bitta hujjat yuklab tahlil qiling.
        </p>
        <Link
          to="/dashboard/upload"
          className="mt-5 inline-flex items-center rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800"
        >
          Hujjat yuklash
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            AI bilan suhbat
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Tahlil qilingan hujjatni tanlang va istalgan band bo‘yicha savol bering.
          </p>
        </div>
        <select
          value={selectedId}
          onChange={(e) => setSelectedId(e.target.value)}
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2.5 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none max-w-xs"
        >
          {docs.map((d) => (
            <option key={d.id} value={d.id}>
              {d.title}
            </option>
          ))}
        </select>
      </div>

      {activeDoc && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col min-h-[420px]">
          <div className="flex-1 space-y-3 overflow-y-auto mb-4">
            {activeDoc.chatMessages.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                <p>Tanlangan hujjat: <strong className="text-slate-900 dark:text-white">{activeDoc.title}</strong></p>
                <p className="mt-1 text-xs">
                  Masalan: “Bu hujjatdagi eng katta moliyaviy xavf nimada?” deb so‘rang.
                </p>
              </div>
            ) : (
              activeDoc.chatMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`rounded-xl px-4 py-3 text-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-blue-700 text-white ml-10'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 mr-10'
                  }`}
                >
                  <p className="whitespace-pre-line">{msg.content}</p>
                </div>
              ))
            )}
          </div>

          <form onSubmit={handleSend} className="flex items-center gap-2 pt-4 border-t border-slate-200 dark:border-slate-800">
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Hujjat bo‘yicha savolingizni yozing..."
              className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-2.5 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending || !question.trim()}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap"
            >
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              <span>Yuborish</span>
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
