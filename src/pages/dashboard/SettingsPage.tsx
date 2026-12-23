import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useToast } from '../../context/ToastContext';
import { apiRequest } from '../../lib/api';
import type { User } from '../../types';

export function SettingsPage() {
  const { user, setUserDirectly, logout } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const handleDepthChange = async (preferredDepth: 'standard' | 'detailed') => {
    try {
      const data = await apiRequest<{ user: User }>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ preferredDepth }),
      });
      setUserDirectly(data.user);
      showToast('Standart tahlil rejimi yangilandi.', 'success');
    } catch {
      showToast('Saqlashda xatolik.', 'error');
    }
  };

  const handleLogoutAll = async () => {
    try {
      await apiRequest('/api/auth/logout-all', { method: 'POST' });
    } catch {
      // Ignore error and clear local auth
    }
    await logout();
    showToast('Barcha qurilmalardagi sessiyalar yopildi.', 'info');
    navigate('/login');
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          Sozlamalar
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Ko‘rinish, tahlil chuqurligi va xavfsizlik sozlamalari.
        </p>
      </div>

      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-200 dark:divide-slate-800">
        <div className="p-6 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Tungi rejim</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Yorug‘ yoki qorong‘i interfeys mavzusini tanlang.
            </p>
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {isDark ? 'Yorug‘ rejim' : 'Tungi rejim'}
          </button>
        </div>

        <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Standart tahlil chuqurligi
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Yangi hujjat yuklanganda avtomatik tanlanadigan rejim.
            </p>
          </div>
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80">
            <button
              type="button"
              onClick={() => handleDepthChange('standard')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${
                user?.preferredDepth !== 'detailed'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Standart
            </button>
            <button
              type="button"
              onClick={() => handleDepthChange('detailed')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${
                user?.preferredDepth === 'detailed'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Chuqur
            </button>
          </div>
        </div>

        <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Xavfsiz sessiyalar
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Barcha qurilmalardagi faol sessiyalarni tugatish va qayta kirish.
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogoutAll}
            className="rounded-xl border border-red-200 dark:border-red-900 px-4 py-2 text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 whitespace-nowrap"
          >
            Barcha qurilmalardan chiqish
          </button>
        </div>
      </section>
    </div>
  );
}
