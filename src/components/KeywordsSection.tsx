import { useMemo, useState } from 'react';
import { ArrowUpDown, Download, Search } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AuditReport, KeywordSuggestion } from '../types/audit.ts';
import { downloadKeywordsCsv } from '../utils/exports.ts';

interface KeywordsSectionProps {
  report: AuditReport;
}

type IntentFilter = 'All' | KeywordSuggestion['intent'];
type SortField = 'keyword' | 'priority' | 'difficultyEstimate';

const INTENT_OPTIONS: IntentFilter[] = [
  'All',
  'Informational',
  'Commercial',
  'Transactional',
  'Navigational',
];

const RANK_MAP: Record<string, number> = { High: 3, Medium: 2, Low: 1 };

export function KeywordsSection({ report }: KeywordsSectionProps) {
  const [intentFilter, setIntentFilter] = useState<IntentFilter>('All');
  const [query, setQuery] = useState('');
  const [sortField, setSortField] = useState<SortField>('priority');
  const [sortAsc, setSortAsc] = useState(false);

  const keywords = useMemo(
    () => report.aiReport?.keywordSuggestions ?? [],
    [report.aiReport]
  );

  const intentChartData = useMemo(() => {
    const counts: Record<KeywordSuggestion['intent'], number> = {
      Informational: 0,
      Commercial: 0,
      Transactional: 0,
      Navigational: 0,
    };
    for (const kw of keywords) counts[kw.intent] += 1;
    return [
      { intent: 'Informational', count: counts.Informational },
      { intent: 'Commercial', count: counts.Commercial },
      { intent: 'Transactional', count: counts.Transactional },
      { intent: 'Navigational', count: counts.Navigational },
    ];
  }, [keywords]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...keywords]
      .filter((kw) => (intentFilter === 'All' ? true : kw.intent === intentFilter))
      .filter((kw) =>
        q
          ? kw.keyword.toLowerCase().includes(q) ||
            kw.recommendedPlacement.toLowerCase().includes(q)
          : true
      )
      .sort((a, b) => {
        let diff = 0;
        if (sortField === 'keyword') {
          diff = a.keyword.localeCompare(b.keyword);
        } else if (sortField === 'priority') {
          diff = RANK_MAP[a.priority] - RANK_MAP[b.priority];
        } else {
          diff = RANK_MAP[a.difficultyEstimate] - RANK_MAP[b.difficultyEstimate];
        }
        return sortAsc ? diff : -diff;
      });
  }, [keywords, intentFilter, query, sortField, sortAsc]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortAsc(!sortAsc);
    } else {
      setSortField(field);
      setSortAsc(field === 'keyword');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#0F172A]">Keyword Suggestions & Search Intent</h2>
          <p className="text-sm text-[#475569] mt-1">
            All keyword difficulty and volume bands below are explicitly labeled as{' '}
            <span className="font-semibold text-[#0F172A]">AI estimate</span> — not live search-engine volume API data.
          </p>
        </div>

        <button
          type="button"
          onClick={() => downloadKeywordsCsv(report)}
          disabled={keywords.length === 0}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#0F172A] bg-white border border-[#CBD5E1] rounded-lg hover:bg-[#F8F9FB] disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          Download CSV
        </button>
      </div>

      {keywords.length === 0 ? (
        <div className="bg-white border border-[#E4E7EC] rounded-xl p-8 text-center">
          <p className="text-sm font-medium text-[#0F172A]">No AI keyword suggestions available.</p>
          <p className="mt-1 text-xs text-[#64748B]">
            {report.aiError || 'Re-run the audit after configuring your Gemini API key.'}
          </p>
        </div>
      ) : (
        <>
          {/* Intent Distribution Chart */}
          <div className="bg-white border border-[#E4E7EC] rounded-xl p-6">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-base font-semibold text-[#0F172A]">Search Intent Breakdown</h3>
              <span className="text-xs text-[#64748B] tabular-nums">
                {keywords.length} keywords · AI estimate
              </span>
            </div>
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={intentChartData} margin={{ top: 8, right: 20, bottom: 0, left: -12 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="intent" tick={{ fill: '#334155', fontSize: 12 }} axisLine={{ stroke: '#E2E8F0' }} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fill: '#64748B', fontSize: 12 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    formatter={(val) => [`${val} keywords`, 'Count']}
                    contentStyle={{ borderRadius: 8, border: '1px solid #E4E7EC', fontSize: 12 }}
                  />
                  <Bar dataKey="count" fill="#1D4ED8" radius={[4, 4, 0, 0]} barSize={44} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Filters */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#EEF2F6] rounded-lg">
              {INTENT_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setIntentFilter(opt)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    intentFilter === opt
                      ? 'bg-white text-[#0F172A] shadow-sm'
                      : 'text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  {opt}
                </button>
              ))}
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
                placeholder="Search keywords..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#E4E7EC] rounded-lg text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>
          </div>

          {/* Table */}
          <div className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-[#F8F9FB] border-b border-[#E4E7EC] text-xs font-semibold text-[#475569]">
                    <th className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => handleSort('keyword')}
                        className="inline-flex items-center gap-1 hover:text-[#0F172A]"
                      >
                        Keyword
                        <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </th>
                    <th className="py-3 px-4">Search Intent</th>
                    <th className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => handleSort('priority')}
                        className="inline-flex items-center gap-1 hover:text-[#0F172A]"
                      >
                        Priority
                        <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </th>
                    <th className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => handleSort('difficultyEstimate')}
                        className="inline-flex items-center gap-1 hover:text-[#0F172A]"
                      >
                        Difficulty
                        <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </th>
                    <th className="py-3 px-4">Est. Volume Band</th>
                    <th className="py-3 px-4">Suggested Placement</th>
                    <th className="py-3 px-4 text-right">Data Source</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E7EC] text-xs">
                  {filtered.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-[#64748B]">
                        No keywords match the current filter.
                      </td>
                    </tr>
                  ) : (
                    filtered.map((kw, idx) => (
                      <tr key={`${kw.keyword}-${idx}`} className="hover:bg-[#F8F9FB]/70">
                        <td className="py-3.5 px-4 font-medium text-[#0F172A]">{kw.keyword}</td>
                        <td className="py-3.5 px-4 text-[#334155]">{kw.intent}</td>
                        <td className="py-3.5 px-4 text-[#0F172A] font-medium">{kw.priority}</td>
                        <td className="py-3.5 px-4 text-[#475569]">{kw.difficultyEstimate}</td>
                        <td className="py-3.5 px-4 font-mono text-[#334155] tabular-nums">
                          {kw.volumeBandEstimate}
                        </td>
                        <td className="py-3.5 px-4 text-[#475569]">{kw.recommendedPlacement}</td>
                        <td className="py-3.5 px-4 text-right text-[#64748B] whitespace-nowrap">
                          AI estimate
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
