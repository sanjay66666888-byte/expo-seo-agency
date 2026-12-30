import crypto from 'node:crypto';
import * as cheerio from 'cheerio';
import type {
  AuditCategoryId,
  AuditCheck,
  AuditReport,
  CategoryScore,
  HeadingBreakdown,
  PageSnapshot,
  RobotsSummary,
  SampledLinkResult,
  SchemaSummary,
  SitemapSummary,
} from '../src/types/audit.ts';
import {
  normalizeAndParseUrl,
  readBodyWithLimit,
  safeFetch,
  UrlValidationError,
} from './urlGuard.ts';

const GENERIC_ANCHOR_TEXTS = new Set([
  'click here',
  'here',
  'read more',
  'learn more',
  'more',
  'link',
  'this',
  'go',
]);

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

function getGrade(score: number): string {
  if (score >= 90) return 'A';
  if (score >= 80) return 'B';
  if (score >= 70) return 'C';
  if (score >= 55) return 'D';
  return 'F';
}

function extractSchemaTypes(value: unknown, bucket: Set<string>): void {
  if (!value || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    for (const item of value) extractSchemaTypes(item, bucket);
    return;
  }
  const obj = value as Record<string, unknown>;
  const typeVal = obj['@type'];
  if (typeof typeVal === 'string' && typeVal.trim()) {
    bucket.add(typeVal.trim());
  } else if (Array.isArray(typeVal)) {
    for (const t of typeVal) {
      if (typeof t === 'string' && t.trim()) bucket.add(t.trim());
    }
  }
  if (obj['@graph']) extractSchemaTypes(obj['@graph'], bucket);
}

