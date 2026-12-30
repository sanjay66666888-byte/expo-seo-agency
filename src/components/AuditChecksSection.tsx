import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { AuditReport, AuditStatus } from '../types/audit.ts';
import { StatusText } from './StatusText.tsx';

interface AuditChecksSectionProps {
  report: AuditReport;
}

const FILTER_OPTIONS: Array<{ value: AuditStatus | 'all'; label: string }> = [
  { value: 'all', label: 'All checks' },
  { value: 'fail', label: 'Fail' },
  { value: 'warning', label: 'Warning' },
  { value: 'pass', label: 'Pass' },
  { value: 'not_measured', label: 'Not measured' },
];

export function AuditChecksSection({ report }: AuditChecksSectionProps) {
  const [statusFilter, setStatusFilter] = useState<AuditStatus | 'all'>('all');
  const [query, setQuery] = useState('');

  const filteredChecks = useMemo(() => {
    const q = query.trim().toLowerCase();
    const order: Record<AuditStatus, number> = {
      fail: 0,
      warning: 1,
      pass: 2,
      not_measured: 3,
    };
    return report.checks
      .filter((c) => (statusFilter === 'all' ? true : c.status === statusFilter))
      .filter((c) => {
        if (!q) return true;
        return (
          c.title.toLowerCase().includes(q) ||
          c.checklistArea.toLowerCase().includes(q) ||
          c.explanation.toLowerCase().includes(q) ||
          c.howToFix.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => order[a.status] - order[b.status]);
  }, [report.checks, statusFilter, query]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#0F172A]">SEO Audit Findings</h2>
          <p className="text-sm text-[#475569] mt-1">
            Every check is evaluated in code from the live HTML, HTTP headers, robots.txt, sitemap, and sampled links — with actionable fixes.
          </p>
        </div>
        <div className="text-xs text-[#64748B] tabular-nums whitespace-nowrap shrink-0">
          {report.totals.pass} Pass · {report.totals.warning} Warning · {report.totals.fail} Fail · {report.totals.notMeasured} Not measured
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#EEF2F6] rounded-lg">
          {FILTER_OPTIONS.map((opt) => {
            const isActive = statusFilter === opt.value;
            const count =
              opt.value === 'all'
                ? report.checks.length
                : report.checks.filter((c) => c.status === opt.value).length;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => setStatusFilter(opt.value)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                  isActive
                    ? 'bg-white text-[#0F172A] shadow-sm'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {opt.label} ({count})
              </button>
            );
          })}
        </div>

        <div className="relative w-full lg:w-72">
          <Search
            className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter checks or fixes..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#E4E7EC] rounded-lg text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#1D4ED8] focus:outline-none"
          />
        </div>
      </div>

      {/* Checks Table */}
      <div className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
        {filteredChecks.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-[#0F172A]">No checks match your current filters.</p>
            <button
              type="button"
              onClick={() => {
                setStatusFilter('all');
                setQuery('');
              }}
              className="mt-3 text-xs font-semibold text-[#1D4ED8] hover:text-[#1E40AF]"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F8F9FB] border-b border-[#E4E7EC] text-xs font-semibold text-[#475569]">
                  <th className="py-3 px-4 w-28">Status</th>
                  <th className="py-3 px-4 w-56">Check</th>
                  <th className="py-3 px-4 w-48">Measured Value</th>
                  <th className="py-3 px-4">Observation & How to Fix</th>
                  <th className="py-3 px-4 w-24 text-right">Impact</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E7EC] text-sm">
                {filteredChecks.map((check) => (
                  <tr key={check.id} className="hover:bg-[#F8F9FB]/70 align-top">
                    <td className="py-4 px-4">
                      <StatusText status={check.status} />
                    </td>
                    <td className="py-4 px-4">
                      <p className="font-semibold text-[#0F172A]">{check.title}</p>
                      <p className="mt-0.5 text-xs text-[#64748B]">
                        {check.checklistArea} · {check.dataSource}
                      </p>
                    </td>
                    <td className="py-4 px-4">
                      <p className="font-mono text-xs text-[#0F172A] tabular-nums">
                        {check.measuredValue}
                      </p>
                      <p className="mt-0.5 text-xs text-[#64748B]">Target: {check.target}</p>
                    </td>
                    <td className="py-4 px-4 max-w-xl">
                      <p className="text-xs text-[#334155] leading-relaxed">{check.explanation}</p>
                      <p className="mt-2 text-xs text-[#0F172A] leading-relaxed">
                        <span className="font-semibold text-[#1D4ED8]">How to fix:</span>{' '}
                        {check.howToFix}
                      </p>
                    </td>
                    <td className="py-4 px-4 text-right text-xs font-medium text-[#475569] tabular-nums">
                      {check.impact}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
