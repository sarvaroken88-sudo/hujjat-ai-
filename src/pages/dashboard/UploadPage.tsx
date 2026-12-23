import { AlertCircle, CheckCircle2, Circle, FileText, Loader2, Trash2, UploadCloud } from 'lucide-react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { ApiError, apiRequest } from '../../lib/api';
import { formatBytes } from '../../lib/format';
import type { DocumentAnalysis } from '../../types';

const ACCEPTED_EXTENSIONS = ['.pdf', '.docx', '.jpg', '.jpeg', '.png', '.webp', '.txt'];

const ANALYSIS_STAGES = [
  { threshold: 0, label: 'Fayl tekshirilmoqda va yuborilmoqda' },
  { threshold: 18, label: 'Hujjat matni va sahifalari o‘qilmoqda' },
  { threshold: 40, label: 'Moliyaviy shartlar va muddatlar ajratilmoqda' },
  { threshold: 64, label: 'Jarima, penya va xavfli bandlar tekshirilmoqda' },
  { threshold: 84, label: 'Oddiy o‘zbek tilida xulosa tayyorlanmoqda' },
];

const WAITING_TIPS = [
  'Asl faylingiz tahlil tugashi bilan server xotirasidan avtomatik o‘chiriladi.',
  'AI har bir xavfli bandni hujjatdagi aniq iqtibos va sahifa raqami bilan ko‘rsatadi.',
  'Natija tayyor bo‘lgach, hujjat bo‘yicha qo‘shimcha savollarni AI bilan suhbatda berishingiz mumkin.',
  'Kredit yoki ijara shartnomalarida kunlik penya va muddatidan oldin bekor qilish shartlariga alohida e’tibor bering.',
];

