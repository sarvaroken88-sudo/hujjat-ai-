import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  User as UserIcon,
} from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Brand } from '../components/Brand';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ApiError, apiRequest } from '../lib/api';
import type { User } from '../types';

function evaluatePasswordStrength(password: string): {
  score: number;
  label: string;
  color: string;
} {
  if (!password) return { score: 0, label: '', color: 'bg-slate-200 dark:bg-slate-800' };
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/\d/.test(password) || /[^A-Za-z0-9]/.test(password)) score += 1;
  if (score <= 1) return { score: 1, label: 'Kuchsiz', color: 'bg-red-500' };
  if (score === 2) return { score: 2, label: 'O‘rtacha', color: 'bg-amber-500' };
  if (score === 3) return { score: 3, label: 'Yaxshi', color: 'bg-blue-600' };
  return { score: 4, label: 'Kuchli', color: 'bg-emerald-600' };
}

export function RegisterPage() {
  const { register, setUserDirectly } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState('');
  const [verifyToken, setVerifyToken] = useState<string | null>(null);

  const strength = evaluatePasswordStrength(password);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    const cleanName = fullName.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (cleanName.length < 2) {
      setError('To‘liq ism kamida 2 ta belgidan iborat bo‘lishi kerak.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      setError('To‘g‘ri email manzil kiriting (masalan: ism@gmail.com).');
      return;
    }
    if (password.length < 8) {
      setError('Parol kamida 8 ta belgidan iborat bo‘lishi kerak.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Parol va tasdiqlash paroli bir xil emas.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await register({
        fullName: cleanName,
        email: cleanEmail,
        password,
        companyName: companyName.trim() || undefined,
      });

      if (result.emailVerifyPreviewToken) {
        setVerifyToken(result.emailVerifyPreviewToken);
        showToast('Hisob muvaffaqiyatli yaratildi! Emailni tasdiqlashingiz mumkin.', 'success');
      } else {
        showToast('Ro‘yxatdan muvaffaqiyatli o‘tdingiz!', 'success');
        navigate('/dashboard');
      }
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Ro‘yxatdan o‘tishda xatolik yuz berdi. Qayta urinib ko‘ring.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyEmail = async () => {
    if (!verifyToken) return;
    setVerifying(true);
    setError('');
    try {
      const data = await apiRequest<{ user: User }>('/api/auth/verify-email', {
        method: 'POST',
        body: JSON.stringify({ token: verifyToken }),
      });
      setUserDirectly(data.user);
      showToast('Email muvaffaqiyatli tasdiqlandi!', 'success');
      navigate('/dashboard');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Emailni tasdiqlashda xatolik yuz berdi.');
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col justify-center py-12 px-4 sm:px-6">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <div className="flex items-center justify-between mb-6">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-blue-700 dark:hover:text-blue-400 transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Bosh sahifa</span>
          </Link>
          <Brand to="/" />
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 shadow-sm">
          {verifyToken ? (
            <div className="space-y-4">
              <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                Emailni tasdiqlang
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Hisobingiz yaratildi va Bepul tarif (oyiga 5 ta tahlil) faollashtirildi. Quyidagi
                tugma orqali email manzilingizni tasdiqlab kabinetga kiring.
              </p>

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 px-4 py-3 text-sm text-red-700 dark:text-red-300"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="button"
                onClick={handleVerifyEmail}
                disabled={verifying}
                className="w-full rounded-xl bg-blue-700 py-2.5 px-4 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 transition-colors"
              >
                {verifying ? 'Tasdiqlanmoqda...' : 'Emailni tasdiqlash va kirish'}
              </button>
              <button
                type="button"
                onClick={() => navigate('/dashboard')}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 py-2.5 px-4 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                Keyinroq tasdiqlash
              </button>
            </div>
          ) : (
            <>
              <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                Hisob yaratish
              </h1>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                Bepul tarifda oyiga 5 ta hujjat tahlili darhol taqdim etiladi.
              </p>

              {error && (
                <div
                  role="alert"
                  className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 px-4 py-3 text-sm text-red-700 dark:text-red-300"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
                <div>
                  <label
                    htmlFor="reg-fullname"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    To‘liq ism
                  </label>
                  <div className="relative">
                    <UserIcon className="h-4 w-4 text-slate-400 absolute left-3.5 top-3" />
                    <input
                      id="reg-fullname"
                      type="text"
                      required
                      autoComplete="name"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Sarvar Qulmurodov"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="reg-email"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Email manzil
                  </label>
                  <div className="relative">
                    <Mail className="h-4 w-4 text-slate-400 absolute left-3.5 top-3" />
                    <input
                      id="reg-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="sarvar@gmail.com"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="reg-company"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Kompaniya (ixtiyoriy)
                  </label>
                  <input
                    id="reg-company"
                    type="text"
                    autoComplete="organization"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="Masalan: Delta Trade MChJ"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-2.5 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="reg-password"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Parol (kamida 8 ta belgi)
                  </label>
                  <div className="relative">
                    <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-3" />
                    <input
                      id="reg-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-10 py-2.5 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-0.5"
                      aria-label={showPassword ? 'Parolni yashirish' : 'Parolni ko‘rsatish'}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {password.length > 0 && (
                    <div className="mt-2 flex items-center gap-2">
                      <div className="flex-1 grid grid-cols-4 gap-1 h-1.5">
                        {[1, 2, 3, 4].map((step) => (
                          <span
                            key={step}
                            className={`rounded-full ${
                              strength.score >= step
                                ? strength.color
                                : 'bg-slate-200 dark:bg-slate-800'
                            }`}
                          />
                        ))}
                      </div>
                      <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {strength.label}
                      </span>
                    </div>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="reg-confirm"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Parolni tasdiqlang
                  </label>
                  <div className="relative">
                    <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-3" />
                    <input
                      id="reg-confirm"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Parolni qayta kiriting"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-xl bg-blue-700 py-2.5 px-4 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 transition-colors"
                >
                  {submitting ? 'Yaratilmoqda...' : 'Ro‘yxatdan o‘tish'}
                </button>
              </form>

              <div className="mt-6 border-t border-slate-100 dark:border-slate-800 pt-5 flex items-center justify-between text-sm">
                <span className="text-slate-600 dark:text-slate-400">Akkauntingiz bormi?</span>
                <Link
                  to="/login"
                  className="font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                >
                  Kirish
                </Link>
              </div>
            </>
          )}
        </div>

        <div className="mt-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-xs shadow-sm space-y-3">
          <p className="font-semibold text-slate-900 dark:text-white">
            Demo rejim: tayyor login va parollar
          </p>
          <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2.5">
            <div className="space-y-0.5 text-slate-600 dark:text-slate-300">
              <p className="font-medium text-slate-900 dark:text-white">Demo foydalanuvchi (Pro)</p>
              <p className="font-mono">demo@hujjat-ai.uz</p>
              <p className="font-mono">demo12345</p>
            </div>
            <Link
              to="/login"
              className="shrink-0 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/60 px-2.5 py-1.5 font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors"
            >
              Kirish
            </Link>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2.5">
            <div className="space-y-0.5 text-slate-600 dark:text-slate-300">
              <p className="font-medium text-slate-900 dark:text-white">Admin panel</p>
              <p className="font-mono">Login: admin123</p>
              <p className="font-mono">Parol: 123admin</p>
            </div>
            <Link
              to="/admin"
              className="shrink-0 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              Ochish
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
