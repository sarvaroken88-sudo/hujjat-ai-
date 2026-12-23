import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  FileSearch,
  Lock,
  MessageSquareText,
  Moon,
  ShieldCheck,
  Sun,
  UploadCloud,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Brand } from '../components/Brand';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { apiRequest } from '../lib/api';
import { formatUzs } from '../lib/format';
import type { Plan } from '../types';

const FALLBACK_PLANS: Plan[] = [
  {
    id: 'free',
    name: 'Bepul',
    audience: 'Sinab ko‘rish va shaxsiy hujjatlar uchun',
    priceMonthlyUzs: 0,
    monthlyLimit: 5,
    maxFileSizeMb: 5,
    chatEnabled: false,
    prioritySupport: false,
    highlighted: false,
    features: [
      'Oyiga 5 ta hujjat tahlili',
      'Maksimal fayl hajmi 5 MB',
      'Xavfli bandlar va oddiy izoh',
      'PDF / DOCX / JPG / PNG / TXT',
      'Zero-Retention maxfiylik',
    ],
  },
  {
    id: 'pro',
    name: 'Pro',
    audience: 'Faol mutaxassislar va tadbirkorlar uchun',
    priceMonthlyUzs: 99000,
    monthlyLimit: 50,
    maxFileSizeMb: 15,
    chatEnabled: true,
    prioritySupport: false,
    highlighted: true,
    features: [
      'Oyiga 50 ta hujjat tahlili',
      'Maksimal fayl hajmi 15 MB',
      'Hujjat bo‘yicha AI bilan suhbat',
      'Batafsil jarima va majburiyatlar jadvali',
      'Saqlangan tahlillar va chop etish',
    ],
  },
  {
    id: 'business',
    name: 'Business',
    audience: 'Kompaniyalar va yuridik bo‘limlar uchun',
    priceMonthlyUzs: 299000,
    monthlyLimit: 300,
    maxFileSizeMb: 25,
    chatEnabled: true,
    prioritySupport: true,
    highlighted: false,
    features: [
      'Oyiga 300 ta hujjat tahlili',
      'Maksimal fayl hajmi 25 MB',
      'Cheksiz hujjat bo‘yicha AI suhbat',
      'Ustuvor texnik yordam',
      'Barcha tahlillarni eksport qilish',
    ],
  },
];

const FAQ_ITEMS = [
  {
    q: 'Yuklangan hujjatlarim xavfsiz saqlanadimi?',
    a: 'Asl fayllar (PDF, DOCX, rasm) tahlil jarayonida faqat operativ xotirada qayta ishlanadi va natija shakllangandan so‘ng darhol o‘chiriladi (Zero-Retention tamoyili).',
  },
  {
    q: 'Qaysi formatdagi hujjatlarni yuklash mumkin?',
    a: 'Platforma PDF, DOCX, TXT hamda hujjat suratlari (JPG, PNG, WEBP) bilan ishlaydi. Shuningdek, matnni to‘g‘ridan-to‘g‘ri nusxalab joylashtirish ham mumkin.',
  },
  {
    q: 'Bu rasmiy yuridik maslahat hisoblanadimi?',
    a: 'Yo‘q. Hujjat AI — hujjat mazmunini sodda o‘zbek tilida tushunish va e’tibor talab qiluvchi bandlarni tez ajratishga yordam beruvchi axborot-tahliliy vosita. Muhim nizolar uchun yurist bilan maslahatlashing.',
  },
  {
    q: 'Bepul tarifda nechta hujjat tahlil qilish mumkin?',
    a: 'Ro‘yxatdan o‘tgan har bir foydalanuvchiga Bepul tarifda oyiga 5 ta to‘liq AI hujjat tahlili darhol beriladi.',
  },
  {
    q: 'Shartnoma rus yoki ingliz tilida bo‘lsa ham ishlaydimi?',
    a: 'Ha. AI hujjatni o‘zbek, rus yoki ingliz tilida o‘qib, natija va izohlarni tushunarli o‘zbek tilida taqdim etadi.',
  },
];

