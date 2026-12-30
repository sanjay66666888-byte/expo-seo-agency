import { ArrowRight } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ActiveSection, AuditReport } from '../types/audit.ts';
import { scoreColor } from './StatusText.tsx';

interface OverviewSectionProps {
  report: AuditReport;
  onNavigate: (section: ActiveSection) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function OverviewSection({ report, onNavigate }: OverviewSectionProps) {
  const overallColor = scoreColor(report.overallScore);
  const gaugeData = [
    { name: 'Score', value: report.overallScore },
    { name: 'Remaining', value: Math.max(0, 100 - report.overallScore) },
  ];

  const categoryChartData = report.categoryScores.map((cat) => ({
    name: cat.shortLabel,
    fullName: cat.label,
    score: cat.score ?? 0,
    weight: cat.weightPercent,
  }));

  const statusChartData = [
    { name: 'Pass', value: report.totals.pass, color: '#15803D' },
    { name: 'Warning', value: report.totals.warning, color: '#D97706' },
    { name: 'Fail', value: report.totals.fail, color: '#DC2626' },
    { name: 'Not measured', value: report.totals.notMeasured, color: '#94A3B8' },
  ].filter((d) => d.value > 0);

  const topActions = report.aiReport?.priorityActionPlan.slice(0, 3) ?? [];

  return (
    <div className="space-y-6">
      {/* Top Row: Overall Score + Executive Summary */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <div className="xl:col-span-4 bg-white border border-[#E4E7EC] rounded-xl p-6 flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium text-[#64748B]">Overall Audit Score</p>
            <h2 className="mt-1 text-lg font-semibold text-[#0F172A] truncate" title={report.snapshot.hostname}>
              {report.snapshot.hostname}
            </h2>
          </div>

          <div className="relative h-48 my-2 flex items-center justify-center">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={gaugeData}
                  dataKey="value"
                  cx="50%"
                  cy="50%"
                  startAngle={90}
                  endAngle={-270}
                  innerRadius={62}
                  outerRadius={80}
                  stroke="none"
                  cornerRadius={4}
                  isAnimationActive={false}
                >
                  <Cell fill={overallColor} />
                  <Cell fill="#EEF2F6" />
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="font-mono text-4xl font-semibold text-[#0F172A] tabular-nums leading-none">
                {report.overallScore}
              </span>
              <span className="mt-1.5 text-xs text-[#64748B] tabular-nums">
                out of 100 · Grade {report.overallGrade}
              </span>
            </div>
          </div>

          <div className="pt-4 border-t border-[#E4E7EC] flex items-center justify-between text-xs text-[#475569] tabular-nums">
            <span>{report.totals.pass} pass</span>
            <span aria-hidden="true">·</span>
            <span>{report.totals.warning} warn</span>
            <span aria-hidden="true">·</span>
            <span>{report.totals.fail} fail</span>
            <span aria-hidden="true">·</span>
            <span>{report.totals.notMeasured} N/M</span>
          </div>
        </div>

        <div className="xl:col-span-8 bg-white border border-[#E4E7EC] rounded-xl p-6 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg font-semibold text-[#0F172A]">Audit Snapshot & Summary</h2>
              <span className="text-xs text-[#64748B] font-mono tabular-nums">
                HTTP {report.snapshot.httpStatus} · {report.snapshot.isHttps ? 'HTTPS' : 'HTTP'} · {new Date(report.snapshot.fetchedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>

            <p className="text-sm leading-relaxed text-[#334155]">
              {report.aiReport?.executiveSummary ??
                'Measured technical checks completed successfully. AI executive summary is currently unavailable for this report.'}
            </p>

            <p className="text-xs leading-relaxed text-[#64748B]">
              {report.scoreExplanation}
            </p>
          </div>

          {/* Flat metrics hairline strip */}
          <div className="mt-6 pt-5 border-t border-[#E4E7EC] grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            <div>
              <p className="text-xs text-[#64748B]">HTML Response</p>
              <p className="mt-1 font-mono text-sm font-semibold text-[#0F172A] tabular-nums">
                {report.snapshot.responseTimeMs} ms
              </p>
            </div>
            <div>
              <p className="text-xs text-[#64748B]">HTML Size</p>
              <p className="mt-1 font-mono text-sm font-semibold text-[#0F172A] tabular-nums">
                {formatBytes(report.snapshot.htmlSizeBytes)}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#64748B]">Word Count</p>
              <p className="mt-1 font-mono text-sm font-semibold text-[#0F172A] tabular-nums">
                {report.snapshot.content.wordCount.toLocaleString()}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#64748B]">Images</p>
              <p className="mt-1 font-mono text-sm font-semibold text-[#0F172A] tabular-nums">
                {report.snapshot.images.total} ({report.snapshot.images.missingAlt} no alt)
              </p>
            </div>
            <div>
              <p className="text-xs text-[#64748B]">Links Sampled</p>
              <p className="mt-1 font-mono text-sm font-semibold text-[#0F172A] tabular-nums">
                {report.snapshot.links.sampledChecks.length} of {report.snapshot.links.total}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#64748B]">Core Web Vitals</p>
              <p className="mt-1 text-sm font-medium text-[#475569]">Not measured</p>
            </div>
          </div>
        </div>
      </div>

      {/* Category Score Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {report.categoryScores.map((cat) => {
          const cColor = scoreColor(cat.score);
          const pct = cat.score ?? 0;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => onNavigate(cat.id === 'technical' || cat.id === 'structured_performance' ? 'technical' : 'seo-audit')}
              className="text-left bg-white border border-[#E4E7EC] hover:border-[#CBD5E1] rounded-xl p-5 transition-colors flex flex-col justify-between"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-[#0F172A]">{cat.label}</p>
                  <p className="mt-0.5 text-xs text-[#64748B] tabular-nums">Weight {cat.weightPercent}%</p>
                </div>
                <span
                  className="font-mono text-2xl font-semibold tabular-nums leading-none"
                  style={{ color: cColor }}
                >
                  {cat.score !== null ? cat.score : '—'}
                </span>
              </div>

              <div className="my-4 h-1.5 w-full bg-[#EEF2F6] rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full"
                  style={{ width: `${pct}%`, backgroundColor: cColor }}
                />
              </div>

              <p className="text-xs text-[#475569] tabular-nums">
                {cat.passCount} pass · {cat.warningCount} warning · {cat.failCount} fail
                {cat.notMeasuredCount > 0 ? ` · ${cat.notMeasuredCount} N/M` : ''}
              </p>
            </button>
          );
        })}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-[#E4E7EC] rounded-xl p-6">
          <div className="mb-4">
            <h3 className="text-base font-semibold text-[#0F172A]">Category Scores (Measured)</h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              Calculated strictly from verifiable HTML, HTTP, robots.txt, sitemap, and sampled link checks
            </p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={categoryChartData}
                layout="vertical"
                margin={{ top: 8, right: 24, bottom: 8, left: 16 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                <XAxis
                  type="number"
                  domain={[0, 100]}
                  tick={{ fill: '#64748B', fontSize: 12 }}
                  axisLine={{ stroke: '#E2E8F0' }}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={104}
                  tick={{ fill: '#334155', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(value) => [`${value} / 100`, 'Score']}
                  contentStyle={{
                    borderRadius: 8,
                    border: '1px solid #E4E7EC',
                    boxShadow: '0 4px 12px rgba(15,23,42,0.06)',
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="score" radius={[0, 4, 4, 0]} barSize={26} isAnimationActive={false}>
                  {categoryChartData.map((entry) => (
                    <Cell key={entry.name} fill={scoreColor(entry.score)} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-[#E4E7EC] rounded-xl p-6 flex flex-col">
          <div className="mb-4">
            <h3 className="text-base font-semibold text-[#0F172A]">Check Outcome Distribution</h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              {report.totals.totalChecks} total checks ({report.totals.measuredChecks} measured, {report.totals.notMeasured} not measured)
            </p>
          </div>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={statusChartData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={48}
                  outerRadius={78}
                  paddingAngle={2}
                  isAnimationActive={false}
                >
                  {statusChartData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    borderRadius: 8,
                    border: '1px solid #E4E7EC',
                    fontSize: 12,
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 pt-3 border-t border-[#E4E7EC] grid grid-cols-2 gap-x-4 gap-y-2 text-xs text-[#334155]">
            {statusChartData.map((item) => (
              <div key={item.name} className="flex items-center justify-between tabular-nums">
                <span className="inline-flex items-center gap-2">
                  <span
                    className="w-2.5 h-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: item.color }}
                    aria-hidden="true"
                  />
                  {item.name}
                </span>
                <span className="font-mono font-semibold text-[#0F172A]">{item.value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Top Priority Preview */}
      {topActions.length > 0 && (
        <div className="bg-white border border-[#E4E7EC] rounded-xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E4E7EC]">
            <div>
              <h3 className="text-base font-semibold text-[#0F172A]">Top Priority Next Steps</h3>
              <p className="text-xs text-[#64748B] mt-0.5">First 3 items from the 10-step priority action plan</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('action-plan')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] hover:text-[#1E40AF] whitespace-nowrap shrink-0"
            >
              View full action plan
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
          <div className="divide-y divide-[#E4E7EC]">
            {topActions.map((item) => (
              <div key={item.rank} className="py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#0F172A]">
                    <span className="font-mono text-[#64748B] mr-2 tabular-nums">
                      {String(item.rank).padStart(2, '0')}.
                    </span>
                    {item.title}
                  </p>
                  <p className="mt-1 text-xs text-[#475569] leading-relaxed">{item.steps}</p>
                </div>
                <div className="text-xs text-[#64748B] whitespace-nowrap shrink-0 tabular-nums">
                  {item.impact} impact · {item.effort} effort
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
