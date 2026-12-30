import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Bot,
  CheckSquare,
  Download,
  FileSpreadsheet,
  FileText,
  Globe,
  LayoutDashboard,
  ListChecks,
  Loader2,
  Menu,
  ShieldCheck,
  Tags,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import type { ActiveSection, AuditReport } from './types/audit.ts';
import { downloadFullPdfReport, downloadKeywordsCsv } from './utils/exports.ts';
import { OverviewSection } from './components/OverviewSection.tsx';
import { AuditChecksSection } from './components/AuditChecksSection.tsx';
import { TechnicalChecklistSection } from './components/TechnicalChecklistSection.tsx';
import { ContentSection } from './components/ContentSection.tsx';
import { KeywordsSection } from './components/KeywordsSection.tsx';
import { AiSearchSection } from './components/AiSearchSection.tsx';
import { ActionPlanSection } from './components/ActionPlanSection.tsx';

const HISTORY_STORAGE_KEY = 'sitescore-audit-history-v1';
const MAX_HISTORY = 6;

const NAV_ITEMS: Array<{
  id: ActiveSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'seo-audit', label: 'SEO Audit', icon: ListChecks },
  { id: 'technical', label: 'Technical Checklist', icon: Wrench },
  { id: 'content', label: 'Content & Blog Ideas', icon: FileText },
  { id: 'keywords', label: 'Keywords', icon: Tags },
  { id: 'ai-search', label: 'AI Search Tips', icon: Bot },
  { id: 'action-plan', label: 'Action Plan', icon: CheckSquare },
];

const AUDIT_PROGRESS_STEPS = [
  'Validating URL and blocking private or local addresses',
  'Fetching HTML document, response timing, and security headers',
  'Checking robots.txt, sitemap.xml, schema markup, and sampled links',
  'Calculating deterministic scores out of 100 from measured checks',
  'Generating content, keyword, AI search, and action plan insights',
];

function loadHistory(): AuditReport[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, MAX_HISTORY) : [];
  } catch {
    return [];
  }
}

function saveHistory(items: AuditReport[]): void {
  try {
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(items.slice(0, MAX_HISTORY)));
  } catch {
    // Ignore storage quota limitations
  }
}

function normalizeDisplayUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export default function App() {
  const [urlInput, setUrlInput] = useState('');
  const [activeSection, setActiveSection] = useState<ActiveSection>('overview');
  const [history, setHistory] = useState<AuditReport[]>(() => loadHistory());
  const [report, setReport] = useState<AuditReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingStepIdx, setLoadingStepIdx] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    if (!loading) {
      setLoadingStepIdx(0);
      return;
    }
    const timer = window.setInterval(() => {
      setLoadingStepIdx((prev) =>
        prev < AUDIT_PROGRESS_STEPS.length - 1 ? prev + 1 : prev
      );
    }, 1800);
    return () => window.clearInterval(timer);
  }, [loading]);

  const runAudit = async (rawOverride?: string) => {
    const targetUrl = (rawOverride ?? urlInput).trim();
    if (!targetUrl) {
      setError('Please enter a website URL (for example, https://example.com) before running an audit.');
      return;
    }

    if (rawOverride !== undefined) {
      setUrlInput(rawOverride);
    }

    setError(null);
    setLoading(true);
    setLoadingStepIdx(0);
    setMobileNavOpen(false);

    try {
      const response = await fetch('/api/audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: targetUrl }),
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        const msg =
          typeof payload?.error === 'string' && payload.error.trim()
            ? payload.error
            : `Audit failed with status HTTP ${response.status}. Please check the URL and try again.`;
        setError(msg);
        return;
      }

      const nextReport = payload as AuditReport;
      setReport(nextReport);
      setActiveSection('overview');
      setUrlInput(nextReport.snapshot.finalUrl);

      setHistory((prev) => {
        const deduped = prev.filter(
          (item) => item.snapshot.hostname !== nextReport.snapshot.hostname
        );
        const updated = [nextReport, ...deduped].slice(0, MAX_HISTORY);
        saveHistory(updated);
        return updated;
      });
    } catch {
      setError(
        'Could not reach the SiteScore audit server. Please confirm the server is running and try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runAudit();
  };

  const handleSelectHistory = (item: AuditReport) => {
    setReport(item);
    setUrlInput(item.snapshot.finalUrl);
    setError(null);
    setActiveSection('overview');
    setMobileNavOpen(false);
  };

  const handleClearHistory = () => {
    setHistory([]);
    try {
      localStorage.removeItem(HISTORY_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  };

  const currentNavLabel =
    NAV_ITEMS.find((i) => i.id === activeSection)?.label ?? 'Overview';

  const hasKeywords = (report?.aiReport?.keywordSuggestions?.length ?? 0) > 0;

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F9FB] text-[#0F172A]">
      {/* Top Navbar (Clean 3-Zone Contract) */}
      <header className="sticky top-0 z-30 h-16 bg-white border-b border-[#E4E7EC] px-4 lg:px-6 flex items-center justify-between gap-6">
        <div className="flex items-center gap-3 min-w-0 shrink-0">
          <button
            type="button"
            onClick={() => setMobileNavOpen(!mobileNavOpen)}
            aria-label="Toggle navigation menu"
            className="lg:hidden p-2 -ml-2 text-[#475569] hover:text-[#0F172A] rounded-lg"
          >
            {mobileNavOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
          <button
            type="button"
            onClick={() => {
              setReport(null);
              setError(null);
            }}
            className="font-display text-lg font-bold tracking-tight text-[#0F172A] whitespace-nowrap shrink-0"
          >
            SiteScore
          </button>
        </div>

        {/* Center Contextual Breadcrumb */}
        <div className="hidden md:flex items-center gap-2 text-xs text-[#64748B] min-w-0 truncate">
          <span>Digital Marketing Audit</span>
          <span aria-hidden="true">/</span>
          {report ? (
            <>
              <span className="font-mono text-[#334155] truncate max-w-[260px]">
                {report.snapshot.hostname}
              </span>
              <span aria-hidden="true">/</span>
              <span className="text-[#0F172A] font-medium whitespace-nowrap">
                {currentNavLabel}
              </span>
            </>
          ) : (
            <span className="text-[#0F172A] font-medium whitespace-nowrap">
              New Audit
            </span>
          )}
        </div>

        {/* Right Primary Export Actions */}
        <div className="flex items-center gap-2 shrink-0">
          {report && (
            <>
              <button
                type="button"
                onClick={() => downloadKeywordsCsv(report)}
                disabled={!hasKeywords}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0F172A] bg-white border border-[#CBD5E1] rounded-lg hover:bg-[#F8F9FB] disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                Keywords CSV
              </button>
              <button
                type="button"
                onClick={() => downloadFullPdfReport(report)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Download PDF
              </button>
            </>
          )}
        </div>
      </header>

      <div className="flex-1 flex min-h-0 relative">
        {/* Mobile Backdrop */}
        {mobileNavOpen && (
          <div
            className="fixed inset-0 z-20 bg-slate-900/30 lg:hidden"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
        )}

        {/* Left Sidebar */}
        <aside
          className={`fixed lg:sticky top-16 z-20 h-[calc(100vh-4rem)] w-60 bg-white border-r border-[#E4E7EC] flex flex-col justify-between overflow-y-auto shrink-0 transition-transform duration-200 ${
            mobileNavOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
          }`}
        >
          <div className="p-4 space-y-6">
            <div>
              <p className="px-3 mb-2 text-xs font-semibold text-[#64748B]">
                Audit Sections
              </p>
              <nav className="space-y-1" aria-label="Audit navigation">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeSection === item.id;
                  const disabled = !report;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => {
                        setActiveSection(item.id);
                        setMobileNavOpen(false);
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-sm rounded-lg transition-colors whitespace-nowrap ${
                        isActive && report
                          ? 'bg-[#EFF6FF] text-[#1D4ED8] font-semibold'
                          : disabled
                            ? 'text-[#94A3B8] cursor-not-allowed'
                            : 'text-[#334155] hover:bg-[#F8F9FB] hover:text-[#0F172A]'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2.5 truncate">
                        <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {report && item.id === 'seo-audit' && report.totals.fail > 0 && (
                        <span className="font-mono text-xs text-[#B91C1C] tabular-nums">
                          {report.totals.fail}
                        </span>
                      )}
                      {report && item.id === 'keywords' && report.aiReport && (
                        <span className="font-mono text-xs text-[#64748B] tabular-nums">
                          {report.aiReport.keywordSuggestions.length}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>

            {history.length > 0 && (
              <div className="pt-4 border-t border-[#E4E7EC]">
                <div className="px-3 mb-2 flex items-center justify-between">
                  <p className="text-xs font-semibold text-[#64748B]">Recent Audits</p>
                  <button
                    type="button"
                    onClick={handleClearHistory}
                    aria-label="Clear audit history"
                    className="text-[#94A3B8] hover:text-[#475569]"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
                <ul className="space-y-1">
                  {history.map((item) => {
                    const selected = report?.id === item.id;
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => handleSelectHistory(item)}
                          className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-xs rounded-lg transition-colors text-left ${
                            selected
                              ? 'bg-[#F1F5F9] text-[#0F172A] font-medium'
                              : 'text-[#475569] hover:bg-[#F8F9FB]'
                          }`}
                        >
                          <span className="font-mono truncate">{item.snapshot.hostname}</span>
                          <span className="font-mono font-semibold text-[#0F172A] tabular-nums shrink-0">
                            {item.overallScore}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>

          <div className="p-4 border-t border-[#E4E7EC] text-xs text-[#64748B] leading-relaxed">
            Scores are computed in code from measured checks. Private and local addresses are blocked.
          </div>
        </aside>

        {/* Main Wide Content Area */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 max-w-[1440px]">
          {/* Compact URL Bar when viewing a report */}
          {report && (
            <form
              onSubmit={handleSubmit}
              className="mb-6 flex flex-col sm:flex-row items-stretch sm:items-center gap-3 bg-white border border-[#E4E7EC] rounded-xl p-3"
            >
              <div className="relative flex-1 min-w-0">
                <Globe
                  className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://example.com"
                  aria-label="Website URL"
                  className="w-full pl-9 pr-3 py-2 text-sm font-mono bg-[#F8F9FB] border border-[#E4E7EC] rounded-lg text-[#0F172A] placeholder:text-[#94A3B8] focus:bg-white focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="inline-flex items-center justify-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    Auditing...
                  </>
                ) : (
                  'Run Audit'
                )}
              </button>
            </form>
          )}

          {/* Error Banner */}
          {error && (
            <div
              role="alert"
              className="mb-6 bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-4 flex items-start gap-3 text-sm text-[#991B1B]"
            >
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-[#DC2626]" aria-hidden="true" />
              <div className="flex-1 min-w-0">
                <p className="font-semibold">Unable to complete audit</p>
                <p className="mt-0.5 text-xs leading-relaxed text-[#7F1D1D]">{error}</p>
              </div>
              <button
                type="button"
                onClick={() => setError(null)}
                aria-label="Dismiss error"
                className="text-[#991B1B] hover:text-[#7F1D1D] shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* AI Partial Error Notice */}
          {report && report.aiError && (
            <div
              role="status"
              className="mb-6 bg-[#FFFBEB] border border-[#FDE68A] rounded-xl p-4 flex items-start gap-3 text-xs text-[#92400E]"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#D97706]" aria-hidden="true" />
              <div>
                <p className="font-semibold">Measured technical audit completed — AI strategy unavailable</p>
                <p className="mt-0.5 leading-relaxed">{report.aiError}</p>
              </div>
            </div>
          )}

          {/* Loading State */}
          {loading && (
            <div className="bg-white border border-[#E4E7EC] rounded-xl p-8 max-w-2xl mx-auto my-8">
              <div className="flex items-center gap-3">
                <Loader2 className="w-5 h-5 text-[#1D4ED8] animate-spin shrink-0" aria-hidden="true" />
                <div>
                  <h2 className="text-base font-semibold text-[#0F172A]">
                    Auditing {normalizeDisplayUrl(urlInput) || 'website'}
                  </h2>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    This usually takes 8–18 seconds depending on the target site and AI generation.
                  </p>
                </div>
              </div>

              <ol className="mt-6 space-y-3 border-t border-[#E4E7EC] pt-5">
                {AUDIT_PROGRESS_STEPS.map((label, idx) => {
                  const isDone = idx < loadingStepIdx;
                  const isCurrent = idx === loadingStepIdx;
                  return (
                    <li
                      key={label}
                      className={`text-xs flex items-center gap-3 ${
                        isCurrent
                          ? 'text-[#0F172A] font-semibold'
                          : isDone
                            ? 'text-[#15803D]'
                            : 'text-[#94A3B8]'
                      }`}
                    >
                      <span className="font-mono w-5 tabular-nums shrink-0">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span>{label}</span>
                    </li>
                  );
                })}
              </ol>
            </div>
          )}

          {/* Empty / Start State */}
          {!report && !loading && (
            <div className="max-w-4xl py-8 lg:py-14 space-y-10">
              <div className="space-y-4">
                <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#0F172A] leading-tight">
                  SiteScore Digital Marketing Audit
                </h1>
                <p className="text-base text-[#475569] leading-relaxed max-w-2xl">
                  Enter any public website URL to run live technical SEO checks, calculate transparent code-based scores out of 100, and generate tailored content, keyword intent, AI search, and priority action plans.
                </p>
              </div>

              <form
                onSubmit={handleSubmit}
                className="bg-white border border-[#E4E7EC] rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row gap-3"
              >
                <div className="relative flex-1 min-w-0">
                  <Globe
                    className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder="https://example.com"
                    aria-label="Enter website URL to audit"
                    autoFocus
                    className="w-full pl-10 pr-4 py-3 text-sm font-mono bg-[#F8F9FB] border border-[#E4E7EC] rounded-lg text-[#0F172A] placeholder:text-[#94A3B8] focus:bg-white focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0"
                >
                  Run Audit
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </form>

              <div className="flex flex-wrap items-center gap-3 text-xs text-[#64748B]">
                <span>Try a public site:</span>
                {['https://stripe.com', 'https://wikipedia.org', 'https://linear.app'].map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => void runAudit(sample)}
                    className="font-mono text-[#1D4ED8] hover:underline"
                  >
                    {sample.replace('https://', '')}
                  </button>
                ))}
              </div>

              {/* Clean 3-column transparency overview */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-6 border-t border-[#E4E7EC]">
                <div>
                  <h2 className="text-sm font-semibold text-[#0F172A]">Code-Calculated Scores</h2>
                  <p className="mt-1.5 text-xs text-[#475569] leading-relaxed">
                    Every numeric score is computed deterministically from real HTML, HTTP header, robots.txt, sitemap.xml, schema, and sampled link checks.
                  </p>
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-[#0F172A]">Honest Measurement Labels</h2>
                  <p className="mt-1.5 text-xs text-[#475569] leading-relaxed">
                    Metrics requiring a browser or backlink index (Core Web Vitals, backlinks) are marked Not measured. Keyword volume bands are labeled AI estimate.
                  </p>
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-sm font-semibold text-[#0F172A] inline-flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-[#15803D]" aria-hidden="true" />
                    Safe URL Fetching
                  </h2>
                  <p className="text-xs text-[#475569] leading-relaxed">
                    Localhost, internal hostnames, private IPv4/IPv6 ranges, and unsafe redirects are automatically blocked before any outbound request.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Active Report Views */}
          {report && !loading && (
            <div>
              {activeSection === 'overview' && (
                <OverviewSection report={report} onNavigate={setActiveSection} />
              )}
              {activeSection === 'seo-audit' && <AuditChecksSection report={report} />}
              {activeSection === 'technical' && <TechnicalChecklistSection report={report} />}
              {activeSection === 'content' && <ContentSection report={report} />}
              {activeSection === 'keywords' && <KeywordsSection report={report} />}
              {activeSection === 'ai-search' && <AiSearchSection report={report} />}
              {activeSection === 'action-plan' && <ActionPlanSection report={report} />}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