async function fetchRobotsTxt(origin: string): Promise<RobotsSummary> {
  const robotsUrl = `${origin}/robots.txt`;
  try {
    const parsed = normalizeAndParseUrl(robotsUrl);
    const { response } = await safeFetch(parsed, {
      timeoutMs: 5000,
      maxRedirects: 3,
      accept: 'text/plain,*/*;q=0.5',
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      return {
        url: robotsUrl,
        reachable: false,
        statusCode: response.status,
        blocksAllCrawlers: false,
        sitemapUrls: [],
        note: `Returned HTTP ${response.status}.`,
      };
    }

    const { text } = await readBodyWithLimit(response, 128 * 1024);
    const lines = text.split(/\r?\n/);
    const sitemapUrls: string[] = [];
    let currentAgentIsAll = false;
    let blocksAllCrawlers = false;

    for (const rawLine of lines) {
      const line = rawLine.split('#')[0].trim();
      if (!line) continue;
      const [keyRaw, ...rest] = line.split(':');
      if (!rest.length) continue;
      const key = keyRaw.trim().toLowerCase();
      const val = rest.join(':').trim();

      if (key === 'user-agent') {
        currentAgentIsAll = val === '*';
      } else if (key === 'disallow' && currentAgentIsAll && val === '/') {
        blocksAllCrawlers = true;
      } else if (key === 'sitemap' && val) {
        if (!sitemapUrls.includes(val) && sitemapUrls.length < 10) {
          sitemapUrls.push(val);
        }
      }
    }

    return {
      url: robotsUrl,
      reachable: true,
      statusCode: response.status,
      blocksAllCrawlers,
      sitemapUrls,
      note: blocksAllCrawlers
        ? 'Contains "Disallow: /" for User-agent: *, which blocks search crawlers.'
        : sitemapUrls.length > 0
          ? `Accessible with ${sitemapUrls.length} sitemap reference(s).`
          : 'Accessible, no sitemap directive declared.',
    };
  } catch (err) {
    return {
      url: robotsUrl,
      reachable: false,
      statusCode: null,
      blocksAllCrawlers: false,
      sitemapUrls: [],
      note: err instanceof Error ? err.message : 'Unable to fetch robots.txt.',
    };
  }
}

async function fetchSitemap(
  origin: string,
  robotsSitemaps: string[]
): Promise<SitemapSummary> {
  const candidates: string[] = [];
  for (const s of robotsSitemaps) {
    try {
      const parsed = normalizeAndParseUrl(s);
      if (parsed.origin === origin || !candidates.includes(parsed.toString())) {
        candidates.push(parsed.toString());
      }
    } catch {
      // Ignore malformed/blocked sitemap URLs listed in robots.txt
    }
  }
  const fallback = `${origin}/sitemap.xml`;
  if (!candidates.includes(fallback)) candidates.push(fallback);

  let lastAttempt: SitemapSummary = {
    url: fallback,
    reachable: false,
    statusCode: null,
    isValidXml: false,
    entryCount: 0,
    kind: 'unknown',
    note: 'No sitemap.xml found.',
  };

  for (const candidateUrl of candidates.slice(0, 2)) {
    try {
      const parsed = normalizeAndParseUrl(candidateUrl);
      const { response } = await safeFetch(parsed, {
        timeoutMs: 5000,
        maxRedirects: 3,
        accept: 'application/xml,text/xml,*/*;q=0.5',
      });
      if (!response.ok) {
        await response.body?.cancel().catch(() => {});
        lastAttempt = {
          url: candidateUrl,
          reachable: false,
          statusCode: response.status,
          isValidXml: false,
          entryCount: 0,
          kind: 'unknown',
          note: `Returned HTTP ${response.status}.`,
        };
        continue;
      }

      const { text } = await readBodyWithLimit(response, 512 * 1024);
      const hasUrlset = /<urlset[\s>]/i.test(text);
      const hasSitemapIndex = /<sitemapindex[\s>]/i.test(text);
      const locMatches = text.match(/<loc>\s*[^<]+?\s*<\/loc>/gi);
      const entryCount = locMatches ? locMatches.length : 0;

      if (hasUrlset || hasSitemapIndex) {
        return {
          url: candidateUrl,
          reachable: true,
          statusCode: response.status,
          isValidXml: true,
          entryCount,
          kind: hasSitemapIndex ? 'sitemapindex' : 'urlset',
          note: `Valid ${hasSitemapIndex ? 'sitemap index' : 'XML sitemap'} with ${entryCount} <loc> entr${entryCount === 1 ? 'y' : 'ies'} detected.`,
        };
      }

      lastAttempt = {
        url: candidateUrl,
        reachable: true,
        statusCode: response.status,
        isValidXml: false,
        entryCount: 0,
        kind: 'unknown',
        note: 'Endpoint responded 200 OK, but did not contain valid <urlset> or <sitemapindex> XML.',
      };
    } catch (err) {
      lastAttempt = {
        url: candidateUrl,
        reachable: false,
        statusCode: null,
        isValidXml: false,
        entryCount: 0,
        kind: 'unknown',
        note: err instanceof Error ? err.message : 'Unable to fetch sitemap.',
      };
    }
  }

  return lastAttempt;
}

async function checkSampledLinks(
  candidates: Array<{ url: string; anchorText: string; type: 'internal' | 'external' }>
): Promise<SampledLinkResult[]> {
  const MAX_LINKS = 12;
  const selected = candidates.slice(0, MAX_LINKS);
  const CONCURRENCY = 4;
  const results: SampledLinkResult[] = [];

  for (let i = 0; i < selected.length; i += CONCURRENCY) {
    const batch = selected.slice(i, i + CONCURRENCY);
    const batchResults = await Promise.all(
      batch.map(async (item): Promise<SampledLinkResult> => {
        try {
          const parsed = normalizeAndParseUrl(item.url);
          let fetched;
          try {
            fetched = await safeFetch(parsed, {
              method: 'HEAD',
              timeoutMs: 4000,
              maxRedirects: 3,
            });
          } catch (headErr) {
            if (headErr instanceof UrlValidationError && headErr.code === 'TIMEOUT') {
              return {
                url: item.url,
                anchorText: item.anchorText,
                type: item.type,
                statusCode: null,
                outcome: 'timeout',
                note: 'Timed out after 4s.',
              };
            }
            if (
              headErr instanceof UrlValidationError &&
              headErr.code.startsWith('BLOCKED_')
            ) {
              return {
                url: item.url,
                anchorText: item.anchorText,
                type: item.type,
                statusCode: null,
                outcome: 'blocked_or_unreachable',
                note: 'Skipped private/restricted destination.',
              };
            }
            throw headErr;
          }

          let status = fetched.response.status;
          let redirectCount = fetched.redirectCount;
          await fetched.response.body?.cancel().catch(() => {});

          // Many servers reject HEAD requests with 405/403 — retry once with GET
          if (status === 405 || status === 403 || status === 501) {
            const retry = await safeFetch(parsed, {
              method: 'GET',
              timeoutMs: 4000,
              maxRedirects: 3,
            });
            status = retry.response.status;
            redirectCount = retry.redirectCount;
            await retry.response.body?.cancel().catch(() => {});
          }

          if (status >= 400) {
            // 403/429 on external sites often reflects bot protection rather than a dead page
            if (item.type === 'external' && (status === 403 || status === 429)) {
              return {
                url: item.url,
                anchorText: item.anchorText,
                type: item.type,
                statusCode: status,
                outcome: 'blocked_or_unreachable',
                note: `HTTP ${status} (may be bot protection).`,
              };
            }
            return {
              url: item.url,
              anchorText: item.anchorText,
              type: item.type,
              statusCode: status,
              outcome: 'broken',
              note: `Returned HTTP ${status}.`,
            };
          }

          if (redirectCount > 0) {
            return {
              url: item.url,
              anchorText: item.anchorText,
              type: item.type,
              statusCode: status,
              outcome: 'redirect',
              note: `OK (${status}) after ${redirectCount} redirect(s).`,
            };
          }

          return {
            url: item.url,
            anchorText: item.anchorText,
            type: item.type,
            statusCode: status,
            outcome: 'ok',
            note: `HTTP ${status} OK.`,
          };
        } catch (err) {
          return {
            url: item.url,
            anchorText: item.anchorText,
            type: item.type,
            statusCode: null,
            outcome:
              err instanceof UrlValidationError && err.code === 'TIMEOUT'
                ? 'timeout'
                : 'blocked_or_unreachable',
            note: err instanceof Error ? err.message : 'Unable to reach link.',
          };
        }
      })
    );
    results.push(...batchResults);
  }

  return results;
}

function buildChecks(snapshot: PageSnapshot): AuditCheck[] {
  const checks: AuditCheck[] = [];

  const pushCheck = (
    c: Omit<AuditCheck, 'earnedPoints' | 'dataSource'> & { ratio?: number }
  ) => {
    if (c.status === 'not_measured') {
      checks.push({
        id: c.id,
        title: c.title,
        category: c.category,
        checklistArea: c.checklistArea,
        status: 'not_measured',
        measuredValue: c.measuredValue,
        target: c.target,
        impact: c.impact,
        explanation: c.explanation,
        howToFix: c.howToFix,
        weight: 0,
        earnedPoints: 0,
        dataSource: 'Not measured',
      });
      return;
    }

    const defaultRatio = c.status === 'pass' ? 1 : c.status === 'warning' ? 0.55 : 0;
    const ratio = c.ratio !== undefined ? c.ratio : defaultRatio;
    checks.push({
      id: c.id,
      title: c.title,
      category: c.category,
      checklistArea: c.checklistArea,
      status: c.status,
      measuredValue: c.measuredValue,
      target: c.target,
      impact: c.impact,
      explanation: c.explanation,
      howToFix: c.howToFix,
      weight: c.weight,
      earnedPoints: Number((c.weight * ratio).toFixed(2)),
      dataSource: 'Measured',
    });
  };

  // --- ON-PAGE SEO (30% category weight) ---
  if (snapshot.titleLength === 0) {
    pushCheck({
      id: 'title-tag',
      title: 'Title Tag',
      category: 'on_page',
      checklistArea: 'Meta Tags',
      status: 'fail',
      measuredValue: 'Missing',
      target: '30–60 characters',
      impact: 'High',
      weight: 25,
      explanation: 'No <title> tag was found. Search engines and browsers rely on the title tag as the primary headline.',
      howToFix: 'Add a unique, descriptive <title> tag between 30 and 60 characters inside <head> containing your primary target keyword.',
    });
  } else if (snapshot.titleLength < 30 || snapshot.titleLength > 65) {
    pushCheck({
      id: 'title-tag',
      title: 'Title Tag',
      category: 'on_page',
      checklistArea: 'Meta Tags',
      status: 'warning',
      measuredValue: `${snapshot.titleLength} chars`,
      target: '30–60 characters',
      impact: 'High',
      weight: 25,
      ratio: 0.65,
      explanation:
        snapshot.titleLength < 30
          ? 'The title tag is very short and may miss relevant keyword context.'
          : 'The title tag exceeds ~60 characters and may be truncated in search results.',
      howToFix: 'Edit the <title> tag to sit cleanly between 30 and 60 characters, leading with your primary topic and ending with your brand name.',
    });
  } else {
    pushCheck({
      id: 'title-tag',
      title: 'Title Tag',
      category: 'on_page',
      checklistArea: 'Meta Tags',
      status: 'pass',
      measuredValue: `${snapshot.titleLength} chars`,
      target: '30–60 characters',
      impact: 'High',
      weight: 25,
      explanation: `Title tag length is well balanced ("${snapshot.title}").`,
      howToFix: 'No urgent fix needed. Ensure the title accurately reflects user search intent.',
    });
  }

  if (snapshot.metaDescriptionLength === 0) {
    pushCheck({
      id: 'meta-description',
      title: 'Meta Description',
      category: 'on_page',
      checklistArea: 'Meta Tags',
      status: 'fail',
      measuredValue: 'Missing',
      target: '110–160 characters',
      impact: 'Medium',
      weight: 18,
      explanation: 'No meta description tag was found. Search engines may pull awkward snippet text from the page body.',
      howToFix: 'Add a compelling <meta name="description" content="..."> summarizing the page value proposition in 110–160 characters with a subtle call to action.',
    });
  } else if (snapshot.metaDescriptionLength < 70 || snapshot.metaDescriptionLength > 165) {
    pushCheck({
      id: 'meta-description',
      title: 'Meta Description',
      category: 'on_page',
      checklistArea: 'Meta Tags',
      status: 'warning',
      measuredValue: `${snapshot.metaDescriptionLength} chars`,
      target: '110–160 characters',
      impact: 'Medium',
      weight: 18,
      ratio: 0.6,
      explanation:
        snapshot.metaDescriptionLength < 70
          ? 'The meta description is brief and leaves SERP real estate unused.'
          : 'The meta description is longer than ~160 characters and will likely be truncated on Google.',
      howToFix: 'Tighten or expand the meta description to 110–160 characters summarizing the main benefit and keyword naturally.',
    });
  } else {
    pushCheck({
      id: 'meta-description',
      title: 'Meta Description',
      category: 'on_page',
      checklistArea: 'Meta Tags',
      status: 'pass',
      measuredValue: `${snapshot.metaDescriptionLength} chars`,
      target: '110–160 characters',
      impact: 'Medium',
      weight: 18,
      explanation: 'Meta description is present and falls in the ideal snippet length range.',
      howToFix: 'Periodicially test variations to improve organic click-through rate.',
    });
  }

  // H1 Check
  if (snapshot.headings.h1.length === 0) {
    pushCheck({
      id: 'h1-heading',
      title: 'Primary H1 Heading',
      category: 'on_page',
      checklistArea: 'Headings',
      status: 'fail',
      measuredValue: '0 found',
      target: 'Exactly 1 H1',
      impact: 'High',
      weight: 18,
      explanation: 'The page is missing an <h1> heading, weakening topical clarity for both readers and search engines.',
      howToFix: 'Wrap the main visible page headline in a single <h1> element that clearly names the page topic.',
    });
  } else if (snapshot.headings.h1.length > 1) {
    pushCheck({
      id: 'h1-heading',
      title: 'Primary H1 Heading',
      category: 'on_page',
      checklistArea: 'Headings',
      status: 'warning',
      measuredValue: `${snapshot.headings.h1.length} H1 tags`,
      target: 'Exactly 1 H1',
      impact: 'Medium',
      weight: 18,
      ratio: 0.65,
      explanation: 'Multiple <h1> tags were found on the page, which can dilute heading hierarchy.',
      howToFix: 'Keep one primary <h1> for the main page title and convert secondary headlines to <h2> elements.',
    });
  } else {
    pushCheck({
      id: 'h1-heading',
      title: 'Primary H1 Heading',
      category: 'on_page',
      checklistArea: 'Headings',
      status: 'pass',
      measuredValue: '1 H1 found',
      target: 'Exactly 1 H1',
      impact: 'High',
      weight: 18,
      explanation: `Single clear H1 detected: "${snapshot.headings.h1[0].slice(0, 80)}".`,
      howToFix: 'No action needed.',
    });
  }

  // Heading hierarchy
  if (snapshot.headings.skippedLevels.length > 0) {
    pushCheck({
      id: 'heading-hierarchy',
      title: 'Heading Level Hierarchy',
      category: 'on_page',
      checklistArea: 'Headings',
      status: 'warning',
      measuredValue: `${snapshot.headings.skippedLevels.length} skip(s)`,
      target: 'Sequential H1 → H2 → H3',
      impact: 'Low',
      weight: 9,
      ratio: 0.55,
      explanation: `Skipped heading levels detected (${snapshot.headings.skippedLevels.slice(0, 3).join(', ')}).`,
      howToFix: 'Avoid jumping directly from H1 to H3 or H2 to H4. Adjust heading tags sequentially and control font size with CSS.',
    });
  } else if (snapshot.headings.h2.length === 0 && snapshot.content.wordCount >= 250) {
    pushCheck({
      id: 'heading-hierarchy',
      title: 'Heading Level Hierarchy',
      category: 'on_page',
      checklistArea: 'Headings',
      status: 'warning',
      measuredValue: 'No H2 subheadings',
      target: 'Logical H2/H3 sections',
      impact: 'Low',
      weight: 9,
      ratio: 0.5,
      explanation: 'No <h2> subheadings were found to organize the body copy into scannable sections.',
      howToFix: 'Break long page copy into thematic sections with clear <h2> headings.',
    });
  } else {
    pushCheck({
      id: 'heading-hierarchy',
      title: 'Heading Level Hierarchy',
      category: 'on_page',
      checklistArea: 'Headings',
      status: 'pass',
      measuredValue: `${snapshot.headings.h2.length} H2 · ${snapshot.headings.h3Count} H3`,
      target: 'Sequential H1 → H2 → H3',
      impact: 'Low',
      weight: 9,
      explanation: 'Heading structure follows a clean, sequential outline.',
      howToFix: 'No action needed.',
    });
  }

  // Canonical URL
  if (!snapshot.canonicalUrl) {
    pushCheck({
      id: 'canonical-tag',
      title: 'Canonical URL Tag',
      category: 'on_page',
      checklistArea: 'Meta Tags',
      status: 'warning',
      measuredValue: 'Missing',
      target: 'Valid self-referencing canonical',
      impact: 'Medium',
      weight: 10,
      ratio: 0.35,
      explanation: 'No <link rel="canonical"> tag was detected, which can lead to duplicate URL indexing with query parameters or trailing slashes.',
      howToFix: `Add <link rel="canonical" href="${snapshot.finalUrl}" /> inside the <head> section.`,
    });
  } else {
    let canonicalHostMatches = false;
    try {
      const cUrl = new URL(snapshot.canonicalUrl, snapshot.finalUrl);
      canonicalHostMatches = cUrl.hostname === snapshot.hostname;
    } catch {
      canonicalHostMatches = false;
    }
    pushCheck({
      id: 'canonical-tag',
      title: 'Canonical URL Tag',
      category: 'on_page',
      checklistArea: 'Meta Tags',
      status: canonicalHostMatches ? 'pass' : 'warning',
      measuredValue: canonicalHostMatches ? 'Present (same host)' : 'Cross-domain canonical',
      target: 'Valid canonical URL',
      impact: 'Medium',
      weight: 10,
      ratio: canonicalHostMatches ? 1 : 0.6,
      explanation: canonicalHostMatches
        ? `Canonical points to ${snapshot.canonicalUrl}.`
        : `Canonical points to a different domain (${snapshot.canonicalUrl}). Ensure this is intentional.`,
      howToFix: canonicalHostMatches
        ? 'No action needed.'
        : 'Confirm whether this page is intentionally syndicated from another domain; otherwise update the canonical URL to point to itself.',
    });
  }

  // Open Graph & Twitter
  const ogPresentCount = [
    snapshot.openGraph.title,
    snapshot.openGraph.description,
    snapshot.openGraph.image,
  ].filter(Boolean).length;
  pushCheck({
    id: 'social-metadata',
    title: 'Open Graph & Social Tags',
    category: 'on_page',
    checklistArea: 'Meta Tags',
    status: ogPresentCount === 3 ? 'pass' : ogPresentCount > 0 ? 'warning' : 'fail',
    measuredValue: `${ogPresentCount}/3 core OG tags${snapshot.twitterCard ? ' + Twitter' : ''}`,
    target: 'og:title, og:description, og:image',
    impact: 'Low',
    weight: 8,
    ratio: ogPresentCount === 3 ? 1 : ogPresentCount / 3,
    explanation:
      ogPresentCount === 3
        ? 'Core Open Graph tags are configured for clean social and AI link previews.'
        : 'Missing Open Graph tags can cause blank or poorly formatted link previews when shared.',
    howToFix:
      'Add og:title, og:description, og:image (1200×630 px), og:type, and twitter:card="summary_large_image" inside <head>.',
  });

  // HTML lang
  pushCheck({
    id: 'html-lang',
    title: 'HTML Language Attribute',
    category: 'on_page',
    checklistArea: 'Meta Tags',
    status: snapshot.htmlLang ? 'pass' : 'warning',
    measuredValue: snapshot.htmlLang ? `lang="${snapshot.htmlLang}"` : 'Missing',
    target: 'Valid BCP-47 lang attribute',
    impact: 'Low',
    weight: 5,
    explanation: snapshot.htmlLang
      ? `Language attribute declared as "${snapshot.htmlLang}".`
      : 'The <html> element is missing a lang attribute, impacting screen readers and international search signals.',
    howToFix: 'Set <html lang="en"> (or the appropriate ISO language code) on the root HTML element.',
  });

  // Content depth
  const wc = snapshot.content.wordCount;
  pushCheck({
    id: 'content-depth',
    title: 'Visible Copy Depth',
    category: 'on_page',
    checklistArea: 'Headings',
    status: wc >= 300 ? 'pass' : wc >= 120 ? 'warning' : 'fail',
    measuredValue: `${wc.toLocaleString()} words`,
    target: '300+ meaningful words',
    impact: 'Medium',
    weight: 7,
    ratio: wc >= 300 ? 1 : wc >= 120 ? 0.6 : 0.2,
    explanation:
      wc >= 300
        ? `Page contains ${wc.toLocaleString()} visible words (~${snapshot.content.readingTimeMinutes} min read).`
        : wc >= 120
          ? 'Light visible word count may limit keyword relevance and AI answer extraction (or the site relies heavily on client-side JavaScript).'
          : 'Very little static HTML body text was detected. Search bots and AI crawlers may struggle to understand this page if content requires JS to render.',
    howToFix:
      'Add clear, descriptive HTML copy covering key user questions, offerings, and proof points. If the site is a JavaScript SPA, enable SSR or pre-rendering.',
  });

  // --- TECHNICAL SEO (35% category weight) ---
  pushCheck({
    id: 'https-ssl',
    title: 'HTTPS Encryption',
    category: 'technical',
    checklistArea: 'HTTPS',
    status: snapshot.isHttps ? 'pass' : 'fail',
    measuredValue: snapshot.isHttps ? 'HTTPS enabled' : 'HTTP only',
    target: 'HTTPS required',
    impact: 'High',
    weight: 22,
    explanation: snapshot.isHttps
      ? 'Final URL is served securely over HTTPS.'
      : 'The site resolved over unencrypted HTTP, which triggers browser warnings and hurts search trust.',
    howToFix: 'Install a valid TLS/SSL certificate (e.g., Let’s Encrypt or Cloudflare) and force permanent 301 redirects from HTTP to HTTPS.',
  });

  const robotsMetaLower = snapshot.robotsMeta.toLowerCase();
  const isNoindex = /\bnoindex\b/.test(robotsMetaLower);
  pushCheck({
    id: 'meta-robots',
    title: 'Page Indexability (Meta Robots)',
    category: 'technical',
    checklistArea: 'Meta Tags',
    status: isNoindex ? 'fail' : 'pass',
    measuredValue: snapshot.robotsMeta ? snapshot.robotsMeta : 'Indexable (default)',
    target: 'No unintended noindex',
    impact: 'High',
    weight: 16,
    explanation: isNoindex
      ? 'This page contains a "noindex" directive and will be excluded from search engine results.'
      : 'No blocking meta robots directives were found.',
    howToFix: isNoindex
      ? 'Remove "noindex" from the <meta name="robots"> tag if you want this page to rank in Google and AI search.'
      : 'No action needed.',
  });

  pushCheck({
    id: 'robots-txt',
    title: 'robots.txt File',
    category: 'technical',
    checklistArea: 'robots.txt',
    status: !snapshot.robots.reachable
      ? 'warning'
      : snapshot.robots.blocksAllCrawlers
        ? 'fail'
        : 'pass',
    measuredValue: !snapshot.robots.reachable
      ? snapshot.robots.statusCode
        ? `HTTP ${snapshot.robots.statusCode}`
        : 'Unreachable'
      : snapshot.robots.blocksAllCrawlers
        ? 'Blocks all crawlers'
        : 'Accessible',
    target: 'Accessible, non-blocking robots.txt',
    impact: 'High',
    weight: 12,
    ratio: !snapshot.robots.reachable ? 0.5 : snapshot.robots.blocksAllCrawlers ? 0 : 1,
    explanation: snapshot.robots.note,
    howToFix: snapshot.robots.blocksAllCrawlers
      ? 'Update /robots.txt to remove "Disallow: /" under "User-agent: *" so search engines and AI bots can crawl public pages.'
      : !snapshot.robots.reachable
        ? 'Publish a valid /robots.txt file at the root of your domain specifying crawl permissions and your Sitemap URL.'
        : 'Ensure your robots.txt explicitly declares your Sitemap URL and allows important CSS/JS resources.',
  });

  pushCheck({
    id: 'sitemap-xml',
    title: 'XML Sitemap',
    category: 'technical',
    checklistArea: 'Sitemap',
    status: snapshot.sitemap.isValidXml
      ? 'pass'
      : snapshot.sitemap.reachable
        ? 'warning'
        : 'fail',
    measuredValue: snapshot.sitemap.isValidXml
      ? `Valid (${snapshot.sitemap.entryCount} URLs)`
      : snapshot.sitemap.reachable
        ? 'Invalid XML format'
        : snapshot.sitemap.statusCode
          ? `HTTP ${snapshot.sitemap.statusCode}`
          : 'Not found',
    target: 'Valid XML sitemap',
    impact: 'Medium',
    weight: 12,
    ratio: snapshot.sitemap.isValidXml ? 1 : snapshot.sitemap.reachable ? 0.4 : 0.1,
    explanation: snapshot.sitemap.note,
    howToFix:
      'Generate an automated XML sitemap at /sitemap.xml containing canonical 200-status URLs, reference it in robots.txt, and submit it in Google Search Console.',
  });

  pushCheck({
    id: 'mobile-viewport',
    title: 'Mobile Viewport Tag',
    category: 'technical',
    checklistArea: 'Meta Tags',
    status: snapshot.hasViewportMeta ? 'pass' : 'fail',
    measuredValue: snapshot.hasViewportMeta ? 'Configured' : 'Missing',
    target: 'width=device-width, initial-scale=1',
    impact: 'High',
    weight: 10,
    explanation: snapshot.hasViewportMeta
      ? 'A responsive viewport meta tag is configured.'
      : 'Missing a viewport meta tag prevents mobile browsers from scaling the layout properly.',
    howToFix: 'Add <meta name="viewport" content="width=device-width, initial-scale=1.0" /> inside <head>.',
  });

  // Broken links (sampled real checks)
  const sampled = snapshot.links.sampledChecks;
  const brokenCount = sampled.filter((l) => l.outcome === 'broken').length;
  const okOrRedirectCount = sampled.filter((l) => l.outcome === 'ok' || l.outcome === 'redirect').length;
  if (sampled.length === 0) {
    pushCheck({
      id: 'broken-links',
      title: 'Sampled Broken Links',
      category: 'technical',
      checklistArea: 'Broken Links',
      status: 'not_measured',
      measuredValue: 'Not measured (0 links sampled)',
      target: '0 broken links',
      impact: 'High',
      weight: 0,
      explanation: 'No crawlable HTTP(S) links were discovered in the static HTML response to sample.',
      howToFix: 'Ensure navigation and key internal links use standard <a href="..."> elements rendered in HTML.',
    });
  } else {
    pushCheck({
      id: 'broken-links',
      title: `Broken Links (${sampled.length} sampled)`,
      category: 'technical',
      checklistArea: 'Broken Links',
      status: brokenCount === 0 ? 'pass' : brokenCount === 1 ? 'warning' : 'fail',
      measuredValue: `${brokenCount} broken · ${okOrRedirectCount} OK`,
      target: '0 broken links',
      impact: 'High',
      weight: 14,
      ratio:
        brokenCount === 0
          ? 1
          : Math.max(0, 1 - brokenCount / Math.min(4, sampled.length)),
      explanation:
        brokenCount === 0
          ? `All ${sampled.length} sampled links responded without 4xx/5xx dead-link errors.`
          : `${brokenCount} of ${sampled.length} sampled link(s) returned broken HTTP error codes. Note: full site-wide crawling is not run on single-page audits.`,
      howToFix:
        'Update or remove the broken destination URLs shown in the Technical Checklist table, or add 301 redirects to live replacement pages.',
    });
  }

  // Redirect chain
  pushCheck({
    id: 'redirect-chain',
    title: 'Redirect Chain Depth',
    category: 'technical',
    checklistArea: 'HTTPS',
    status: snapshot.redirectCount <= 1 ? 'pass' : snapshot.redirectCount === 2 ? 'warning' : 'fail',
    measuredValue: `${snapshot.redirectCount} hop(s)`,
    target: '0–1 redirect',
    impact: 'Medium',
    weight: 6,
    ratio: snapshot.redirectCount <= 1 ? 1 : snapshot.redirectCount === 2 ? 0.5 : 0,
    explanation:
      snapshot.redirectCount <= 1
        ? 'Minimal redirect latency before reaching the final URL.'
        : `The URL went through ${snapshot.redirectCount} redirects before landing on the final page.`,
    howToFix: 'Collapse multi-hop redirects into a single direct 301 redirect pointing straight to the final canonical URL.',
  });

  // Security headers
  const secHeadersCount = [
    snapshot.securityHeaders.strictTransportSecurity,
    snapshot.securityHeaders.xContentTypeOptions,
    snapshot.securityHeaders.contentSecurityPolicy,
    snapshot.securityHeaders.xFrameOptions,
  ].filter(Boolean).length;
  pushCheck({
    id: 'security-headers',
    title: 'HTTP Security Headers',
    category: 'technical',
    checklistArea: 'HTTPS',
    status: secHeadersCount >= 3 ? 'pass' : secHeadersCount >= 1 ? 'warning' : 'fail',
    measuredValue: `${secHeadersCount}/4 headers`,
    target: 'HSTS, XCTO, CSP, XFO',
    impact: 'Low',
    weight: 4,
    ratio: secHeadersCount / 4,
    explanation:
      secHeadersCount >= 3
        ? 'Most foundational HTTP security headers are enabled.'
        : 'Key hardening headers (Strict-Transport-Security, X-Content-Type-Options, Content-Security-Policy, X-Frame-Options) are missing.',
    howToFix: 'Configure HSTS, X-Content-Type-Options: nosniff, X-Frame-Options/frame-ancestors, and a Content-Security-Policy on your web server or CDN.',
  });

  // Compression
  pushCheck({
    id: 'http-compression',
    title: 'Response Compression',
    category: 'technical',
    checklistArea: 'Speed',
    status: snapshot.compression ? 'pass' : 'warning',
    measuredValue: snapshot.compression ? snapshot.compression : 'Not reported',
    target: 'Brotli (br) or gzip',
    impact: 'Low',
    weight: 4,
    ratio: snapshot.compression ? 1 : 0.45,
    explanation: snapshot.compression
      ? `Server negotiated "${snapshot.compression}" compression.`
      : 'No Content-Encoding compression header was returned on the HTML response.',
    howToFix: 'Enable Brotli (br) or gzip compression on your hosting platform or CDN to reduce transfer size.',
  });

  // --- CONTENT & ACCESSIBILITY (20% category weight) ---
  if (snapshot.images.total === 0) {
    pushCheck({
      id: 'image-alt-text',
      title: 'Image Alt Text Coverage',
      category: 'content_accessibility',
      checklistArea: 'Alt Text',
      status: 'not_measured',
      measuredValue: 'Not measured (0 <img> tags)',
      target: '100% descriptive alt text',
      impact: 'Medium',
      weight: 0,
      explanation: 'No <img> elements were found in the HTML response.',
      howToFix: 'When adding images, always include descriptive alt attributes for accessibility and image search.',
    });
  } else {
    const withAlt = snapshot.images.total - snapshot.images.missingAlt;
    const altRatio = withAlt / snapshot.images.total;
    pushCheck({
      id: 'image-alt-text',
      title: 'Image Alt Text Coverage',
      category: 'content_accessibility',
      checklistArea: 'Alt Text',
      status:
        snapshot.images.missingAlt === 0
          ? 'pass'
          : altRatio >= 0.75
            ? 'warning'
            : 'fail',
      measuredValue: `${withAlt}/${snapshot.images.total} have alt (${snapshot.images.missingAlt} missing)`,
      target: '0 missing alt attributes',
      impact: 'Medium',
      weight: 35,
      ratio: altRatio,
      explanation:
        snapshot.images.missingAlt === 0
          ? 'Every detected <img> element includes an alt attribute.'
          : `${snapshot.images.missingAlt} image(s) lack an alt attribute, reducing accessibility and image-search visibility.`,
      howToFix:
        'Add concise, descriptive alt text describing each informative image. Use alt="" exclusively for purely decorative images.',
    });
  }

  // Image layout stability hints (width/height & lazy loading)
  if (snapshot.images.total > 0) {
    const dimRatio = snapshot.images.withDimensions / snapshot.images.total;
    pushCheck({
      id: 'image-dimensions',
      title: 'Image Width & Height Hints',
      category: 'content_accessibility',
      checklistArea: 'Alt Text',
      status: dimRatio >= 0.8 ? 'pass' : dimRatio >= 0.4 ? 'warning' : 'fail',
      measuredValue: `${snapshot.images.withDimensions}/${snapshot.images.total} explicit`,
      target: 'Explicit width & height attributes',
      impact: 'Low',
      weight: 15,
      ratio: dimRatio,
      explanation: 'Setting intrinsic width and height helps prevent Cumulative Layout Shift (CLS) while images load.',
      howToFix: 'Specify width and height attributes (or CSS aspect-ratio) on image elements.',
    });
  }

  // Text-to-HTML ratio
  const ratioPct = snapshot.content.textToHtmlRatio;
  pushCheck({
    id: 'text-html-ratio',
    title: 'Text-to-HTML Signal Ratio',
    category: 'content_accessibility',
    checklistArea: 'Headings',
    status: ratioPct >= 15 ? 'pass' : ratioPct >= 7 ? 'warning' : 'fail',
    measuredValue: `${ratioPct.toFixed(1)}%`,
    target: '≥ 15%',
    impact: 'Low',
    weight: 20,
    ratio: ratioPct >= 15 ? 1 : ratioPct >= 7 ? 0.6 : 0.25,
    explanation:
      ratioPct >= 15
        ? 'Healthy ratio of readable body text relative to HTML markup.'
        : 'Low readable text compared to raw HTML volume. Pages with heavy inline scripts or sparse copy offer less semantic context.',
    howToFix: 'Move bulky inline scripts/styles to external cached files and enrich visible body copy where helpful to users.',
  });

  // Link anchor text quality
  const poorAnchors = snapshot.links.emptyAnchor + snapshot.links.genericAnchor;
  pushCheck({
    id: 'anchor-text-quality',
    title: 'Descriptive Link Anchor Text',
    category: 'content_accessibility',
    checklistArea: 'Broken Links',
    status:
      snapshot.links.total === 0
        ? 'not_measured'
        : poorAnchors === 0
          ? 'pass'
          : poorAnchors <= 3
            ? 'warning'
            : 'fail',
    measuredValue:
      snapshot.links.total === 0
        ? 'Not measured'
        : `${snapshot.links.emptyAnchor} empty · ${snapshot.links.genericAnchor} generic`,
    target: '0 empty/generic anchors',
    impact: 'Low',
    weight: 18,
    ratio: poorAnchors === 0 ? 1 : Math.max(0.2, 1 - poorAnchors * 0.15),
    explanation:
      poorAnchors === 0
        ? 'Sampled links use clear, descriptive anchor text.'
        : 'Empty or generic anchor texts (like "click here" or "learn more") give crawlers and screen readers little context about the destination.',
    howToFix: 'Replace generic link labels with specific nouns describing the linked page (e.g., "view pricing plans").',
  });

  // Favicon
  pushCheck({
    id: 'favicon',
    title: 'Favicon Declaration',
    category: 'content_accessibility',
    checklistArea: 'Meta Tags',
    status: snapshot.hasFavicon ? 'pass' : 'warning',
    measuredValue: snapshot.hasFavicon ? 'Declared' : 'Not declared',
    target: 'Icon link in <head>',
    impact: 'Low',
    weight: 12,
    explanation: snapshot.hasFavicon
      ? 'A favicon link tag is declared in the document head.'
      : 'No favicon <link rel="icon"> tag was found; search results and browser tabs show a generic icon.',
    howToFix: 'Add <link rel="icon" href="/favicon.ico" /> (and PNG/SVG icons) inside <head>.',
  });

  // --- STRUCTURED DATA & PERFORMANCE (15% category weight) ---
  pushCheck({
    id: 'schema-jsonld',
    title: 'Structured Data (JSON-LD Schema)',
    category: 'structured_performance',
    checklistArea: 'Schema',
    status:
      snapshot.schema.invalidJsonLdCount > 0
        ? 'fail'
        : snapshot.schema.validJsonLdCount > 0 || snapshot.schema.hasMicrodata
          ? 'pass'
          : 'warning',
    measuredValue:
      snapshot.schema.validJsonLdCount > 0
        ? `${snapshot.schema.validJsonLdCount} valid (${snapshot.schema.detectedTypes.slice(0, 3).join(', ') || 'Schema'})`
        : snapshot.schema.invalidJsonLdCount > 0
          ? `${snapshot.schema.invalidJsonLdCount} invalid block(s)`
          : snapshot.schema.hasMicrodata
            ? 'Microdata detected'
            : 'None detected',
    target: 'Valid JSON-LD schema',
    impact: 'Medium',
    weight: 38,
    ratio:
      snapshot.schema.invalidJsonLdCount > 0
        ? 0.2
        : snapshot.schema.validJsonLdCount > 0
          ? 1
          : snapshot.schema.hasMicrodata
            ? 0.75
            : 0.25,
    explanation:
      snapshot.schema.validJsonLdCount > 0
        ? `Detected valid structured data types: ${snapshot.schema.detectedTypes.join(', ') || 'unspecified'}.`
        : snapshot.schema.invalidJsonLdCount > 0
          ? 'One or more JSON-LD script blocks failed JSON syntax parsing.'
          : 'No JSON-LD structured data was detected. Schema helps Google rich results and AI search engines understand your entity.',
    howToFix:
      'Add valid Schema.org JSON-LD (e.g., Organization, WebSite, FAQPage, Product, or Article) and validate it with Google’s Rich Results Test.',
  });

  // Measured Server HTML Response Time
  const ms = snapshot.responseTimeMs;
  pushCheck({
    id: 'html-response-time',
    title: 'Server HTML Response Time',
    category: 'structured_performance',
    checklistArea: 'Speed',
    status: ms <= 800 ? 'pass' : ms <= 1800 ? 'warning' : 'fail',
    measuredValue: `${ms} ms`,
    target: '≤ 800 ms',
    impact: 'High',
    weight: 34,
    ratio: ms <= 800 ? 1 : ms <= 1800 ? 0.6 : 0.2,
    explanation:
      'Measures round-trip HTTP fetch time from this server to the target HTML document (not full browser page load).',
    howToFix:
      'Use edge caching/CDN, optimize database queries and server-side rendering, and enable HTTP/2 or HTTP/3 to reduce response latency.',
  });

  // HTML Payload Size
  const kb = snapshot.htmlSizeBytes / 1024;
  pushCheck({
    id: 'html-payload-size',
    title: 'HTML Document Payload Size',
    category: 'structured_performance',
    checklistArea: 'Speed',
    status: kb <= 120 ? 'pass' : kb <= 300 ? 'warning' : 'fail',
    measuredValue: formatBytes(snapshot.htmlSizeBytes),
    target: '≤ 120 KB',
    impact: 'Medium',
    weight: 16,
    ratio: kb <= 120 ? 1 : kb <= 300 ? 0.6 : 0.25,
    explanation: `Raw downloaded HTML document is ${formatBytes(snapshot.htmlSizeBytes)}.`,
    howToFix: 'Trim bloated DOM nodes, inline SVGs, or embedded JSON hydration payloads from the initial HTML response.',
  });

  // Render-blocking scripts in head
  const blocking = snapshot.scriptsAndStyles.renderBlockingScripts;
  pushCheck({
    id: 'render-blocking-scripts',
    title: 'Render-Blocking Head Scripts',
    category: 'structured_performance',
    checklistArea: 'Speed',
    status: blocking === 0 ? 'pass' : blocking <= 2 ? 'warning' : 'fail',
    measuredValue: `${blocking} blocking script(s) in <head>`,
    target: '0 blocking scripts',
    impact: 'Medium',
    weight: 12,
    ratio: blocking === 0 ? 1 : blocking <= 2 ? 0.55 : 0.15,
    explanation:
      blocking === 0
        ? 'No synchronous external scripts were detected in <head>.'
        : `${blocking} external script(s) in <head> lack defer/async and may delay initial page rendering.`,
    howToFix: 'Add the "defer" or "async" attribute to non-critical <script src="..."> tags in <head>.',
  });

  // --- EXPLICITLY NOT MEASURED CHECKS (never fabricated!) ---
  pushCheck({
    id: 'cwv-lcp-inp-cls',
    title: 'Core Web Vitals (LCP, INP, CLS)',
    category: 'structured_performance',
    checklistArea: 'Speed',
    status: 'not_measured',
    measuredValue: 'Not measured',
    target: 'LCP ≤ 2.5s · INP ≤ 200ms · CLS ≤ 0.1',
    impact: 'High',
    weight: 0,
    explanation:
      'Real-user field data and browser rendering metrics (LCP, INP, CLS, FCP, Lighthouse score) cannot be measured via server-side HTML fetch.',
    howToFix:
      'Verify Core Web Vitals using Google PageSpeed Insights, Chrome User Experience Report (CrUX), or Google Search Console.',
  });

  pushCheck({
    id: 'backlinks-authority',
    title: 'Backlinks & Domain Authority',
    category: 'technical',
    checklistArea: 'HTTPS',
    status: 'not_measured',
    measuredValue: 'Not measured',
    target: 'Requires external link index',
    impact: 'Medium',
    weight: 0,
    explanation:
      'Backlink profiles, referring domains, and organic traffic require third-party crawl index APIs and are never fabricated.',
    howToFix:
      'Review referring domains and link toxicity directly in Google Search Console, Ahrefs, or Semrush.',
  });

  return checks;
}

function calculateScores(checks: AuditCheck[]): {
  categoryScores: CategoryScore[];
  overallScore: number;
  overallGrade: string;
  scoreExplanation: string;
  totals: AuditReport['totals'];
} {
  const categoryMeta: Array<{
    id: AuditCategoryId;
    label: string;
    shortLabel: string;
    weightPercent: number;
    description: string;
  }> = [
    {
      id: 'on_page',
      label: 'On-Page SEO',
      shortLabel: 'On-Page',
      weightPercent: 30,
      description: 'Titles, meta descriptions, headings, canonical URLs, social tags, and visible copy.',
    },
    {
      id: 'technical',
      label: 'Technical SEO',
      shortLabel: 'Technical',
      weightPercent: 35,
      description: 'HTTPS, indexability, robots.txt, XML sitemap, mobile viewport, and sampled broken links.',
    },
    {
      id: 'content_accessibility',
      label: 'Content & Accessibility',
      shortLabel: 'Content',
      weightPercent: 20,
      description: 'Image alt coverage, dimensions, text-to-HTML ratio, link anchors, and favicon.',
    },
    {
      id: 'structured_performance',
      label: 'Structured Data & Speed',
      shortLabel: 'Schema & Speed',
      weightPercent: 15,
      description: 'JSON-LD schema markup, server HTML response time, payload size, and blocking scripts.',
    },
  ];

  const categoryScores: CategoryScore[] = categoryMeta.map((meta) => {
    const group = checks.filter((c) => c.category === meta.id);
    const measurable = group.filter((c) => c.status !== 'not_measured' && c.weight > 0);
    const totalWeight = measurable.reduce((sum, c) => sum + c.weight, 0);
    const earned = measurable.reduce((sum, c) => sum + c.earnedPoints, 0);
    const score = totalWeight > 0 ? Math.round((earned / totalWeight) * 100) : null;

    return {
      id: meta.id,
      label: meta.label,
      shortLabel: meta.shortLabel,
      description: meta.description,
      score,
      weightPercent: meta.weightPercent,
      passCount: group.filter((c) => c.status === 'pass').length,
      warningCount: group.filter((c) => c.status === 'warning').length,
      failCount: group.filter((c) => c.status === 'fail').length,
      notMeasuredCount: group.filter((c) => c.status === 'not_measured').length,
      measuredCount: measurable.length,
    };
  });

  // Re-normalize weights across categories that have measurable checks
  const activeCats = categoryScores.filter((c) => c.score !== null);
  const weightSum = activeCats.reduce((sum, c) => sum + c.weightPercent, 0);
  const weightedScore =
    weightSum > 0
      ? Math.round(
          activeCats.reduce((sum, c) => sum + (c.score ?? 0) * c.weightPercent, 0) / weightSum
        )
      : 0;

  const totals = {
    totalChecks: checks.length,
    measuredChecks: checks.filter((c) => c.status !== 'not_measured').length,
    pass: checks.filter((c) => c.status === 'pass').length,
    warning: checks.filter((c) => c.status === 'warning').length,
    fail: checks.filter((c) => c.status === 'fail').length,
    notMeasured: checks.filter((c) => c.status === 'not_measured').length,
  };

  const scoreExplanation =
    `Calculated deterministically in code from ${totals.measuredChecks} measured checks ` +
    `(On-Page 30%, Technical 35%, Content 20%, Schema & Speed 15%). ` +
    `${totals.notMeasured} unmeasurable metric(s) marked "Not measured" are excluded from the denominator.`;

  return {
    categoryScores,
    overallScore: weightedScore,
    overallGrade: getGrade(weightedScore),
    scoreExplanation,
    totals,
  };
}

export async function runTechnicalAudit(rawUrl: string): Promise<{
  report: AuditReport;
  pageExcerpt: string;
}> {
  const parsedUrl = normalizeAndParseUrl(rawUrl);

  const fetched = await safeFetch(parsedUrl, {
    timeoutMs: 12000,
    maxRedirects: 5,
  });

  const contentType = fetched.response.headers.get('content-type') || '';
  if (
    contentType &&
    !/text\/html|application\/xhtml\+xml/i.test(contentType)
  ) {
    await fetched.response.body?.cancel().catch(() => {});
    throw new UrlValidationError(
      `The URL returned "${contentType}" instead of an HTML webpage. Please enter a standard webpage URL.`,
      422,
      'NOT_HTML'
    );
  }

  const { text: html, byteLength } = await readBodyWithLimit(fetched.response, 2 * 1024 * 1024);
  if (!html.trim()) {
    throw new UrlValidationError(
      'The target server returned an empty response body.',
      422,
      'EMPTY_BODY'
    );
  }

  const finalParsed = new URL(fetched.finalUrl);
  const origin = finalParsed.origin;

  // Parse HTML with cheerio
  const $ = cheerio.load(html);

  const title = $('title').first().text().replace(/\s+/g, ' ').trim();
  const metaDescription =
    $('meta[name="description"]').attr('content')?.replace(/\s+/g, ' ').trim() || '';
  const canonicalUrl = $('link[rel="canonical"]').attr('href')?.trim() || '';
  const robotsMeta = $('meta[name="robots"]').attr('content')?.trim() || '';
  const hasViewportMeta = $('meta[name="viewport"]').length > 0;
  const htmlLang = $('html').attr('lang')?.trim() || '';
  const hasFavicon =
    $('link[rel*="icon"]').length > 0 || $('link[rel="shortcut icon"]').length > 0;

  const openGraph = {
    title: $('meta[property="og:title"]').attr('content')?.trim() || '',
    description: $('meta[property="og:description"]').attr('content')?.trim() || '',
    image: $('meta[property="og:image"]').attr('content')?.trim() || '',
    type: $('meta[property="og:type"]').attr('content')?.trim() || '',
  };
  const twitterCard = $('meta[name="twitter:card"]').attr('content')?.trim() || '';

  // Headings
  const h1: string[] = [];
  const h2: string[] = [];
  let h3Count = 0;
  let h4Count = 0;
  let h5Count = 0;
  let h6Count = 0;
  const skippedLevels: string[] = [];
  let prevLevel = 0;

  $('h1, h2, h3, h4, h5, h6').each((_, el) => {
    const tag = el.tagName.toLowerCase();
    const level = Number(tag[1]);
    const text = $(el).text().replace(/\s+/g, ' ').trim();
    if (level === 1 && text) h1.push(text);
    if (level === 2 && text) h2.push(text);
    if (level === 3) h3Count++;
    if (level === 4) h4Count++;
    if (level === 5) h5Count++;
    if (level === 6) h6Count++;
    if (prevLevel > 0 && level > prevLevel + 1) {
      skippedLevels.push(`H${prevLevel} → H${level}`);
    }
    prevLevel = level;
  });

  const headings: HeadingBreakdown = {
    h1: h1.slice(0, 10),
    h2: h2.slice(0, 20),
    h3Count,
    h4Count,
    h5Count,
    h6Count,
    skippedLevels: Array.from(new Set(skippedLevels)).slice(0, 6),
  };

  // Images
  let totalImages = 0;
  let missingAlt = 0;
  let emptyAlt = 0;
  let withLazyLoading = 0;
  let withDimensions = 0;

  $('img').each((_, el) => {
    totalImages++;
    const altAttr = $(el).attr('alt');
    if (altAttr === undefined) {
      missingAlt++;
    } else if (altAttr.trim() === '') {
      emptyAlt++;
    }
    if ($(el).attr('loading')?.toLowerCase() === 'lazy') withLazyLoading++;
    if ($(el).attr('width') && $(el).attr('height')) withDimensions++;
  });

  // Scripts & styles
  let externalScripts = 0;
  let renderBlockingScripts = 0;
  let inlineScripts = 0;
  $('script').each((_, el) => {
    const src = $(el).attr('src');
    const type = ($(el).attr('type') || '').toLowerCase();
    if (type === 'application/ld+json') return;
    if (src) {
      externalScripts++;
      const inHead = $(el).parents('head').length > 0;
      const isAsync = $(el).attr('async') !== undefined;
      const isDefer = $(el).attr('defer') !== undefined;
      const isModule = type === 'module';
      if (inHead && !isAsync && !isDefer && !isModule) {
        renderBlockingScripts++;
      }
    } else {
      inlineScripts++;
    }
  });
  const stylesheets = $('link[rel="stylesheet"]').length;

  // Schema / JSON-LD
  let jsonLdBlockCount = 0;
  let validJsonLdCount = 0;
  let invalidJsonLdCount = 0;
  const schemaTypeSet = new Set<string>();
  $('script[type="application/ld+json"]').each((_, el) => {
    jsonLdBlockCount++;
    const raw = $(el).contents().text().trim();
    if (!raw) {
      invalidJsonLdCount++;
      return;
    }
    try {
      const parsedJson = JSON.parse(raw);
      validJsonLdCount++;
      extractSchemaTypes(parsedJson, schemaTypeSet);
    } catch {
      invalidJsonLdCount++;
    }
  });
  const schema: SchemaSummary = {
    jsonLdBlockCount,
    validJsonLdCount,
    invalidJsonLdCount,
    detectedTypes: Array.from(schemaTypeSet).slice(0, 12),
    hasMicrodata: $('[itemtype]').length > 0,
  };

  // Links collection (before stripping scripts/styles for text extraction)
  let totalLinks = 0;
  let internalLinks = 0;
  let externalLinks = 0;
  let emptyAnchor = 0;
  let genericAnchor = 0;
  const seenLinkUrls = new Set<string>();
  const internalCandidates: Array<{ url: string; anchorText: string; type: 'internal' }> = [];
  const externalCandidates: Array<{ url: string; anchorText: string; type: 'external' }> = [];

  $('a[href]').each((_, el) => {
    const rawHref = ($(el).attr('href') || '').trim();
    if (!rawHref || rawHref.startsWith('#') || /^(mailto:|tel:|javascript:|data:)/i.test(rawHref)) {
      return;
    }
    let resolved: URL;
    try {
      resolved = new URL(rawHref, fetched.finalUrl);
    } catch {
      return;
    }
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return;

    totalLinks++;
    resolved.hash = '';
    const text = $(el).text().replace(/\s+/g, ' ').trim();
    const imgAlt = $(el).find('img[alt]').attr('alt')?.trim() || '';
    const ariaLabel = $(el).attr('aria-label')?.trim() || '';
    const accessibleLabel = text || imgAlt || ariaLabel;

    if (!accessibleLabel) {
      emptyAnchor++;
    } else if (GENERIC_ANCHOR_TEXTS.has(accessibleLabel.toLowerCase())) {
      genericAnchor++;
    }

    const isInternal = resolved.hostname === finalParsed.hostname;
    if (isInternal) {
      internalLinks++;
    } else {
      externalLinks++;
    }

    const norm = resolved.toString();
    if (!seenLinkUrls.has(norm) && norm !== fetched.finalUrl) {
      seenLinkUrls.add(norm);
      if (isInternal && internalCandidates.length < 9) {
        internalCandidates.push({
          url: norm,
          anchorText: accessibleLabel.slice(0, 60) || '(no anchor text)',
          type: 'internal',
        });
      } else if (!isInternal && externalCandidates.length < 5) {
        externalCandidates.push({
          url: norm,
          anchorText: accessibleLabel.slice(0, 60) || '(no anchor text)',
          type: 'external',
        });
      }
    }
  });

  // Visible text extraction (clone body to avoid mutating anything needed)
  const $clean = cheerio.load(html);
  $clean('script, style, noscript, svg, iframe, template').remove();
  const visibleText = $clean('body').text().replace(/\s+/g, ' ').trim();
  const words = visibleText ? visibleText.split(/\s+/).filter((w) => /[a-zA-Z0-9]/.test(w)) : [];
  const wordCount = words.length;
  const readingTimeMinutes = Math.max(1, Math.round(wordCount / 220));
  const textToHtmlRatio = byteLength > 0 ? Math.min(100, (visibleText.length / byteLength) * 100) : 0;
  const paragraphCount = $('p').length;

  // Fetch robots.txt, check sampled links in parallel
  const linkSamplePool = [...internalCandidates.slice(0, 8), ...externalCandidates.slice(0, 4)];
  const [robots, sampledChecks] = await Promise.all([
    fetchRobotsTxt(origin),
    checkSampledLinks(linkSamplePool),
  ]);

  // Fetch sitemap (preferring any declared in robots.txt)
  const sitemap = await fetchSitemap(origin, robots.sitemapUrls);

  const snapshot: PageSnapshot = {
    requestedUrl: parsedUrl.toString(),
    finalUrl: fetched.finalUrl,
    hostname: finalParsed.hostname,
    fetchedAt: new Date().toISOString(),
    httpStatus: fetched.response.status,
    contentType,
    isHttps: finalParsed.protocol === 'https:',
    redirectCount: fetched.redirectCount,
    responseTimeMs: fetched.elapsedMs,
    htmlSizeBytes: byteLength,
    compression: fetched.response.headers.get('content-encoding'),
    title,
    titleLength: title.length,
    metaDescription,
    metaDescriptionLength: metaDescription.length,
    canonicalUrl,
    robotsMeta,
    hasViewportMeta,
    htmlLang,
    hasFavicon,
    openGraph,
    twitterCard,
    headings,
    images: {
      total: totalImages,
      missingAlt,
      emptyAlt,
      withLazyLoading,
      withDimensions,
    },
    content: {
      wordCount,
      readingTimeMinutes,
      textToHtmlRatio: Number(textToHtmlRatio.toFixed(1)),
      paragraphCount,
    },
    links: {
      total: totalLinks,
      internal: internalLinks,
      external: externalLinks,
      emptyAnchor,
      genericAnchor,
      sampledChecks,
    },
    scriptsAndStyles: {
      externalScripts,
      renderBlockingScripts,
      inlineScripts,
      stylesheets,
    },
    securityHeaders: {
      strictTransportSecurity: Boolean(fetched.response.headers.get('strict-transport-security')),
      xContentTypeOptions: Boolean(fetched.response.headers.get('x-content-type-options')),
      contentSecurityPolicy: Boolean(fetched.response.headers.get('content-security-policy')),
      xFrameOptions: Boolean(fetched.response.headers.get('x-frame-options')),
    },
    schema,
    robots,
    sitemap,
  };

  const checks = buildChecks(snapshot);
  const scored = calculateScores(checks);

  const report: AuditReport = {
    id: crypto.randomUUID(),
    overallScore: scored.overallScore,
    overallGrade: scored.overallGrade,
    scoreExplanation: scored.scoreExplanation,
    categoryScores: scored.categoryScores,
    checks,
    totals: scored.totals,
    snapshot,
    aiReport: null,
    aiError: null,
  };

  const pageExcerpt = visibleText.slice(0, 4200);
  return { report, pageExcerpt };
}
