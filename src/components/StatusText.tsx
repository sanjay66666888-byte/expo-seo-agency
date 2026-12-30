import { AlertTriangle, CheckCircle2, MinusCircle, XCircle } from 'lucide-react';
import type { AuditStatus } from '../types/audit.ts';

interface StatusTextProps {
  status: AuditStatus;
  className?: string;
}

export function StatusText({ status, className = '' }: StatusTextProps) {
  if (status === 'pass') {
    return (
      <span
        className={`inline-flex items-center gap-1.5 text-xs font-semibold text-[#15803D] whitespace-nowrap shrink-0 ${className}`}
      >
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        Pass
      </span>
    );
  }
  if (status === 'warning') {
    return (
      <span
        className={`inline-flex items-center gap-1.5 text-xs font-semibold text-[#B45309] whitespace-nowrap shrink-0 ${className}`}
      >
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        Warning
      </span>
    );
  }
  if (status === 'fail') {
    return (
      <span
        className={`inline-flex items-center gap-1.5 text-xs font-semibold text-[#B91C1C] whitespace-nowrap shrink-0 ${className}`}
      >
        <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        Fail
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs font-medium text-[#475569] whitespace-nowrap shrink-0 ${className}`}
    >
      <MinusCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      Not measured
    </span>
  );
}

export function scoreColor(score: number | null): string {
  if (score === null) return '#64748B';
  if (score >= 80) return '#15803D';
  if (score >= 60) return '#B45309';
  return '#B91C1C';
}
