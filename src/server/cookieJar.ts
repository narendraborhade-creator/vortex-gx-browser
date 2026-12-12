export interface StoredCookie {
  name: string;
  value: string;
  domain: string;
  hostOnly: boolean;
  path: string;
  secure: boolean;
  expiresAt: number | null;
}

interface SessionBucket {
  cookies: Map<string, StoredCookie>;
  lastAccessedAt: number;
}

const MAX_SESSIONS = 100;
const MAX_COOKIES_PER_SESSION = 60;
const SESSION_TTL_MS = 30 * 60 * 1000; // 30 minutes
const SESSION_ID_RE = /^[a-zA-Z0-9_-]{8,64}$/;

export function isValidSessionId(raw: unknown): raw is string {
  return typeof raw === 'string' && SESSION_ID_RE.test(raw);
}

export function parseSetCookieHeader(
  header: string,
  requestUrl: URL,
  now = Date.now()
): StoredCookie | null {
  const parts = header.split(';').map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return null;

  const eqIdx = parts[0].indexOf('=');
  if (eqIdx <= 0) return null;
  const name = parts[0].slice(0, eqIdx).trim();
  const value = parts[0].slice(eqIdx + 1).trim();
  if (!name || name.length > 128 || value.length > 4096) return null;

  const reqHost = requestUrl.hostname.toLowerCase();
  let domain = reqHost;
  let hostOnly = true;
  let path = '/';
  let secure = false;
  let expiresAt: number | null = null;

  for (let i = 1; i < parts.length; i += 1) {
    const attr = parts[i];
    const sep = attr.indexOf('=');
    const key = (sep === -1 ? attr : attr.slice(0, sep)).trim().toLowerCase();
    const val = sep === -1 ? '' : attr.slice(sep + 1).trim();

    if (key === 'domain' && val) {
      const cleaned = val.replace(/^\.+/, '').toLowerCase();
      // Only accept domain attribute if request host matches or is a subdomain of it
      if (cleaned && (reqHost === cleaned || reqHost.endsWith(`.${cleaned}`))) {
        domain = cleaned;
        hostOnly = false;
      } else {
        return null; // Reject cross-domain cookie planting
      }
    } else if (key === 'path' && val.startsWith('/')) {
      path = val;
    } else if (key === 'secure') {
      secure = true;
    } else if (key === 'max-age') {
      const secs = Number(val);
      if (Number.isFinite(secs)) {
        expiresAt = secs <= 0 ? 0 : now + secs * 1000;
      }
    } else if (key === 'expires' && expiresAt === null) {
      const parsedDate = Date.parse(val);
      if (!Number.isNaN(parsedDate)) {
        expiresAt = parsedDate;
      }
    }
  }

  return { name, value, domain, hostOnly, path, secure, expiresAt };
}

export function domainMatches(requestHost: string, cookie: StoredCookie): boolean {
  const host = requestHost.toLowerCase();
  if (cookie.hostOnly) {
    return host === cookie.domain;
  }
  return host === cookie.domain || host.endsWith(`.${cookie.domain}`);
}

export function pathMatches(requestPath: string, cookiePath: string): boolean {
  if (cookiePath === '/') return true;
  if (requestPath === cookiePath) return true;
  const prefix = cookiePath.endsWith('/') ? cookiePath : `${cookiePath}/`;
  return requestPath.startsWith(prefix);
}

export class ScopedCookieJar {
  private sessions = new Map<string, SessionBucket>();

  private prune(now = Date.now()): void {
    for (const [id, bucket] of this.sessions.entries()) {
      if (now - bucket.lastAccessedAt > SESSION_TTL_MS) {
        this.sessions.delete(id);
      }
    }
    while (this.sessions.size > MAX_SESSIONS) {
      const oldestKey = this.sessions.keys().next().value;
      if (!oldestKey) break;
      this.sessions.delete(oldestKey);
    }
  }

  storeFromHeaders(sessionId: string, setCookieHeaders: string[], requestUrl: URL, now = Date.now()): void {
    if (!isValidSessionId(sessionId) || setCookieHeaders.length === 0) return;
    this.prune(now);

    let bucket = this.sessions.get(sessionId);
    if (!bucket) {
      bucket = { cookies: new Map(), lastAccessedAt: now };
      this.sessions.set(sessionId, bucket);
    }
    bucket.lastAccessedAt = now;

    for (const raw of setCookieHeaders) {
      const parsed = parseSetCookieHeader(raw, requestUrl, now);
      if (!parsed) continue;
      const key = `${parsed.domain}|${parsed.path}|${parsed.name}`;
      if (parsed.expiresAt !== null && parsed.expiresAt <= now) {
        bucket.cookies.delete(key);
        continue;
      }
      if (!bucket.cookies.has(key) && bucket.cookies.size >= MAX_COOKIES_PER_SESSION) {
        const oldestCookie = bucket.cookies.keys().next().value;
        if (oldestCookie) bucket.cookies.delete(oldestCookie);
      }
      bucket.cookies.set(key, parsed);
    }
  }

  getCookieHeader(sessionId: string, requestUrl: URL, now = Date.now()): string {
    if (!isValidSessionId(sessionId)) return '';
    const bucket = this.sessions.get(sessionId);
    if (!bucket) return '';
    if (now - bucket.lastAccessedAt > SESSION_TTL_MS) {
      this.sessions.delete(sessionId);
      return '';
    }
    bucket.lastAccessedAt = now;

    const isHttps = requestUrl.protocol === 'https:';
    const reqHost = requestUrl.hostname.toLowerCase();
    const reqPath = requestUrl.pathname || '/';
    const matched: string[] = [];

    for (const [key, cookie] of bucket.cookies.entries()) {
      if (cookie.expiresAt !== null && cookie.expiresAt <= now) {
        bucket.cookies.delete(key);
        continue;
      }
      if (cookie.secure && !isHttps) continue;
      if (!domainMatches(reqHost, cookie)) continue;
      if (!pathMatches(reqPath, cookie.path)) continue;
      matched.push(`${cookie.name}=${cookie.value}`);
    }

    return matched.join('; ');
  }

  clearSession(sessionId: string): void {
    if (!isValidSessionId(sessionId)) return;
    this.sessions.delete(sessionId);
  }
}