export function UploadPage() {
  const { user, refreshUser } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const progressTimerRef = useRef<number | null>(null);
  const elapsedTimerRef = useRef<number | null>(null);

  const [mode, setMode] = useState<'file' | 'text'>('file');
  const [file, setFile] = useState<File | null>(null);
  const [rawText, setRawText] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [depth, setDepth] = useState<'standard' | 'detailed'>(user?.preferredDepth ?? 'standard');
  const [dragging, setDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [error, setError] = useState('');

  const stopTimers = () => {
    if (progressTimerRef.current !== null) {
      window.clearInterval(progressTimerRef.current);
      progressTimerRef.current = null;
    }
    if (elapsedTimerRef.current !== null) {
      window.clearInterval(elapsedTimerRef.current);
      elapsedTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => stopTimers();
  }, []);

  const startProgressSimulation = () => {
    stopTimers();
    setProgress(5);
    setElapsedSec(0);
    const startTime = Date.now();

    elapsedTimerRef.current = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - startTime) / 1000));
    }, 500);

    progressTimerRef.current = window.setInterval(() => {
      setProgress((prev) => {
        if (prev >= 95) return 95;
        // Fast start, then gentle deceleration so it feels smooth and honest until Gemini finishes
        const step =
          prev < 25 ? 4.2 : prev < 50 ? 2.6 : prev < 72 ? 1.5 : prev < 86 ? 0.8 : 0.35;
        return Math.min(95, Number((prev + step).toFixed(1)));
      });
    }, 280);
  };

  const maxSizeMb = user?.maxFileSizeMb ?? 5;
  const remaining = Math.max(0, (user?.monthlyLimit ?? 5) - (user?.usedThisMonth ?? 0));

  const handleSelectFile = (candidate: File | undefined | null) => {
    if (!candidate) return;
    setError('');
    const lower = candidate.name.toLowerCase();
    const ok = ACCEPTED_EXTENSIONS.some((ext) => lower.endsWith(ext));
    if (!ok) {
      setError('Faqat PDF, DOCX, JPG, PNG, WEBP yoki TXT fayllarni yuklash mumkin.');
      return;
    }
    if (candidate.size > maxSizeMb * 1024 * 1024) {
      setError(`Fayl hajmi ${maxSizeMb} MB dan oshmasligi kerak.`);
      return;
    }
    setFile(candidate);
    if (!customTitle) setCustomTitle(candidate.name.replace(/\.[^.]+$/, ''));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (mode === 'file' && !file) {
      setError('Tahlil qilish uchun fayl tanlang.');
      return;
    }
    if (mode === 'text' && rawText.trim().length < 20) {
      setError('Kamida 20 ta belgidan iborat hujjat matnini kiriting.');
      return;
    }

    setSubmitting(true);
    startProgressSimulation();
    try {
      let data: { document: DocumentAnalysis };
      if (mode === 'file' && file) {
        const fd = new FormData();
        fd.append('file', file);
        fd.append('depth', depth);
        if (customTitle.trim()) fd.append('title', customTitle.trim());
        data = await apiRequest<{ document: DocumentAnalysis }>('/api/documents/analyze', {
          method: 'POST',
          body: fd,
        });
      } else {
        data = await apiRequest<{ document: DocumentAnalysis }>('/api/documents/analyze', {
          method: 'POST',
          body: JSON.stringify({
            title: customTitle.trim() || 'Kiritilgan hujjat',
            rawText: rawText.trim(),
            depth,
          }),
        });
      }

      stopTimers();
      setProgress(100);
      await refreshUser();
      await new Promise((resolve) => window.setTimeout(resolve, 420));
      showToast('Hujjat muvaffaqiyatli tahlil qilindi!', 'success');
      navigate(`/dashboard/analyses/${data.document.id}`);
    } catch (err) {
      stopTimers();
      setProgress(0);
      setSubmitting(false);
      setError(
        err instanceof ApiError
          ? err.message
          : 'Hujjatni tahlil qilishda xatolik yuz berdi.'
      );
    }
  };

  const displayPercent = Math.round(progress);
  const activeStageIndex = ANALYSIS_STAGES.reduce(
    (acc, stage, idx) => (displayPercent >= stage.threshold ? idx : acc),
    0
  );
  const activeTip = WAITING_TIPS[Math.floor(elapsedSec / 4) % WAITING_TIPS.length];

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Hujjat yuklash va AI tahlil
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Shartnoma, bank, soliq yoki mehnat hujjatini yuklang — natija oddiy o‘zbek tilida
            tayyorlanadi.
          </p>
        </div>
        <div className="sm:text-right">
          <p className="text-xs text-slate-500 dark:text-slate-400">Oylik qolgan limit</p>
          <p className="font-mono text-lg font-bold text-blue-700 dark:text-blue-400 tabular-nums">
            {remaining} / {user?.monthlyLimit ?? 5}
          </p>
        </div>
      </div>

      {/* Mode Switch */}
      <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80">
        <button
          type="button"
          onClick={() => setMode('file')}
          className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
            mode === 'file'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          Fayl yuklash
        </button>
        <button
          type="button"
          onClick={() => setMode('text')}
          className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
            mode === 'text'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          Matn kiritish
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 px-4 py-3 text-sm text-red-700 dark:text-red-300"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        {mode === 'file' ? (
          <>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                handleSelectFile(e.dataTransfer.files?.[0]);
              }}
              onClick={() => !submitting && inputRef.current?.click()}
              className={`cursor-pointer rounded-2xl border-2 border-dashed p-10 text-center transition-colors ${
                dragging
                  ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30'
                  : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-blue-500'
              }`}
            >
              <input
                ref={inputRef}
                type="file"
                accept={ACCEPTED_EXTENSIONS.join(',')}
                className="hidden"
                onChange={(e) => handleSelectFile(e.target.files?.[0])}
              />
              <div className="mx-auto h-14 w-14 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 flex items-center justify-center mb-4">
                <UploadCloud className="h-7 w-7" />
              </div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Faylni bu yerga tashlang yoki kompyuterdan tanlang
              </h2>
              <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
                Qo‘llab-quvvatlanadi: PDF, DOCX, JPG, PNG, TXT · Maksimal hajm:{' '}
                <span className="font-mono tabular-nums">{maxSizeMb} MB</span>
              </p>
            </div>

            {file && (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="h-10 w-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 flex items-center justify-center shrink-0">
                    <FileText className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {file.name}
                    </p>
                    <p className="text-xs font-mono text-slate-500 tabular-nums">
                      {formatBytes(file.size)}
                    </p>
                  </div>
                </div>
                {!submitting && (
                  <button
                    type="button"
                    onClick={() => setFile(null)}
                    className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                    aria-label="Faylni olib tashlash"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            )}
          </>
        ) : (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <label
              htmlFor="raw-doc-text"
              className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2"
            >
              Hujjat matnini kiriting yoki nusxalab joylashtiring
            </label>
            <textarea
              id="raw-doc-text"
              rows={10}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="Shartnoma yoki xabarnoma matnini bu yerga joylashtiring..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>
        )}

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="doc-title"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
            >
              Tahlil nomi (ixtiyoriy)
            </label>
            <input
              id="doc-title"
              type="text"
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              placeholder="Masalan: Kvartira ijara shartnomasi"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none"
            />
          </div>
          <div>
            <label
              htmlFor="doc-depth"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
            >
              Tahlil chuqurligi
            </label>
            <select
              id="doc-depth"
              value={depth}
              onChange={(e) => setDepth(e.target.value as 'standard' | 'detailed')}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none"
            >
              <option value="standard">Standart (tez va lo‘nda)</option>
              <option value="detailed">Chuqur (batafsil izohlar bilan)</option>
            </select>
          </div>
        </div>

        {submitting && (
          <section
            aria-live="polite"
            className="rounded-2xl border border-blue-200 dark:border-blue-900 bg-white dark:bg-slate-900 p-6 space-y-5"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-blue-700 dark:text-blue-400">
                  {displayPercent === 100 ? 'Tahlil yakunlandi' : 'AI tahlil jarayonida'}
                </p>
                <h2 className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-white">
                  {displayPercent === 100
                    ? 'Tayyor! Natija ochilmoqda...'
                    : ANALYSIS_STAGES[activeStageIndex]?.label}
                </h2>
              </div>
              <div className="text-right shrink-0">
                <p className="font-mono text-3xl font-bold text-blue-700 dark:text-blue-400 tabular-nums leading-none">
                  {displayPercent}%
                </p>
                <p className="mt-1 font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {elapsedSec} s
                </p>
              </div>
            </div>

            <div
              className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={displayPercent}
            >
              <div
                className="h-full rounded-full bg-blue-700 dark:bg-blue-500 transition-[width] duration-300 ease-out"
                style={{ width: `${displayPercent}%` }}
              />
            </div>

            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              {ANALYSIS_STAGES.map((stage, idx) => {
                const isDone = displayPercent === 100 || idx < activeStageIndex;
                const isCurrent = displayPercent < 100 && idx === activeStageIndex;
                return (
                  <li
                    key={stage.label}
                    className={`flex items-center gap-2 text-xs ${
                      isDone
                        ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                        : isCurrent
                          ? 'text-slate-900 dark:text-white font-semibold'
                          : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {isDone ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                    ) : isCurrent ? (
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin text-blue-700 dark:text-blue-400" />
                    ) : (
                      <Circle className="h-4 w-4 shrink-0" />
                    )}
                    <span>{stage.label}</span>
                  </li>
                );
              })}
            </ul>

            <p className="pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Eslatma: {activeTip}
            </p>
          </section>
        )}

        <button
          type="submit"
          disabled={submitting || remaining === 0}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-700 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 transition-colors"
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span className="font-mono tabular-nums">Tahlil qilinmoqda... {displayPercent}%</span>
            </>
          ) : (
            <>
              <UploadCloud className="h-4 w-4" />
              <span>Tahlilni boshlash</span>
            </>
          )}
        </button>
      </form>
    </div>
  );
}
