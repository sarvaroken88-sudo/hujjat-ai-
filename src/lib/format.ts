import type { RiskLevel } from '../types';

export function formatUzs(amount: number): string {
  if (amount === 0) return 'Bepul';
  return `${new Intl.NumberFormat('uz-UZ').format(amount).replace(/,/g, ' ')} so‘m`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('uz-UZ', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('uz-UZ', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function riskLabelUz(level: RiskLevel): string {
  if (level === 'high') return 'Yuqori xavf';
  if (level === 'medium') return 'O‘rta xavf';
  return 'Past xavf';
}

export function riskTextColor(level: RiskLevel): string {
  if (level === 'high') return 'text-red-700 dark:text-red-400';
  if (level === 'medium') return 'text-amber-700 dark:text-amber-400';
  return 'text-emerald-700 dark:text-emerald-400';
}

export function paymentStatusLabelUz(status: 'pending' | 'approved' | 'rejected'): string {
  if (status === 'approved') return 'Tasdiqlangan';
  if (status === 'rejected') return 'Rad etilgan';
  return 'Kutilmoqda';
}
