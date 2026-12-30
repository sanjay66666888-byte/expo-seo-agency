import type { AuditReport } from '../types/audit.ts';

interface AiSearchSectionProps {
  report: AuditReport;
}

export function AiSearchSection({ report }: AiSearchSectionProps) {
  const tips = report.aiReport?.aiSearchTips ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-[#0F172A]">AI Search Optimization</h2>
        <p className="text-sm text-[#475569] mt-1">
          Practical visibility guidance tailored to earn citations across Google AI Overviews, ChatGPT, Gemini, and Perplexity.
        </p>
      </div>

      {tips.length === 0 ? (
        <div className="bg-white border border-[#E4E7EC] rounded-xl p-8 text-center">
          <p className="text-sm font-medium text-[#0F172A]">AI search optimization tips are unavailable.</p>
          <p className="mt-1 text-xs text-[#64748B]">
            {report.aiError || 'Re-run the audit after verifying your Gemini API key configuration.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {tips.map((tip) => (
            <section
              key={tip.platform}
              className="bg-white border border-[#E4E7EC] rounded-xl p-6 flex flex-col justify-between gap-4"
            >
              <div className="space-y-4">
                <div className="flex items-baseline justify-between gap-2 pb-3 border-b border-[#E4E7EC]">
                  <h3 className="text-base font-semibold text-[#0F172A]">{tip.platform}</h3>
                  <span className="text-xs font-medium text-[#475569] whitespace-nowrap shrink-0">
                    {tip.priority} priority
                  </span>
                </div>

                <p className="text-sm text-[#334155] leading-relaxed">{tip.readinessNote}</p>

                <ul className="space-y-2.5 text-xs text-[#0F172A]">
                  {tip.recommendations.map((rec, idx) => (
                    <li key={idx} className="flex items-start gap-2.5 leading-relaxed">
                      <span className="font-mono text-[#1D4ED8] font-semibold shrink-0 tabular-nums">
                        {idx + 1}.
                      </span>
                      <span>{rec}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {tip.citationExample && (
                <div className="pt-4 border-t border-[#E4E7EC]">
                  <p className="text-xs font-semibold text-[#64748B]">Target snippet / prompt angle</p>
                  <p className="mt-1 text-xs text-[#334155] leading-relaxed italic">
                    “{tip.citationExample}”
                  </p>
                </div>
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
