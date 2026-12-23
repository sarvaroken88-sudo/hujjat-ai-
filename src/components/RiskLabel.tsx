import { AlertTriangle, CheckCircle2, ShieldAlert } from 'lucide-react';
import { riskLabelUz, riskTextColor } from '../lib/format';
import type { RiskLevel } from '../types';

export function RiskLabel({ level }: { level: RiskLevel }) {
  const Icon =
    level === 'high' ? ShieldAlert : level === 'medium' ? AlertTriangle : CheckCircle2;
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${riskTextColor(level)}`}>
      <Icon className="h-3.5 w-3.5 shrink-0" />
      <span>{riskLabelUz(level)}</span>
    </span>
  );
}
