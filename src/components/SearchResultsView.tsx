import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Calculator,
  ExternalLink,
  Globe,
  PlusSquare,
  Search,
  ShieldCheck,
} from 'lucide-react';
import type {
  SearchEngineId,
  SearchResponsePayload,
  SearchTabFilter,
  VpnState,
} from '../types/browser';
import { EngineBrandIcon } from './EngineBrandIcon';

interface SearchResultsViewProps {
  query: string;
  engine: SearchEngineId;
  vpn: VpnState;
  accentHex: string;
  zoomPercent: number;
  reloadToken: number;
  onSearch: (nextQuery: string, nextEngine: SearchEngineId) => void;
  onOpenUrl: (url: string) => void;
  onOpenDirectPortal: (url: string) => void;
  onOpenInNewTab: (url: string) => void;
  onChangeDefaultEngine: (engine: SearchEngineId) => void;
}

export function SearchResultsView({
  query,
  engine,
  vpn,
  accentHex,
  zoomPercent,
  reloadToken,
  onSearch,
  onOpenUrl,
  onOpenDirectPortal,
  onOpenInNewTab,
  onChangeDefaultEngine,
}: SearchResultsViewProps) {
  const [inputQuery, setInputQuery] = useState(query);
  const [tab, setTab] = useState<SearchTabFilter>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<SearchResponsePayload | null>(null);

  useEffect(() => {
    setInputQuery(query);
  }, [query]);

  useEffect(() => {
    let cancelled = false;
    async function loadResults() {
      setLoading(true);
      setError(null);
      try {
        const effectiveRegion =
          vpn.enabled && !vpn.bypassSearchEngines ? vpn.regionId : 'optimal';
        const res = await fetch(
          `/api/search?q=${encodeURIComponent(query)}&engine=${encodeURIComponent(
            engine
          )}&tab=${encodeURIComponent(tab)}&region=${encodeURIComponent(effectiveRegion)}`
        );
        if (!res.ok) {
          throw new Error('Search request failed');
        }
        const json = (await res.json()) as SearchResponsePayload;
        if (!cancelled) {
          setData(json);
        }
      } catch {
        if (!cancelled) {
          setError('Unable to fetch search results right now. Try reloading or switching engines.');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }
    loadResults();
    return () => {
      cancelled = true;
    };
  }, [query, engine, tab, vpn.enabled, vpn.regionId, vpn.bypassSearchEngines, reloadToken]);

  const otherEngine: SearchEngineId = engine === 'google' ? 'duckduckgo' : 'google';
  const engineName = engine === 'google' ? 'Google' : 'DuckDuckGo';
  const otherEngineName = otherEngine === 'google' ? 'Google' : 'DuckDuckGo';

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputQuery.trim()) return;
    onSearch(inputQuery.trim(), engine);
  };

  const handleSwitchEngine = () => {
    onChangeDefaultEngine(otherEngine);
    onSearch(query, otherEngine);
  };

  return (
    <div
      className="flex-1 h-full overflow-y-auto bg-[var(--gx-bg-canvas)] text-zinc-100 transition-colors"
      style={zoomPercent !== 100 ? { fontSize: `${zoomPercent}%` } : undefined}
    >
      {/* Search Engine Subheader */}
      <div className="sticky top-0 z-10 bg-[var(--gx-bg-surface)]/95 backdrop-blur-md border-b border-[var(--gx-border)]">
        <div className="max-w-[1140px] mx-auto px-5 sm:px-8 pt-4 pb-0">
          <div className="flex flex-col md:flex-row md:items-center gap-3.5">
            {/* Engine Wordmark */}
            <div className="flex items-center gap-2 shrink-0">
              <EngineBrandIcon engine={engine} size={22} />
              <span className="font-display font-semibold text-lg text-white tracking-tight">
                {engineName}
              </span>
            </div>

            {/* Search Query Input */}
            <form onSubmit={handleFormSubmit} className="flex-1 max-w-[620px]">
              <div className="flex items-center h-10 rounded-xl bg-[var(--gx-bg-input)] border border-white/[0.1] focus-within:border-[var(--gx-accent)] px-3 gap-2">
                <Search className="w-4 h-4 text-zinc-500 shrink-0" />
                <input
                  type="text"
                  value={inputQuery}
                  onChange={(e) => setInputQuery(e.target.value)}
                  aria-label="Refine search query"
                  className="flex-1 min-w-0 bg-transparent text-sm text-white focus:outline-none"
                />
                <button
                  type="submit"
                  className="px-3 py-1 rounded-lg text-xs font-semibold shrink-0"
                  style={{
                    backgroundColor: engine === 'duckduckgo' ? '#DE5833' : accentHex,
                    color: engine === 'duckduckgo' ? '#FFFFFF' : 'var(--gx-accent-text)',
                  }}
                >
                  Search
                </button>
              </div>
            </form>

            {/* Instant 1-Click Switch Between Google & DuckDuckGo */}
            <button
              type="button"
              onClick={handleSwitchEngine}
              className="h-9 px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.1] text-xs font-medium text-zinc-100 flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 self-start md:self-auto"
            >
              <EngineBrandIcon engine={otherEngine} size={14} />
              <span>Switch to {otherEngineName}</span>
            </button>
          </div>

          {/* Filter Tabs Row */}
          <div className="mt-3.5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-5 text-xs font-medium">
              {(
                [
                  { id: 'all', label: 'All Results' },
                  { id: 'news', label: 'News' },
                  { id: 'wiki', label: 'Encyclopedia' },
                ] as Array<{ id: SearchTabFilter; label: string }>
              ).map((item) => {
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={`pb-2.5 border-b-2 transition-colors whitespace-nowrap ${
                      active
                        ? 'text-white'
                        : 'text-zinc-400 border-transparent hover:text-zinc-200'
                    }`}
                    style={
                      active
                        ? { borderBottomColor: engine === 'duckduckgo' ? '#DE5833' : '#4285F4' }
                        : undefined
                    }
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            {engine === 'duckduckgo' && (
              <div className="hidden sm:flex items-center gap-1.5 pb-2.5 text-xs text-emerald-400">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Private search active</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Results Body */}
      <div className="max-w-[1140px] mx-auto px-5 sm:px-8 py-6">
        {/* Quiet Metadata Line */}
        {!loading && data && (
          <div className="text-xs text-zinc-500 mb-5 flex flex-wrap items-center gap-2 tabular-nums">
            <span>
              {data.results.length} results for &ldquo;{data.query}&rdquo;
            </span>
            <span aria-hidden="true">·</span>
            <span>{(data.elapsedMs / 1000).toFixed(2)}s</span>
            <span aria-hidden="true">·</span>
            <span>{engineName} mode</span>
            {vpn.enabled && !vpn.bypassSearchEngines && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-emerald-400">Routed via {data.region}</span>
              </>
            )}
          </div>
        )}

        {/* Loading Skeleton */}
        {loading && (
          <div className="max-w-[680px] space-y-6" aria-busy="true" aria-label="Loading search results">
            {[0, 1, 2, 3, 4].map((idx) => (
              <div key={idx} className="space-y-2 animate-pulse">
                <div className="h-3 w-48 bg-white/[0.06] rounded" />
                <div className="h-5 w-80 bg-white/[0.1] rounded" />
                <div className="h-3.5 w-full bg-white/[0.05] rounded" />
                <div className="h-3.5 w-5/6 bg-white/[0.05] rounded" />
              </div>
            ))}
          </div>
        )}

        {/* Error State */}
        {!loading && error && (
          <div className="max-w-lg p-5 rounded-xl bg-[#14161F] border border-red-500/25 flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
            <div className="space-y-2">
              <h2 className="text-sm font-semibold text-white">Search temporarily unavailable</h2>
              <p className="text-xs text-zinc-400 leading-relaxed">{error}</p>
              <button
                type="button"
                onClick={() => onSearch(query, engine)}
                className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium text-white"
              >
                Retry Search
              </button>
            </div>
          </div>
        )}

        {/* Populated Results + Right Knowledge Panel */}
        {!loading && !error && data && (
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,680px)_340px] gap-8 items-start">
            <div className="space-y-6">
              {/* Instant Math Calculator Card */}
              {data.instantCalc && (
                <div className="p-5 rounded-xl bg-[#14161F] border border-white/[0.1] flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg bg-white/[0.06] flex items-center justify-center text-zinc-300">
                      <Calculator className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-mono text-zinc-400">
                        {data.instantCalc.expression} =
                      </div>
                      <div className="text-2xl font-display font-semibold text-white font-mono tabular-nums mt-0.5">
                        {data.instantCalc.result}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Organic Result Rows */}
              {data.results.map((item) => {
                let hostname = '';
                try {
                  hostname = new URL(item.url).hostname;
                } catch {
                  hostname = '';
                }
                return (
                <article key={item.id} className="group">
                  <div className="flex items-center justify-between gap-2 text-xs text-zinc-400 mb-1">
                    <div className="flex items-center gap-2 min-w-0">
                      {hostname ? (
                        <img
                          src={`https://www.google.com/s2/favicons?sz=32&domain=${encodeURIComponent(hostname)}`}
                          alt=""
                          width={16}
                          height={16}
                          loading="lazy"
                          className="w-4 h-4 rounded-sm shrink-0 bg-white/10"
                          onError={(e) => {
                            e.currentTarget.style.display = 'none';
                          }}
                        />
                      ) : (
                        <Globe className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                      )}
                      <span className="font-mono truncate">{item.displayUrl}</span>
                      <span aria-hidden="true" className="text-zinc-600">
                        ·
                      </span>
                      <span className="text-zinc-400 shrink-0">{item.source}</span>
                      {item.publishedAt && (
                        <>
                          <span aria-hidden="true" className="text-zinc-600">
                            ·
                          </span>
                          <span className="text-zinc-500 tabular-nums shrink-0">
                            {item.publishedAt}
                          </span>
                        </>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenInNewTab(item.url)}
                      title="Open in new tab"
                      aria-label={`Open ${item.title} in new tab`}
                      className="opacity-0 group-hover:opacity-100 focus:opacity-100 text-zinc-500 hover:text-zinc-200 transition-opacity p-1 shrink-0"
                    >
                      <PlusSquare className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenUrl(item.url)}
                    className={`text-left text-[17px] font-semibold leading-snug hover:underline block ${
                      engine === 'duckduckgo' ? 'text-[#FF8A65]' : 'text-[#8AB4F8]'
                    }`}
                  >
                    {item.title}
                  </button>

                  <p className="mt-1 text-[13.5px] text-zinc-300 leading-relaxed max-w-[68ch]">
                    {item.snippet}
                  </p>
                </article>
                );
              })}

              {/* Direct Engine Link Footer */}
              <div className="pt-4 border-t border-white/[0.07] flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-400">
                <span>Want to browse directly on {engine === 'duckduckgo' ? 'duckduckgo.com' : 'google.com'}?</span>
                <button
                  type="button"
                  onClick={() => onOpenDirectPortal(data.directSearchUrl)}
                  className="text-zinc-200 hover:text-white font-medium flex items-center gap-1.5"
                >
                  <span>Open {engine === 'duckduckgo' ? 'duckduckgo.com' : 'google.com'}</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Right Column: Live Knowledge Panel */}
            {data.knowledgePanel && (
              <aside className="rounded-xl bg-[var(--gx-bg-surface)] border border-white/[0.09] p-5 space-y-3">
                <div>
                  <h2 className="font-display text-lg font-semibold text-white leading-snug">
                    {data.knowledgePanel.title}
                  </h2>
                  <p className="text-xs text-zinc-400 mt-0.5">{data.knowledgePanel.subtitle}</p>
                </div>
                <p className="text-[13.5px] text-zinc-300 leading-relaxed">
                  {data.knowledgePanel.summary}
                </p>
                <div className="pt-2 border-t border-white/[0.07] flex items-center justify-between text-xs">
                  <span className="text-zinc-500">Source: {data.knowledgePanel.source}</span>
                  <button
                    type="button"
                    onClick={() => onOpenUrl(data.knowledgePanel!.url)}
                    className="font-medium text-zinc-200 hover:text-white flex items-center gap-1"
                  >
                    <span>Read article</span>
                    <ExternalLink className="w-3 h-3" />
                  </button>
                </div>
              </aside>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
