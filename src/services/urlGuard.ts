/**
 * Validation for user-supplied target URLs, shared by both fetch proxies:
 * the production Cloudflare Pages Function (`functions/api/fetch.ts`) and the
 * Vite dev middleware (`vite.config.ts`).
 *
 * It lives here as one module on purpose. The two proxies previously carried
 * separate copies of this logic and had already drifted — the dev proxy had no
 * checks at all — so a URL rejected in production was fetched in development.
 */

/**
 * Hostnames that must never be fetched: an attacker-supplied URL pointing at
 * private space turns this proxy into an SSRF gadget against whatever the
 * runtime can reach.
 */
const BLOCKED_HOST_PATTERNS = [
  /^10\./, // RFC1918
  /^172\.(1[6-9]|2\d|3[01])\./, // RFC1918
  /^192\.168\./, // RFC1918
  /^127\./, // IPv4 loopback
  /^0\./, // "this network"
  /^169\.254\./, // link-local, incl. cloud metadata at 169.254.169.254
  /^\[?::1\]?$/, // IPv6 loopback
  /^\[?[fF][cCdD][0-9a-fA-F]{2}:/, // IPv6 unique-local (fc00::/7)
  /^\[?[fF][eE][89abAB][0-9a-fA-F]:/, // IPv6 link-local (fe80::/10)
  /^localhost$/i,
  /\.localhost$/i,
  /\.internal$/i,
  /\.local$/i,
];

export interface GuardFailure {
  ok: false;
  status: number;
  message: string;
}

export interface GuardSuccess {
  ok: true;
  url: URL;
}

export type GuardResult = GuardSuccess | GuardFailure;

/**
 * True when the hostname points somewhere a public proxy must not reach.
 *
 * The hostname is normalised first. A single trailing dot is the DNS root
 * ("localhost." is the fully-qualified form of "localhost" and resolves to the
 * same address), so without stripping it every name-based pattern below is
 * bypassed by appending one character. Node already normalises the IPv4 form,
 * so this only affects the name patterns.
 */
export function isBlockedHost(hostname: string): boolean {
  const normalised = hostname.replace(/\.$/, '').toLowerCase();
  return BLOCKED_HOST_PATTERNS.some((p) => p.test(normalised));
}

/**
 * Validate a raw target URL. Returns the parsed URL, or the exact status and
 * message the proxy should respond with.
 */
export function validateTarget(targetUrl: string | null): GuardResult {
  if (!targetUrl) {
    return { ok: false, status: 400, message: 'Missing "url" parameter' };
  }

  let parsed: URL;
  try {
    parsed = new URL(targetUrl);
  } catch {
    return { ok: false, status: 400, message: 'Invalid URL' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return {
      ok: false,
      status: 400,
      message: 'Only HTTP/HTTPS URLs are allowed',
    };
  }

  if (isBlockedHost(parsed.hostname)) {
    return {
      ok: false,
      status: 400,
      message: 'Private/local URLs are not allowed',
    };
  }

  return { ok: true, url: parsed };
}

/**
 * The response must be HTML — the parser only understands markup, and this
 * stops the proxy relaying arbitrary binary content.
 */
export function isHtmlContentType(contentType: string | null): boolean {
  const value = contentType ?? '';
  return value.includes('text/html') || value.includes('xhtml');
}
