import dns from 'node:dns/promises';
import net from 'node:net';

export class UrlValidationError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, statusCode = 400, code = 'INVALID_URL') {
    super(message);
    this.name = 'UrlValidationError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

const BLOCKED_HOSTNAME_SUFFIXES = [
  '.localhost',
  '.local',
  '.localdomain',
  '.internal',
  '.home.arpa',
  '.lan',
  '.corp',
];

const BLOCKED_EXACT_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata.goog',
  'metadata',
]);

function ipv4ToInt(ip: string): number {
  const parts = ip.split('.').map((p) => Number(p));
  return (((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3]) >>> 0;
}

function isPrivateOrReservedIpv4(ip: string): boolean {
  if (net.isIPv4(ip) === false) return true;
  const addr = ipv4ToInt(ip);
  const ranges: Array<[string, number]> = [
    ['0.0.0.0', 8],       // Current network
    ['10.0.0.0', 8],      // Private RFC 1918
    ['100.64.0.0', 10],   // Carrier-grade NAT RFC 6598
    ['127.0.0.0', 8],     // Loopback
    ['169.254.0.0', 16],  // Link-local / cloud metadata
    ['172.16.0.0', 12],   // Private RFC 1918
    ['192.0.0.0', 24],    // IETF protocol assignments
    ['192.0.2.0', 24],    // TEST-NET-1
    ['192.88.99.0', 24],  // 6to4 relay anycast
    ['192.168.0.0', 16],  // Private RFC 1918
    ['198.18.0.0', 15],   // Benchmarking
    ['198.51.100.0', 24], // TEST-NET-2
    ['203.0.113.0', 24],  // TEST-NET-3
    ['224.0.0.0', 4],     // Multicast
    ['240.0.0.0', 4],     // Reserved / broadcast
  ];

  for (const [base, prefix] of ranges) {
    const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
    if ((addr & mask) === (ipv4ToInt(base) & mask)) {
      return true;
    }
  }
  return false;
}

function expandIpv6(ip: string): string[] | null {
  const clean = ip.toLowerCase().split('%')[0];
  // Handle IPv4-mapped suffix like ::ffff:127.0.0.1
  const lastColon = clean.lastIndexOf(':');
  let work = clean;
  if (clean.includes('.') && lastColon !== -1) {
    const v4Part = clean.slice(lastColon + 1);
    if (!net.isIPv4(v4Part)) return null;
    const nums = v4Part.split('.').map(Number);
    const hex1 = ((nums[0] << 8) | nums[1]).toString(16);
    const hex2 = ((nums[2] << 8) | nums[3]).toString(16);
    work = `${clean.slice(0, lastColon)}:${hex1}:${hex2}`;
  }

  const sides = work.split('::');
  if (sides.length > 2) return null;
  const left = sides[0] ? sides[0].split(':') : [];
  const right = sides.length === 2 && sides[1] ? sides[1].split(':') : [];
  const missing = 8 - (left.length + right.length);
  if (sides.length === 2 && missing < 0) return null;
  if (sides.length === 1 && left.length !== 8) return null;

  const full =
    sides.length === 2
      ? [...left, ...Array<string>(missing).fill('0'), ...right]
      : left;
  return full.map((g) => g.padStart(4, '0'));
}

function isPrivateOrReservedIpv6(ip: string): boolean {
  const groups = expandIpv6(ip);
  if (!groups) return true;

  const hex = groups.join('');
  // Unspecified ::
  if (hex === '00000000000000000000000000000000') return true;
  // Loopback ::1
  if (hex === '00000000000000000000000000000001') return true;

  const g0 = parseInt(groups[0], 16);
  const g1 = parseInt(groups[1], 16);

  // IPv4-mapped ::ffff:0:0/96 or IPv4-compatible ::/96
  const first96 = groups.slice(0, 6).join('');
  if (
    first96 === '00000000000000000000ffff' ||
    first96 === '000000000000000000000000'
  ) {
    const hi = parseInt(groups[6], 16);
    const lo = parseInt(groups[7], 16);
    const mappedV4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
    return isPrivateOrReservedIpv4(mappedV4);
  }

  // Unique local addresses fc00::/7
  if ((g0 & 0xfe00) === 0xfc00) return true;
  // Link-local fe80::/10
  if ((g0 & 0xffc0) === 0xfe80) return true;
  // Site-local deprecated fec0::/10
  if ((g0 & 0xffc0) === 0xfec0) return true;
  // Multicast ff00::/8
  if ((g0 & 0xff00) === 0xff00) return true;
  // Documentation 2001:db8::/32
  if (g0 === 0x2001 && g1 === 0x0db8) return true;
  // 6to4 2002::/16 containing private IPv4
  if (g0 === 0x2002) {
    const hi = parseInt(groups[1], 16);
    const lo = parseInt(groups[2], 16);
    const embeddedV4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
    if (isPrivateOrReservedIpv4(embeddedV4)) return true;
  }

  return false;
}

export function isBlockedIp(ip: string): boolean {
  const clean = ip.replace(/^\[|\]$/g, '').trim();
  const version = net.isIP(clean);
  if (version === 4) return isPrivateOrReservedIpv4(clean);
  if (version === 6) return isPrivateOrReservedIpv6(clean);
  return true;
}

function looksLikeNumericOrObfuscatedHost(hostname: string): boolean {
  // Block single-integer decimal IPv4 (e.g. 2130706433), hex (0x7f000001), or octal dotted forms
  if (/^\d+$/.test(hostname)) return true;
  if (/^0x[0-9a-f]+$/i.test(hostname)) return true;
  const parts = hostname.split('.');
  if (parts.length <= 4 && parts.every((p) => /^0x[0-9a-f]+$/i.test(p) || /^\d+$/.test(p))) {
    // Reject non-canonical IPv4 like 0177.0.0.1 or 127.1
    if (parts.length !== 4) return true;
    if (parts.some((p) => p.length > 1 && p.startsWith('0'))) return true;
  }
  return false;
}

export function normalizeAndParseUrl(rawInput: string): URL {
  if (typeof rawInput !== 'string') {
    throw new UrlValidationError('Please enter a valid website URL.', 400, 'MISSING_URL');
  }
  let trimmed = rawInput.trim();
  if (!trimmed) {
    throw new UrlValidationError('Please enter a website URL to audit.', 400, 'EMPTY_URL');
  }
  if (trimmed.length > 2048) {
    throw new UrlValidationError('That URL is too long. Please enter a URL under 2,048 characters.', 400, 'URL_TOO_LONG');
  }

  // If user omitted protocol, prepend https:// (unless they wrote another scheme like ftp:// or javascript:)
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)) {
    if (/^(javascript|data|file|ftp|vbscript|mailto):/i.test(trimmed)) {
      throw new UrlValidationError(
        'Only public http:// and https:// website URLs can be audited.',
        400,
        'UNSUPPORTED_SCHEME'
      );
    }
    trimmed = `https://${trimmed}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new UrlValidationError(
      'That does not look like a valid URL. Try something like https://example.com.',
      400,
      'MALFORMED_URL'
    );
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new UrlValidationError(
      'Only public http:// and https:// website URLs are supported.',
      400,
      'UNSUPPORTED_SCHEME'
    );
  }

  if (parsed.username || parsed.password) {
    throw new UrlValidationError(
      'URLs containing embedded usernames or passwords are not permitted.',
      400,
      'CREDENTIALS_NOT_ALLOWED'
    );
  }

  const hostname = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (!hostname) {
    throw new UrlValidationError('The URL is missing a domain name.', 400, 'MISSING_HOSTNAME');
  }

  if (
    BLOCKED_EXACT_HOSTNAMES.has(hostname) ||
    BLOCKED_HOSTNAME_SUFFIXES.some((suffix) => hostname.endsWith(suffix))
  ) {
    throw new UrlValidationError(
      'Localhost and internal hostnames are blocked for security. Please enter a public website URL.',
      400,
      'BLOCKED_PRIVATE_HOST'
    );
  }

  const bareHost = hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(bareHost) !== 0) {
    if (isBlockedIp(bareHost)) {
      throw new UrlValidationError(
        'Private, loopback, and reserved IP addresses are blocked for security. Please enter a public website URL.',
        400,
        'BLOCKED_PRIVATE_IP'
      );
    }
  } else {
    if (looksLikeNumericOrObfuscatedHost(hostname)) {
      throw new UrlValidationError(
        'Numeric or non-standard IP host formats are blocked. Please enter a standard public domain name.',
        400,
        'BLOCKED_OBFUSCATED_IP'
      );
    }
    if (!hostname.includes('.')) {
      throw new UrlValidationError(
        'Single-label internal hostnames are blocked. Please enter a full public domain name like example.com.',
        400,
        'INVALID_DOMAIN'
      );
    }
  }

  parsed.hash = '';
  return parsed;
}

export async function assertPublicDestination(url: URL): Promise<void> {
  const hostname = url.hostname.toLowerCase().replace(/\.$/, '');
  if (
    BLOCKED_EXACT_HOSTNAMES.has(hostname) ||
    BLOCKED_HOSTNAME_SUFFIXES.some((suffix) => hostname.endsWith(suffix))
  ) {
    throw new UrlValidationError(
      'Localhost and internal network addresses are blocked for security.',
      400,
      'BLOCKED_PRIVATE_HOST'
    );
  }

  const bareHost = hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(bareHost) !== 0) {
    if (isBlockedIp(bareHost)) {
      throw new UrlValidationError(
        'Private, loopback, and reserved IP addresses are blocked for security.',
        400,
        'BLOCKED_PRIVATE_IP'
      );
    }
    return;
  }

  let records: Array<{ address: string; family: number }>;
  try {
    records = await dns.lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new UrlValidationError(
      `Could not resolve domain "${hostname}". Please double-check the spelling and confirm the site is publicly accessible.`,
      422,
      'DNS_RESOLUTION_FAILED'
    );
  }

  if (!records || records.length === 0) {
    throw new UrlValidationError(
      `Domain "${hostname}" did not return any IP addresses.`,
      422,
      'DNS_EMPTY'
    );
  }

  for (const record of records) {
    if (isBlockedIp(record.address)) {
      throw new UrlValidationError(
        `Access to "${hostname}" was blocked because it resolves to a private or reserved network address.`,
        400,
        'BLOCKED_PRIVATE_RESOLUTION'
      );
    }
  }
}

export interface SafeFetchOptions {
  method?: 'GET' | 'HEAD';
  timeoutMs?: number;
  maxRedirects?: number;
  maxBytes?: number;
  accept?: string;
}

export interface SafeFetchResult {
  response: Response;
  finalUrl: string;
  redirectCount: number;
  elapsedMs: number;
}

const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (compatible; SiteScoreAuditBot/1.0; +https://sitescore.local)';

export async function safeFetch(
  initialUrl: URL,
  options: SafeFetchOptions = {}
): Promise<SafeFetchResult> {
  const {
    method = 'GET',
    timeoutMs = 10000,
    maxRedirects = 5,
    accept = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  } = options;

  let currentUrl = initialUrl;
  let redirectCount = 0;
  const startAll = performance.now();

  while (true) {
    await assertPublicDestination(currentUrl);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    let response: Response;
    try {
      response = await fetch(currentUrl.toString(), {
        method,
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': DEFAULT_USER_AGENT,
          Accept: accept,
          'Accept-Language': 'en-US,en;q=0.9',
        },
      });
    } catch (err: unknown) {
      clearTimeout(timer);
      const isAbort =
        err instanceof Error && (err.name === 'AbortError' || err.message.includes('aborted'));
      if (isAbort) {
        throw new UrlValidationError(
          `The request to "${currentUrl.hostname}" timed out after ${Math.round(timeoutMs / 1000)} seconds.`,
          504,
          'TIMEOUT'
        );
      }
      const message = err instanceof Error ? err.message : 'Network error';
      if (/certificate|ssl|tls/i.test(message)) {
        throw new UrlValidationError(
          `SSL/TLS connection failed for "${currentUrl.hostname}". Verify the site has a valid certificate.`,
          502,
          'TLS_ERROR'
        );
      }
      throw new UrlValidationError(
        `Could not connect to "${currentUrl.hostname}". The server may be offline or blocking automated requests.`,
        502,
        'FETCH_FAILED'
      );
    } finally {
      clearTimeout(timer);
    }

    if (
      [301, 302, 303, 307, 308].includes(response.status) &&
      response.headers.get('location')
    ) {
      // Cancel unread redirect body
      await response.body?.cancel().catch(() => {});
      if (redirectCount >= maxRedirects) {
        throw new UrlValidationError(
          `Too many redirects (more than ${maxRedirects}) while loading "${initialUrl.hostname}".`,
          502,
          'TOO_MANY_REDIRECTS'
        );
      }
      const location = response.headers.get('location')!;
      let nextUrl: URL;
      try {
        nextUrl = new URL(location, currentUrl);
      } catch {
        throw new UrlValidationError(
          'The website returned an invalid redirect location.',
          502,
          'INVALID_REDIRECT'
        );
      }
      // Validate scheme, host, and private IP rules for every redirect hop
      currentUrl = normalizeAndParseUrl(nextUrl.toString());
      redirectCount += 1;
      continue;
    }

    return {
      response,
      finalUrl: currentUrl.toString(),
      redirectCount,
      elapsedMs: Math.round(performance.now() - startAll),
    };
  }
}

export async function readBodyWithLimit(
  response: Response,
  maxBytes = 2 * 1024 * 1024
): Promise<{ text: string; byteLength: number; truncated: boolean }> {
  if (!response.body) {
    return { text: '', byteLength: 0, truncated: false };
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  let truncated = false;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      if (totalBytes + value.byteLength > maxBytes) {
        const remaining = maxBytes - totalBytes;
        if (remaining > 0) {
          chunks.push(value.subarray(0, remaining));
          totalBytes += remaining;
        }
        truncated = true;
        await reader.cancel().catch(() => {});
        break;
      }
      chunks.push(value);
      totalBytes += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  const decoder = new TextDecoder('utf-8', { fatal: false });
  return {
    text: decoder.decode(combined),
    byteLength: totalBytes,
    truncated,
  };
}
