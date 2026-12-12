import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type { ReaderArticle, VpnState } from '../types/browser';
import { extractHostname, isSafeHttpUrl } from '../utils/browserEngine';
import { doesEntryMatchUrl } from '../utils/passwordVault';

export interface AutofillPayload {
  id: number;
  domain: string;
  username: string;
  password: string;
}

interface WebViewportProps {
  url: string;
  sessionId: string;
  readerMode: boolean;
  blockTrackers: boolean;
  vpn: VpnState;
  zoomPercent: number;
  reloadToken: number;
  autofillRequest?: AutofillPayload | null;
  onAutofillResult?: (filled: boolean) => void;
  onNavigateFromPage: (url: string) => void;
  onOpenInNewTab: (url: string) => void;
  onSearchSite: (query: string) => void;
  onPageTitleUpdate: (title: string) => void;
  onLoadComplete: (metrics: { blockedTrackers: number; bytes: number }) => void;
  onEnterReaderMode: () => void;
  onExitReaderMode: () => void;
}

interface SiteNotice {
  kind: 'blocked' | 'post-error';
  message: string;
  targetUrl: string;
}

export function WebViewport({
  url,
  sessionId,
  readerMode,
  blockTrackers,
  vpn,
  zoomPercent,
  reloadToken,
  autofillRequest,
  onAutofillResult,
  onNavigateFromPage,
  onOpenInNewTab,
  onSearchSite,
  onPageTitleUpdate,
  onLoadComplete,
  onEnterReaderMode,
  onExitReaderMode,
}: WebViewportProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [iframeLoading, setIframeLoading] = useState(true);
  const [compatMode, setCompatMode] = useState(false);
  const [siteNotice, setSiteNotice] = useState<SiteNotice | null>(null);
  const [postHtml, setPostHtml] = useState<string | null>(null);
  const [postSeq, setPostSeq] = useState(0);
  const [readerLoading, setReaderLoading] = useState(false);
  const [readerError, setReaderError] = useState<string | null>(null);
  const [article, setArticle] = useState<ReaderArticle | null>(null);

  const currentHost = useMemo(() => extractHostname(url) || 'website', [url]);

  // Reset per-URL compatibility mode, POST result, and notice whenever the URL changes
  useEffect(() => {
    setCompatMode(false);
    setSiteNotice(null);
    setPostHtml(null);
  }, [url]);

  const proxySrc = useMemo(() => {
    const params = new URLSearchParams();
    params.set('url', url);
    params.set('sessionId', sessionId);
    params.set('blockTrackers', String(compatMode ? false : blockTrackers));
    params.set('vpnEnabled', String(vpn.enabled));
    params.set('vpnRegion', vpn.regionId);
    if (compatMode) params.set('compat', '1');
    params.set('_r', String(reloadToken));
    return `/api/proxy?${params.toString()}`;
  }, [url, sessionId, blockTrackers, vpn.enabled, vpn.regionId, compatMode, reloadToken]);

  useEffect(() => {
    setPostHtml(null);
    setIframeLoading(true);
  }, [proxySrc]);

  // Send explicit user-triggered Password Manager autofill strictly when domain matches active page
  useEffect(() => {
    if (!autofillRequest || !iframeRef.current?.contentWindow) return;
    if (!doesEntryMatchUrl({ domain: autofillRequest.domain }, url)) return;
    try {
      iframeRef.current.contentWindow.postMessage(
        {
          type: 'vortex:autofill',
          domain: autofillRequest.domain,
          username: autofillRequest.username,
          password: autofillRequest.password,
        },
        '*'
      );
    } catch {
      // ignore iframe messaging failures
    }
  }, [autofillRequest, url]);

  const submitNativePostForm = useCallback(
    async (targetUrl: string, fields: Array<[string, string]>) => {
      setIframeLoading(true);
      setSiteNotice(null);
      try {
        const response = await fetch('/api/proxy', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: targetUrl,
            fields,
            sessionId,
            compat: compatMode,
            blockTrackers: compatMode ? false : blockTrackers,
            vpnEnabled: vpn.enabled,
            vpnRegion: vpn.regionId,
          }),
        });
        const html = await response.text();
        const encodedTitle = response.headers.get('X-Vortex-Title');
        if (encodedTitle) {
          try {
            const decodedTitle = decodeURIComponent(encodedTitle).trim();
            if (decodedTitle) onPageTitleUpdate(decodedTitle);
          } catch {
            // ignore malformed title header
          }
        }
        const bytesHeader = Number(response.headers.get('X-Vortex-Bytes') || html.length);
        const blockedHeader = Number(response.headers.get('X-Vortex-Trackers-Blocked') || 0);
        setPostSeq((n) => n + 1);
        setPostHtml(html);
        onLoadComplete({
          blockedTrackers: Number.isFinite(blockedHeader) ? blockedHeader : 0,
          bytes: Number.isFinite(bytesHeader) && bytesHeader > 0 ? bytesHeader : html.length,
        });
      } catch {
        setIframeLoading(false);
        setSiteNotice({
          kind: 'post-error',
          message: 'Form submission failed to reach the destination server. Try Mobile Engine or search this site.',
          targetUrl,
        });
      }
    },
    [
      sessionId,
      compatMode,
      blockTrackers,
      vpn.enabled,
      vpn.regionId,
      onPageTitleUpdate,
      onLoadComplete,
    ]
  );

  // Listen for navigation, POST form submission, blocked-page, search & title postMessages strictly from our active sandboxed iframe
  useEffect(() => {
    function handleMessage(event: MessageEvent) {
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) {
        return;
      }
      const data = event.data as {
        type?: string;
        url?: string;
        host?: string;
        title?: string;
        reason?: string;
        textLength?: number;
        fields?: unknown;
      } | null;
      if (!data || typeof data !== 'object') return;

      if (data.type === 'vortex:navigate' && typeof data.url === 'string' && isSafeHttpUrl(data.url)) {
        onNavigateFromPage(data.url);
      } else if (data.type === 'vortex:newtab' && typeof data.url === 'string' && isSafeHttpUrl(data.url)) {
        onOpenInNewTab(data.url);
      } else if (
        data.type === 'vortex:submit-post' &&
        typeof data.url === 'string' &&
        isSafeHttpUrl(data.url) &&
        Array.isArray(data.fields)
      ) {
        const safeFields = data.fields.filter(
          (pair): pair is [string, string] =>
            Array.isArray(pair) &&
            pair.length === 2 &&
            typeof pair[0] === 'string' &&
            typeof pair[1] === 'string'
        );
        void submitNativePostForm(data.url, safeFields);
      } else if (data.type === 'vortex:meta') {
        if (typeof data.title === 'string' && data.title.trim()) {
          onPageTitleUpdate(data.title.trim());
        }
      } else if (data.type === 'vortex:blocked') {
        setSiteNotice({
          kind: 'blocked',
          message:
            typeof data.reason === 'string' && data.reason
              ? data.reason
              : 'This website restricted automated proxy fetching.',
          targetUrl: typeof data.url === 'string' && isSafeHttpUrl(data.url) ? data.url : url,
        });
      } else if (data.type === 'vortex:request-reader') {
        onEnterReaderMode();
      } else if (data.type === 'vortex:request-compat') {
        setSiteNotice(null);
        setCompatMode(true);
      } else if (data.type === 'vortex:search-site') {
        const cleanHost =
          typeof data.host === 'string' && data.host.trim()
            ? data.host.trim().replace(/^www\./, '')
            : currentHost;
        onSearchSite(`site:${cleanHost}`);
      } else if (data.type === 'vortex:autofill-result') {
        const filled = Boolean((data as { filled?: unknown }).filled);
        onAutofillResult?.(filled);
      }
    }
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [
    url,
    currentHost,
    onNavigateFromPage,
    onOpenInNewTab,
    onPageTitleUpdate,
    onEnterReaderMode,
    onSearchSite,
    onAutofillResult,
    submitNativePostForm,
  ]);

  // Fetch Reader Mode structured plain-text article when toggled
  useEffect(() => {
    if (!readerMode) return;
    let cancelled = false;
    async function loadReader() {
      setReaderLoading(true);
      setReaderError(null);
      try {
        const params = new URLSearchParams();
        params.set('url', url);
        params.set('sessionId', sessionId);
        const res = await fetch(`/api/reader?${params.toString()}`);
        if (!res.ok) throw new Error('Could not parse article');
        const json = (await res.json()) as ReaderArticle;
        if (!cancelled) {
          setArticle(json);
          if (json.title) onPageTitleUpdate(json.title);
        }
      } catch {
        if (!cancelled) {
          setReaderError('Reader Mode could not extract structured text from this page.');
        }
      } finally {
        if (!cancelled) setReaderLoading(false);
      }
    }
    loadReader();
    return () => {
      cancelled = true;
    };
  }, [readerMode, url, sessionId, reloadToken, onPageTitleUpdate]);

  const handleIframeLoad = () => {
    setIframeLoading(false);
    if (postHtml !== null) return;
    let bytes = 38400;
    try {
      const entries = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
      const match = [...entries].reverse().find((e) => e.name.includes('/api/proxy'));
      if (match && match.transferSize > 0) {
        bytes = match.transferSize;
      }
    } catch {
      // fallback estimate
    }
    onLoadComplete({ blockedTrackers: blockTrackers && !compatMode ? 2 : 0, bytes });
  };

  if (readerMode) {
    return (
      <div
        className="flex-1 h-full overflow-y-auto text-zinc-100"
        style={{ backgroundColor: 'var(--gx-bg-canvas, #0E1016)' }}
      >
        <div className="max-w-[740px] mx-auto px-6 py-10">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 mb-6 border-b border-white/[0.08] text-xs text-zinc-400">
            <span className="flex items-center gap-2 font-medium text-zinc-200">
              <BookOpen className="w-4 h-4" />
              Reader Mode
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onSearchSite(`site:${currentHost}`)}
                className="px-3 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-zinc-200 flex items-center gap-1.5 transition-colors"
              >
                <Search className="w-3 h-3" />
                <span>Search {currentHost}</span>
              </button>
              <button
                type="button"
                onClick={onExitReaderMode}
                className="px-3 py-1 rounded-lg bg-white/[0.09] hover:bg-white/[0.15] text-zinc-100 transition-colors"
              >
                View original page
              </button>
            </div>
          </div>

          {readerLoading && (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-zinc-400 text-sm">
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>Formatting article for focused reading...</span>
            </div>
          )}

          {!readerLoading && readerError && (
            <div
              className="p-5 rounded-xl border border-white/[0.09] space-y-3"
              style={{ backgroundColor: 'var(--gx-bg-surface, #14161F)' }}
            >
              <p className="text-sm text-zinc-300">{readerError}</p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onExitReaderMode}
                  className="px-3.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium text-white"
                >
                  Return to web page
                </button>
                <button
                  type="button"
                  onClick={() => onSearchSite(`site:${currentHost}`)}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5"
                  style={{
                    backgroundColor: 'var(--gx-accent, #FA1E4E)',
                    color: 'var(--gx-accent-text, #FFFFFF)',
                  }}
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>Search {currentHost} in Vortex</span>
                </button>
              </div>
            </div>
          )}

          {!readerLoading && !readerError && article && (
            <article
              className="space-y-4"
              style={zoomPercent !== 100 ? { fontSize: `${zoomPercent}%` } : undefined}
            >
              <div className="text-xs text-zinc-400 flex items-center gap-2">
                <span className="font-mono">{article.siteName}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{article.wordCount} words</span>
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-semibold text-white leading-tight text-balance">
                {article.title}
              </h1>
              {article.byline && (
                <p className="text-sm text-zinc-400 leading-relaxed">{article.byline}</p>
              )}

              <div className="pt-4 space-y-4 text-[15.5px] text-zinc-200 leading-[1.75]">
                {article.blocks.length === 0 ? (
                  <p className="text-zinc-400">
                    No long-form paragraphs were detected on this page. Switch back to original view or try Mobile Engine inside Vortex GX.
                  </p>
                ) : (
                  article.blocks.map((block, idx) => {
                    if (block.type === 'h1') {
                      return (
                        <h2 key={idx} className="font-display text-xl font-semibold text-white pt-4">
                          {block.text}
                        </h2>
                      );
                    }
                    if (block.type === 'h2') {
                      return (
                        <h3 key={idx} className="font-display text-lg font-semibold text-zinc-100 pt-3">
                          {block.text}
                        </h3>
                      );
                    }
                    if (block.type === 'li') {
                      return (
                        <div key={idx} className="pl-4 flex gap-2.5 text-zinc-300">
                          <span aria-hidden="true" className="text-zinc-500">
                            •
                          </span>
                          <span>{block.text}</span>
                        </div>
                      );
                    }
                    return <p key={idx}>{block.text}</p>;
                  })
                )}
              </div>
            </article>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex-1 h-full bg-white flex flex-col overflow-hidden">
      {/* Slim Contextual In-App Compatibility Bar (only appears when needed — zero external browser links) */}
      {siteNotice && (
        <div
          role="status"
          className="px-3.5 py-2 border-b border-white/[0.1] flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-200 z-20"
          style={{ backgroundColor: 'var(--gx-bg-surface, #14161F)' }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="truncate">{siteNotice.message}</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onEnterReaderMode}
              className="h-7 px-2.5 rounded-md bg-white/[0.08] hover:bg-white/[0.14] text-zinc-100 font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Reader Mode</span>
            </button>
            {!compatMode && (
              <button
                type="button"
                onClick={() => {
                  setSiteNotice(null);
                  setCompatMode(true);
                }}
                className="h-7 px-2.5 rounded-md bg-white/[0.08] hover:bg-white/[0.14] text-zinc-100 font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Mobile Engine</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onSearchSite(`site:${currentHost}`)}
              className="h-7 px-2.5 rounded-md font-semibold flex items-center gap-1.5 transition-opacity hover:opacity-90 whitespace-nowrap"
              style={{
                backgroundColor: 'var(--gx-accent, #FA1E4E)',
                color: 'var(--gx-accent-text, #FFFFFF)',
              }}
            >
              <Search className="w-3 h-3" />
              <span>Search {currentHost}</span>
            </button>
            <button
              type="button"
              onClick={() => setSiteNotice(null)}
              aria-label="Dismiss site compatibility notice"
              className="w-7 h-7 rounded-md flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.08]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Slim Loading Progress Bar */}
      {iframeLoading && (
        <div className="absolute top-0 left-0 right-0 h-[2.5px] bg-[#14161F] z-20 overflow-hidden">
          <div
            className="h-full w-1/3 animate-pulse"
            style={{ backgroundColor: 'var(--gx-accent, #FA1E4E)' }}
          />
        </div>
      )}

      {/* Full-Engine In-App Viewport: interactive web apps, media & downloads without exposing host origin or external browser popups */}
      <div className="flex-1 w-full overflow-hidden bg-white">
        <iframe
          key={postHtml !== null ? `post-${postSeq}` : 'get-frame'}
          ref={iframeRef}
          src={postHtml !== null ? undefined : proxySrc}
          srcDoc={postHtml !== null ? postHtml : undefined}
          title={`Web page ${url}`}
          sandbox="allow-scripts allow-forms allow-modals allow-presentation allow-downloads allow-pointer-lock"
          allow="fullscreen; autoplay; picture-in-picture"
          allowFullScreen
          referrerPolicy="no-referrer"
          onLoad={handleIframeLoad}
          style={
            zoomPercent !== 100
              ? {
                  width: `${10000 / zoomPercent}%`,
                  height: `${10000 / zoomPercent}%`,
                  transform: `scale(${zoomPercent / 100})`,
                  transformOrigin: '0 0',
                }
              : undefined
          }
          className="w-full h-full border-0 bg-white"
        />
      </div>

      {/* Unobtrusive loading indicator */}
      {iframeLoading && (
        <div className="absolute bottom-3 right-3 px-3 py-1.5 rounded-lg bg-[#14161F]/90 border border-white/10 text-xs text-zinc-300 flex items-center gap-2 shadow-lg">
          <RefreshCw className="w-3 h-3 animate-spin" />
          <span>
            {compatMode ? 'Loading with Mobile Engine...' : 'Loading page...'}
          </span>
        </div>
      )}
    </div>
  );
}
