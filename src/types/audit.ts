export type AuditStatus = 'pass' | 'warning' | 'fail' | 'not_measured';

export type AuditCategoryId =
  | 'on_page'
  | 'technical'
  | 'content_accessibility'
  | 'structured_performance';

export type TechnicalChecklistArea =
  | 'HTTPS'
  | 'robots.txt'
  | 'Sitemap'
  | 'Meta Tags'
  | 'Headings'
  | 'Alt Text'
  | 'Broken Links'
  | 'Schema'
  | 'Speed';

export interface AuditCheck {
  id: string;
  title: string;
  category: AuditCategoryId;
  checklistArea: TechnicalChecklistArea;
  status: AuditStatus;
  measuredValue: string;
  target: string;
  impact: 'High' | 'Medium' | 'Low';
  explanation: string;
  howToFix: string;
  weight: number;
  earnedPoints: number;
  dataSource: 'Measured' | 'Not measured';
}

export interface CategoryScore {
  id: AuditCategoryId;
  label: string;
  shortLabel: string;
  description: string;
  score: number | null; // null only if 0 measurable checks
  weightPercent: number;
  passCount: number;
  warningCount: number;
  failCount: number;
  notMeasuredCount: number;
  measuredCount: number;
}

export interface SampledLinkResult {
  url: string;
  anchorText: string;
  type: 'internal' | 'external';
  statusCode: number | null;
  outcome: 'ok' | 'broken' | 'redirect' | 'blocked_or_unreachable' | 'timeout';
  note: string;
}

export interface HeadingBreakdown {
  h1: string[];
  h2: string[];
  h3Count: number;
  h4Count: number;
  h5Count: number;
  h6Count: number;
  skippedLevels: string[];
}

export interface SchemaSummary {
  jsonLdBlockCount: number;
  validJsonLdCount: number;
  invalidJsonLdCount: number;
  detectedTypes: string[];
  hasMicrodata: boolean;
}

export interface RobotsSummary {
  url: string;
  reachable: boolean;
  statusCode: number | null;
  blocksAllCrawlers: boolean;
  sitemapUrls: string[];
  note: string;
}

export interface SitemapSummary {
  url: string | null;
  reachable: boolean;
  statusCode: number | null;
  isValidXml: boolean;
  entryCount: number;
  kind: 'urlset' | 'sitemapindex' | 'unknown';
  note: string;
}

export interface PageSnapshot {
  requestedUrl: string;
  finalUrl: string;
  hostname: string;
  fetchedAt: string;
  httpStatus: number;
  contentType: string;
  isHttps: boolean;
  redirectCount: number;
  responseTimeMs: number;
  htmlSizeBytes: number;
  compression: string | null;
  title: string;
  titleLength: number;
  metaDescription: string;
  metaDescriptionLength: number;
  canonicalUrl: string;
  robotsMeta: string;
  hasViewportMeta: boolean;
  htmlLang: string;
  hasFavicon: boolean;
  openGraph: {
    title: string;
    description: string;
    image: string;
    type: string;
  };
  twitterCard: string;
  headings: HeadingBreakdown;
  images: {
    total: number;
    missingAlt: number;
    emptyAlt: number;
    withLazyLoading: number;
    withDimensions: number;
  };
  content: {
    wordCount: number;
    readingTimeMinutes: number;
    textToHtmlRatio: number;
    paragraphCount: number;
  };
  links: {
    total: number;
    internal: number;
    external: number;
    emptyAnchor: number;
    genericAnchor: number;
    sampledChecks: SampledLinkResult[];
  };
  scriptsAndStyles: {
    externalScripts: number;
    renderBlockingScripts: number;
    inlineScripts: number;
    stylesheets: number;
  };
  securityHeaders: {
    strictTransportSecurity: boolean;
    xContentTypeOptions: boolean;
    contentSecurityPolicy: boolean;
    xFrameOptions: boolean;
  };
  schema: SchemaSummary;
  robots: RobotsSummary;
  sitemap: SitemapSummary;
}

export interface ContentRecommendation {
  title: string;
  priority: 'High' | 'Medium' | 'Low';
  rationale: string;
  action: string;
}

export interface BlogIdea {
  number: number;
  title: string;
  targetKeyword: string;
  searchIntent: 'Informational' | 'Commercial' | 'Transactional' | 'Navigational';
  format: string;
  angle: string;
}

export interface KeywordSuggestion {
  keyword: string;
  intent: 'Informational' | 'Commercial' | 'Transactional' | 'Navigational';
  difficultyEstimate: 'Low' | 'Medium' | 'High';
  volumeBandEstimate: string;
  priority: 'High' | 'Medium' | 'Low';
  recommendedPlacement: string;
  dataLabel: 'AI estimate';
}

export interface AiSearchPlatformTip {
  platform: 'Google AI Overviews' | 'ChatGPT' | 'Gemini' | 'Perplexity';
  readinessNote: string;
  priority: 'High' | 'Medium' | 'Low';
  recommendations: string[];
  citationExample: string;
}

export interface PriorityActionItem {
  rank: number;
  title: string;
  category: string;
  impact: 'High' | 'Medium' | 'Low';
  effort: 'Low' | 'Medium' | 'High';
  owner: string;
  steps: string;
  expectedOutcome: string;
}

export interface GeminiStrategyReport {
  executiveSummary: string;
  contentRecommendations: ContentRecommendation[];
  blogIdeas: BlogIdea[];
  keywordSuggestions: KeywordSuggestion[];
  aiSearchTips: AiSearchPlatformTip[];
  priorityActionPlan: PriorityActionItem[];
  generatedAt: string;
  model: string;
}

export interface AuditReport {
  id: string;
  overallScore: number;
  overallGrade: string;
  scoreExplanation: string;
  categoryScores: CategoryScore[];
  checks: AuditCheck[];
  totals: {
    totalChecks: number;
    measuredChecks: number;
    pass: number;
    warning: number;
    fail: number;
    notMeasured: number;
  };
  snapshot: PageSnapshot;
  aiReport: GeminiStrategyReport | null;
  aiError: string | null;
}

export type ActiveSection =
  | 'overview'
  | 'seo-audit'
  | 'technical'
  | 'content'
  | 'keywords'
  | 'ai-search'
  | 'action-plan';
