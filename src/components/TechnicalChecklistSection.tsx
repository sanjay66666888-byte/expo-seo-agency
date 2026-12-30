import type { AuditReport, TechnicalChecklistArea } from '../types/audit.ts';
import { StatusText } from './StatusText.tsx';

interface TechnicalChecklistSectionProps {
  report: AuditReport;
}

const ORDERED_AREAS: TechnicalChecklistArea[] = [
  'HTTPS',
  'robots.txt',
  'Sitemap',
  'Meta Tags',
  'Headings',
  'Alt Text',
  'Broken Links',
  'Schema',
  'Speed',
];

function safeExternalHref(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function TechnicalChecklistSection({ report }: TechnicalChecklistSectionProps) {
  const s = report.snapshot;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-[#0F172A]">Technical SEO Checklist</h2>
        <p className="text-sm text-[#475569] mt-1">
          Structured inspection across HTTPS, robots.txt, XML sitemap, meta tags, headings, alt text, broken links, schema markup, and speed. Metrics requiring a real browser or external index are explicitly marked Not measured.
        </p>
      </div>

      {/* Checklist grouped across all 9 required areas */}
      <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-4">
        {ORDERED_AREAS.map((area) => {
          const areaChecks = report.checks.filter((c) => c.checklistArea === area);
          if (areaChecks.length === 0) return null;

          const hasFail = areaChecks.some((c) => c.status === 'fail');
          const hasWarn = areaChecks.some((c) => c.status === 'warning');
          const hasPass = areaChecks.some((c) => c.status === 'pass');
          const areaStatus = hasFail
            ? 'fail'
            : hasWarn
              ? 'warning'
              : hasPass
                ? 'pass'
                : 'not_measured';

          return (
            <div
              key={area}
              className="bg-white border border-[#E4E7EC] rounded-xl p-5 flex flex-col"
            >
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E4E7EC]">
                <h3 className="text-sm font-semibold text-[#0F172A]">{area}</h3>
                <StatusText status={areaStatus} />
              </div>
              <ul className="mt-3 space-y-3 flex-1">
                {areaChecks.map((check) => (
                  <li key={check.id} className="text-xs space-y-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-medium text-[#0F172A]">{check.title}</span>
                      <span className="font-mono text-[#475569] tabular-nums text-right shrink-0">
                        {check.measuredValue}
                      </span>
                    </div>
                    <p className="text-[#64748B] leading-relaxed">
                      {check.status === 'pass'
                        ? check.explanation
                        : check.howToFix}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>

      {/* Crawlability, Schema & Speed Details */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-[#E4E7EC] rounded-xl p-6 space-y-4">
          <h3 className="text-base font-semibold text-[#0F172A]">Crawl Files & Security Headers</h3>
          <dl className="divide-y divide-[#E4E7EC] text-xs">
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-[#64748B]">robots.txt URL</dt>
              <dd className="font-mono text-[#0F172A] text-right truncate max-w-[260px]" title={s.robots.url}>
                {s.robots.reachable ? `OK (${s.robots.statusCode})` : s.robots.statusCode ? `HTTP ${s.robots.statusCode}` : 'Not found'}
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-[#64748B]">XML Sitemap</dt>
              <dd className="font-mono text-[#0F172A] text-right">
                {s.sitemap.isValidXml
                  ? `${s.sitemap.kind} · ${s.sitemap.entryCount} entries`
                  : s.sitemap.note}
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-[#64748B]">Strict-Transport-Security (HSTS)</dt>
              <dd className="font-medium text-[#0F172A]">
                {s.securityHeaders.strictTransportSecurity ? 'Present' : 'Missing'}
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-[#64748B]">X-Content-Type-Options</dt>
              <dd className="font-medium text-[#0F172A]">
                {s.securityHeaders.xContentTypeOptions ? 'Present' : 'Missing'}
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-[#64748B]">Content-Security-Policy (CSP)</dt>
              <dd className="font-medium text-[#0F172A]">
                {s.securityHeaders.contentSecurityPolicy ? 'Present' : 'Missing'}
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-[#64748B]">X-Frame-Options</dt>
              <dd className="font-medium text-[#0F172A]">
                {s.securityHeaders.xFrameOptions ? 'Present' : 'Missing'}
              </dd>
            </div>
          </dl>
        </div>

        <div className="bg-white border border-[#E4E7EC] rounded-xl p-6 space-y-4">
          <h3 className="text-base font-semibold text-[#0F172A]">Schema, Headings & Speed Measurability</h3>
          <dl className="divide-y divide-[#E4E7EC] text-xs">
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-[#64748B]">Detected JSON-LD @type</dt>
              <dd className="font-mono text-[#0F172A] text-right">
                {s.schema.detectedTypes.length > 0
                  ? s.schema.detectedTypes.join(', ')
                  : s.schema.hasMicrodata
                    ? 'Microdata found'
                    : 'None'}
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-[#64748B]">Heading Outline Counts</dt>
              <dd className="font-mono text-[#0F172A] tabular-nums text-right">
                H1:{s.headings.h1.length} · H2:{s.headings.h2.length} · H3:{s.headings.h3Count} · H4:{s.headings.h4Count}
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-[#64748B]">Server HTML Fetch Time</dt>
              <dd className="font-mono text-[#0F172A] tabular-nums">
                {s.responseTimeMs} ms (Measured)
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-[#64748B]">External Scripts / Stylesheets</dt>
              <dd className="font-mono text-[#0F172A] tabular-nums">
                {s.scriptsAndStyles.externalScripts} JS ({s.scriptsAndStyles.renderBlockingScripts} blocking) · {s.scriptsAndStyles.stylesheets} CSS
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-[#64748B]">LCP / INP / CLS / FCP</dt>
              <dd className="font-medium text-[#475569]">Not measured</dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-[#64748B]">Backlinks & Referring Domains</dt>
              <dd className="font-medium text-[#475569]">Not measured</dd>
            </div>
          </dl>
        </div>
      </div>

      {/* Sampled Broken Links Table */}
      <div className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
        <div className="p-5 border-b border-[#E4E7EC] flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-[#0F172A]">Sampled Link Health Inspection</h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              Live HTTP checks on up to 12 discovered links ({s.links.internal} internal and {s.links.external} external links found total on this page).
            </p>
          </div>
          <span className="text-xs text-[#64748B] font-mono tabular-nums">
            {s.links.sampledChecks.filter((l) => l.outcome === 'broken').length} broken detected
          </span>
        </div>

        {s.links.sampledChecks.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#64748B]">
            Not measured — no crawlable HTTP(S) links were discovered in the static HTML response.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F8F9FB] border-b border-[#E4E7EC] font-semibold text-[#475569]">
                  <th className="py-2.5 px-4">Outcome</th>
                  <th className="py-2.5 px-4">Type</th>
                  <th className="py-2.5 px-4">HTTP</th>
                  <th className="py-2.5 px-4">Anchor Text</th>
                  <th className="py-2.5 px-4">Destination URL</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E7EC]">
                {s.links.sampledChecks.map((link) => {
                  const href = safeExternalHref(link.url);
                  const mappedStatus =
                    link.outcome === 'broken'
                      ? 'fail'
                      : link.outcome === 'ok' || link.outcome === 'redirect'
                        ? 'pass'
                        : 'not_measured';
                  return (
                    <tr key={link.url} className="hover:bg-[#F8F9FB]/70">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusText status={mappedStatus} />
                      </td>
                      <td className="py-3 px-4 text-[#475569] capitalize">{link.type}</td>
                      <td className="py-3 px-4 font-mono text-[#0F172A] tabular-nums">
                        {link.statusCode ?? '—'}
                      </td>
                      <td className="py-3 px-4 text-[#0F172A] max-w-[180px] truncate" title={link.anchorText}>
                        {link.anchorText}
                      </td>
                      <td className="py-3 px-4 max-w-md">
                        {href ? (
                          <a
                            href={href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-mono text-[#1D4ED8] hover:underline truncate block"
                            title={link.url}
                          >
                            {link.url}
                          </a>
                        ) : (
                          <span className="font-mono text-[#475569] truncate block">{link.url}</span>
                        )}
                        <span className="text-[#64748B] block mt-0.5">{link.note}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
