import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import type { AuditReport } from '../types/audit.ts';

interface ActionPlanSectionProps {
  report: AuditReport;
}

export function ActionPlanSection({ report }: ActionPlanSectionProps) {
  const storageKey = `sitescore-completed-${report.snapshot.hostname}`;
  const actions = report.aiReport?.priorityActionPlan ?? [];

  const [completedRanks, setCompletedRanks] = useState<number[]>(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      return saved ? (JSON.parse(saved) as number[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      setCompletedRanks(saved ? (JSON.parse(saved) as number[]) : []);
    } catch {
      setCompletedRanks([]);
    }
  }, [storageKey]);

  const toggleRank = (rank: number) => {
    setCompletedRanks((prev) => {
      const next = prev.includes(rank) ? prev.filter((r) => r !== rank) : [...prev, rank];
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  };

  const completedCount = actions.filter((a) => completedRanks.includes(a.rank)).length;
  const pct = actions.length > 0 ? Math.round((completedCount / actions.length) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#0F172A]">Top 10 Priority Action Plan</h2>
          <p className="text-sm text-[#475569] mt-1">
            Sequenced roadmap combining verified technical fixes with content and AI search growth actions. Check items off as your team ships them.
          </p>
        </div>

        {actions.length > 0 && (
          <div className="w-full sm:w-52 shrink-0">
            <div className="flex items-center justify-between text-xs text-[#475569] mb-1.5 tabular-nums">
              <span>Progress</span>
              <span className="font-mono font-semibold text-[#0F172A]">
                {completedCount}/{actions.length} ({pct}%)
              </span>
            </div>
            <div className="h-1.5 bg-[#E2E8F0] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#1D4ED8] rounded-full transition-all"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {actions.length === 0 ? (
        <div className="bg-white border border-[#E4E7EC] rounded-xl p-8 text-center">
          <p className="text-sm font-medium text-[#0F172A]">Priority action plan is unavailable.</p>
          <p className="mt-1 text-xs text-[#64748B]">
            {report.aiError || 'Re-run the audit after checking your Gemini API key configuration.'}
          </p>
        </div>
      ) : (
        <div className="bg-white border border-[#E4E7EC] rounded-xl divide-y divide-[#E4E7EC]">
          {actions.map((item) => {
            const done = completedRanks.includes(item.rank);
            return (
              <div
                key={item.rank}
                className={`p-5 flex items-start gap-4 transition-colors ${
                  done ? 'bg-[#F8F9FB]' : 'hover:bg-[#F8F9FB]/60'
                }`}
              >
                <button
                  type="button"
                  onClick={() => toggleRank(item.rank)}
                  aria-label={done ? `Mark action ${item.rank} incomplete` : `Mark action ${item.rank} complete`}
                  className={`mt-0.5 w-5 h-5 rounded flex items-center justify-center border shrink-0 transition-colors ${
                    done
                      ? 'bg-[#1D4ED8] border-[#1D4ED8] text-white'
                      : 'bg-white border-[#CBD5E1] hover:border-[#1D4ED8]'
                  }`}
                >
                  {done && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
                </button>

                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3
                      className={`text-sm font-semibold ${
                        done ? 'line-through text-[#64748B]' : 'text-[#0F172A]'
                      }`}
                    >
                      <span className="font-mono text-[#64748B] mr-2 tabular-nums">
                        {String(item.rank).padStart(2, '0')}.
                      </span>
                      {item.title}
                    </h3>
                    <span className="text-xs text-[#64748B] whitespace-nowrap tabular-nums">
                      {item.category} · {item.impact} impact · {item.effort} effort · {item.owner}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-[#334155] leading-relaxed">{item.steps}</p>
                  <p className="mt-1.5 text-xs text-[#64748B] leading-relaxed">
                    <span className="font-medium text-[#475569]">Expected outcome:</span>{' '}
                    {item.expectedOutcome}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
