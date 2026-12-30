import type { AuditReport } from '../types/audit.ts';

interface ContentSectionProps {
  report: AuditReport;
}

export function ContentSection({ report }: ContentSectionProps) {
  const s = report.snapshot;
  const ai = report.aiReport;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-[#0F172A]">Content Recommendations & 10 Blog Ideas</h2>
        <p className="text-sm text-[#475569] mt-1">
          Page copy diagnostics paired with Gemini-generated editorial improvements tailored specifically to {s.hostname}.
        </p>
      </div>

      {/* Measured Content Snapshot */}
      <div className="bg-white border border-[#E4E7EC] rounded-xl p-6 grid grid-cols-2 lg:grid-cols-4 gap-6">
        <div>
          <p className="text-xs text-[#64748B]">Visible Word Count</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#0F172A] tabular-nums">
            {s.content.wordCount.toLocaleString()}
          </p>
          <p className="mt-0.5 text-xs text-[#64748B]">
            ~{s.content.readingTimeMinutes} min read
          </p>
        </div>
        <div>
          <p className="text-xs text-[#64748B]">Text-to-HTML Ratio</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#0F172A] tabular-nums">
            {s.content.textToHtmlRatio.toFixed(1)}%
          </p>
          <p className="mt-0.5 text-xs text-[#64748B]">Target ≥ 15%</p>
        </div>
        <div>
          <p className="text-xs text-[#64748B]">Paragraphs Detected</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#0F172A] tabular-nums">
            {s.content.paragraphCount}
          </p>
          <p className="mt-0.5 text-xs text-[#64748B]">Semantic &lt;p&gt; blocks</p>
        </div>
        <div>
          <p className="text-xs text-[#64748B]">Heading Outline</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#0F172A] tabular-nums">
            {s.headings.h1.length} / {s.headings.h2.length} / {s.headings.h3Count}
          </p>
          <p className="mt-0.5 text-xs text-[#64748B]">H1 / H2 / H3 counts</p>
        </div>
      </div>

      {!ai ? (
        <div className="bg-white border border-[#E4E7EC] rounded-xl p-8 text-center">
          <p className="text-sm font-medium text-[#0F172A]">AI content recommendations are unavailable.</p>
          <p className="mt-1 text-xs text-[#64748B]">
            {report.aiError || 'Re-run the audit after checking your Gemini API key configuration.'}
          </p>
        </div>
      ) : (
        <>
          {/* Content Recommendations */}
          <div className="bg-white border border-[#E4E7EC] rounded-xl p-6">
            <div className="pb-4 border-b border-[#E4E7EC]">
              <h3 className="text-base font-semibold text-[#0F172A]">On-Page Content Recommendations</h3>
              <p className="text-xs text-[#64748B] mt-0.5">AI-generated guidance based on extracted headings and body copy</p>
            </div>
            <div className="divide-y divide-[#E4E7EC]">
              {ai.contentRecommendations.map((rec, idx) => (
                <div key={idx} className="py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="space-y-1 max-w-3xl">
                    <p className="text-sm font-semibold text-[#0F172A]">{rec.title}</p>
                    <p className="text-xs text-[#475569] leading-relaxed">{rec.rationale}</p>
                    <p className="text-xs text-[#0F172A] leading-relaxed pt-1">
                      <span className="font-semibold text-[#1D4ED8]">Recommended action:</span> {rec.action}
                    </p>
                  </div>
                  <span className="text-xs font-medium text-[#475569] whitespace-nowrap shrink-0">
                    {rec.priority} priority
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* 10 Blog Post Ideas */}
          <div className="bg-white border border-[#E4E7EC] rounded-xl p-6">
            <div className="pb-4 border-b border-[#E4E7EC] flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-[#0F172A]">10 Blog Post Ideas</h3>
                <p className="text-xs text-[#64748B] mt-0.5">
                  AI-generated editorial calendar topics aligned with user search intent
                </p>
              </div>
              <span className="text-xs text-[#64748B] font-mono tabular-nums">
                {ai.blogIdeas.length} ideas
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 divide-y divide-[#E4E7EC]">
              {ai.blogIdeas.map((idea) => (
                <article key={idea.number} className="py-5 flex flex-col gap-1.5">
                  <div className="flex items-baseline justify-between gap-2 text-xs text-[#64748B]">
                    <span className="font-mono tabular-nums">
                      Idea {String(idea.number).padStart(2, '0')}
                    </span>
                    <span className="whitespace-nowrap">
                      {idea.searchIntent} · {idea.format}
                    </span>
                  </div>
                  <h4 className="text-sm font-semibold text-[#0F172A] leading-snug">
                    {idea.title}
                  </h4>
                  <p className="text-xs text-[#475569] leading-relaxed">{idea.angle}</p>
                  <p className="text-xs text-[#334155] pt-0.5">
                    Target keyword:{' '}
                    <span className="font-mono text-[#0F172A]">{idea.targetKeyword}</span>
                  </p>
                </article>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