export function LandingPage() {
  const { user } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [plans, setPlans] = useState<Plan[]>(FALLBACK_PLANS);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  useEffect(() => {
    apiRequest<{ plans: Plan[] }>('/api/subscriptions/plans', { skipAuthRefresh: true })
      .then((data) => {
        if (Array.isArray(data.plans) && data.plans.length > 0) setPlans(data.plans);
      })
      .catch(() => {
        // Keep default plan table visible if server request fails
      });
  }, []);

  const handlePrimaryCta = () => {
    navigate(user ? (user.role === 'admin' ? '/admin' : '/dashboard') : '/register');
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="sticky top-0 z-40 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/95 dark:bg-slate-950/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-6 py-3.5">
          <Brand to="/" />

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a
              href="#imkoniyatlar"
              className="hover:text-blue-700 dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0"
            >
              Imkoniyatlar
            </a>
            <a
              href="#xavfsizlik"
              className="hover:text-blue-700 dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0"
            >
              Xavfsizlik
            </a>
            <a
              href="#tariflar"
              className="hover:text-blue-700 dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0"
            >
              Tariflar
            </a>
            <a
              href="#savollar"
              className="hover:text-blue-700 dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0"
            >
              Savollar
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900 transition-colors"
              aria-label="Mavzuni almashtirish"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={handlePrimaryCta}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
            >
              <span>{user ? 'Kabinetga o‘tish' : 'Boshlash'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="mx-auto max-w-7xl px-6 pt-14 pb-20 lg:pt-20 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
            <div className="lg:col-span-7 flex flex-col justify-center">
              <p className="text-sm font-semibold text-blue-700 dark:text-blue-400 mb-3">
                O‘zbekiston uchun hujjat tahlili platformasi
              </p>
              <h1
                className="font-display font-bold tracking-tight text-slate-900 dark:text-white leading-[1.12] mb-5"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', textWrap: 'balance' }}
              >
                Murakkab shartnomalarni oddiy o‘zbek tilida tushuning
              </h1>
              <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl mb-8">
                Kredit shartnomasi, soliq xati, bank bayonoti yoki ish hujjatini yuklang. Sun’iy
                intellekt har bir bandni oddiy tilda izohlaydi, yashirin jarimalar va bir tomonlama
                majburiyatlarni sahifa raqami bilan ajratib beradi.
              </p>

              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={handlePrimaryCta}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap"
                >
                  <span>{user ? 'Hujjat tahlil qilish' : 'Bepul hisob yaratish'}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                <Link
                  to="/login"
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-6 py-3 text-sm font-semibold text-slate-800 dark:text-slate-200 hover:border-blue-600 dark:hover:border-blue-500 transition-colors whitespace-nowrap"
                >
                  Tizimga kirish
                </Link>
              </div>

              <div className="mt-8 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                <span>PDF, DOCX, JPG, PNG, TXT</span>
                <span aria-hidden="true">·</span>
                <span>Oyiga 5 ta bepul tahlil</span>
                <span aria-hidden="true">·</span>
                <span>Asl fayl tahlildan so‘ng o‘chiriladi</span>
              </div>
            </div>

            {/* Interactive Preview Card */}
            <div className="lg:col-span-5 flex flex-col">
              <div className="flex-1 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between">
                <div>
                  <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Namuna tahlil · Bank / Kredit
                      </p>
                      <h2 className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-white">
                        Avtokredit shartnomasi.pdf
                      </h2>
                    </div>
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400 shrink-0">
                      <AlertTriangle className="h-4 w-4" />
                      <span>O‘rta xavf</span>
                    </span>
                  </div>

                  <div className="py-4 border-b border-slate-200 dark:border-slate-800 space-y-2">
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Umumiy xulosa
                    </p>
                    <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                      Shartnoma 36 oyga yillik 24% stavkada tuzilgan. Muddatidan oldin yopishda
                      jarima yo‘q, ammo kechikish penyasi bozor o‘rtachasidan yuqori.
                    </p>
                  </div>

                  <div className="py-4 space-y-3">
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Aniqlangan muhim bandlar
                    </p>
                    <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-3.5 border border-slate-200/80 dark:border-slate-800">
                      <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-1">
                        <span className="font-semibold text-red-700 dark:text-red-400">
                          Yuqori · 4.2-band
                        </span>
                        <span className="font-mono tabular-nums">3-sahifa</span>
                      </div>
                      <p className="text-sm font-medium text-slate-900 dark:text-white">
                        Kunlik 0.5% penya (yillik 182% ga teng)
                      </p>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        To‘lov 10 kunga kechiksa, qarz qoldig‘iga qo‘shimcha 5% jarima hisoblanadi.
                      </p>
                    </div>

                    <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-3.5 border border-slate-200/80 dark:border-slate-800">
                      <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-1">
                        <span className="font-semibold text-amber-700 dark:text-amber-400">
                          O‘rta · 6.1-band
                        </span>
                        <span className="font-mono tabular-nums">5-sahifa</span>
                      </div>
                      <p className="text-sm font-medium text-slate-900 dark:text-white">
                        Sug‘urtani har yili uzaytirish majburiyati
                      </p>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        KASKO polisi muddati o‘tsa, bank jarima qo‘llashi mumkin.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-3 gap-4 text-center">
                  <div>
                    <p className="font-mono text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                      24%
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Yillik stavka</p>
                  </div>
                  <div>
                    <p className="font-mono text-lg font-bold text-red-700 dark:text-red-400 tabular-nums">
                      0.5%
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Kunlik penya</p>
                  </div>
                  <div>
                    <p className="font-mono text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                      36 oy
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Muddat</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* How it works / Capabilities */}
        <section
          id="imkoniyatlar"
          className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40 py-20"
        >
          <div className="mx-auto max-w-7xl px-6">
            <div className="max-w-2xl mb-12">
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
                Hujjat AI qanday ishlaydi?
              </h2>
              <p className="mt-2.5 text-slate-600 dark:text-slate-300">
                Uch bosqichda murakkab yuridik matnni aniq xulosa, xavflar ro‘yxati va amaliy
                tavsiyalarga aylantiring.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950 p-6">
                <div className="h-11 w-11 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 flex items-center justify-center mb-4">
                  <UploadCloud className="h-5 w-5" />
                </div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  01. Hujjatni yuklang
                </h3>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  PDF, DOCX, TXT fayl yoki telefon orqali olingan rasmni yuklang. Shuningdek,
                  matnni to‘g‘ridan-to‘g‘ri kiritishingiz mumkin.
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950 p-6">
                <div className="h-11 w-11 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 flex items-center justify-center mb-4">
                  <FileSearch className="h-5 w-5" />
                </div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  02. AI xavflarni ajratadi
                </h3>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Jarima, penya, avtomatik uzaytirish va bir tomonlama majburiyatlarni hujjatdagi
                  aniq iqtibos hamda sahifa raqami bilan ko‘rsatadi.
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950 p-6">
                <div className="h-11 w-11 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 flex items-center justify-center mb-4">
                  <MessageSquareText className="h-5 w-5" />
                </div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  03. Aniq savol bering
                </h3>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  “Shartnomani muddatidan oldin bekor qilsam nima bo‘ladi?” kabi savollarga hujjat
                  mazmuniga tayanib darhol javob oling.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Security Section */}
        <section id="xavfsizlik" className="py-20">
          <div className="mx-auto max-w-7xl px-6">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-7">
                <p className="text-sm font-semibold text-blue-700 dark:text-blue-400 mb-2">
                  Maxfiylik va Zero-Retention
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
                  Asl fayllar tahlildan so‘ng avtomatik o‘chiriladi
                </h2>
                <p className="mt-3 text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                  Siz yuklagan PDF, DOCX yoki surat server diskiga yozilmaydi. Tahlil jarayoni
                  operativ xotirada amalga oshiriladi va natija shakllangandan so‘ng asl fayl darhol
                  yo‘q qilinadi. Hisobingiz parollari kriptografik scrypt usulida shifrlanadi.
                </p>
              </div>
              <div className="lg:col-span-5 space-y-4">
                <div className="flex items-start gap-3">
                  <ShieldCheck className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Diskka yozilmaydigan qayta ishlash
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                      Yuklangan fayl faqat xotirada tahlil qilinadi va darhol tozalanadi.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Lock className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      To‘qima ma’lumotlarsiz dalil
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                      Har bir xulosa hujjatdagi asl iqtibos va band raqamiga tayangan holda beriladi.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Pricing */}
        <section
          id="tariflar"
          className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40 py-20"
        >
          <div className="mx-auto max-w-7xl px-6">
            <div className="max-w-2xl mb-12">
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
                Shaffof obuna rejalari
              </h2>
              <p className="mt-2.5 text-slate-600 dark:text-slate-300">
                Bepul tarif bilan darhol boshlang. Hajm oshganida Pro yoki Business rejasiga o‘ting.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
              {plans.map((plan) => (
                <div
                  key={plan.id}
                  className={`rounded-2xl border p-7 flex flex-col justify-between bg-slate-50/70 dark:bg-slate-950 ${
                    plan.highlighted
                      ? 'border-blue-600 dark:border-blue-500 ring-1 ring-blue-600/20'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                        {plan.name}
                      </h3>
                      {plan.highlighted && (
                        <span className="text-xs font-semibold text-blue-700 dark:text-blue-400">
                          Tavsiya etiladi
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                      {plan.audience}
                    </p>
                    <p className="mt-6 font-display text-3xl font-bold text-slate-900 dark:text-white tabular-nums">
                      {formatUzs(plan.priceMonthlyUzs)}
                      {plan.priceMonthlyUzs > 0 && (
                        <span className="text-sm font-normal text-slate-500 dark:text-slate-400">
                          {' '}
                          / oy
                        </span>
                      )}
                    </p>

                    <ul className="mt-6 space-y-2.5 text-sm text-slate-700 dark:text-slate-300 border-t border-slate-200 dark:border-slate-800 pt-5">
                      {plan.features.map((feat) => (
                        <li key={feat} className="flex items-start gap-2">
                          <span className="text-blue-700 dark:text-blue-400 font-semibold">—</span>
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    onClick={() => navigate(user ? '/dashboard/plans' : '/register')}
                    className={`mt-8 w-full rounded-xl py-2.5 px-4 text-sm font-semibold transition-colors ${
                      plan.highlighted
                        ? 'bg-blue-700 text-white hover:bg-blue-800'
                        : 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white hover:border-blue-600'
                    }`}
                  >
                    {plan.id === 'free' ? 'Bepul boshlash' : `${plan.name} rejasini tanlash`}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="savollar" className="border-t border-slate-200 dark:border-slate-800 py-20">
          <div className="mx-auto max-w-4xl px-6">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white mb-8">
              Ko‘p beriladigan savollar
            </h2>
            <div className="divide-y divide-slate-200 dark:divide-slate-800 border-y border-slate-200 dark:border-slate-800">
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q} className="py-4">
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      className="flex w-full items-center justify-between text-left gap-4 py-1 font-display font-semibold text-slate-900 dark:text-white"
                    >
                      <span>{item.q}</span>
                      <ChevronDown
                        className={`h-4 w-4 text-slate-500 transition-transform shrink-0 ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <p className="mt-2.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                        {item.a}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 py-10 bg-white dark:bg-slate-950">
        <div className="mx-auto max-w-7xl px-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <Brand to="/" />
            <span className="text-xs text-slate-500 dark:text-slate-400">
              © {new Date().getFullYear()} Hujjat AI. Barcha huquqlar himoyalangan.
            </span>
          </div>
          <div className="flex items-center gap-6 text-xs text-slate-500 dark:text-slate-400">
            <Link to="/login" className="hover:text-slate-900 dark:hover:text-white transition-colors">
              Foydalanuvchi kirishi
            </Link>
            <Link to="/register" className="hover:text-slate-900 dark:hover:text-white transition-colors">
              Ro‘yxatdan o‘tish
            </Link>
            <Link to="/admin" className="hover:text-slate-900 dark:hover:text-white transition-colors">
              Admin panel
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
