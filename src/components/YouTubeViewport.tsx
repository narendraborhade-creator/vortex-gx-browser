import { useEffect, useState } from 'react';
import { Loader2, Play, Search } from 'lucide-react';

export interface YouTubeVideoCard {
  videoId: string;
  title: string;
  channel: string;
  views: string;
  duration: string;
  published: string;
  thumbnail: string;
}

export interface YouTubeWatchData {
  videoId: string;
  title: string;
  channel: string;
  views: string;
  description: string;
  related: YouTubeVideoCard[];
}

interface YouTubeApiResponse {
  mode: 'home' | 'search' | 'watch';
  url: string;
  query?: string;
  category?: string;
  videos: YouTubeVideoCard[];
  watchMeta: YouTubeWatchData | null;
  error?: string;
}

const CATEGORIES = [
  { id: 'trending', label: 'Trending' },
  { id: 'music', label: 'Music' },
  { id: 'gaming', label: 'Gaming' },
  { id: 'tech', label: 'Technology' },
  { id: 'coding', label: 'Programming' },
  { id: 'news', label: 'News' },
  { id: 'science', label: 'Science' },
];

export function isClientYouTubeUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    return (
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'music.youtube.com' ||
      host === 'youtu.be'
    );
  } catch {
    return false;
  }
}

interface YouTubeViewportProps {
  url: string;
  sessionId: string;
  reloadToken: number;
  onNavigate: (url: string) => void;
  onPageTitleUpdate: (title: string) => void;
  onLoadComplete: (metrics: { blockedTrackers: number; bytes: number }) => void;
}

export function YouTubeViewport({
  url,
  sessionId,
  reloadToken,
  onNavigate,
  onPageTitleUpdate,
  onLoadComplete,
}: YouTubeViewportProps) {
  const [data, setData] = useState<YouTubeApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState('');

  useEffect(() => {
    try {
      const parsed = new URL(url);
      const q = parsed.searchParams.get('search_query') || '';
      setSearchInput(q);
    } catch {
      setSearchInput('');
    }
  }, [url]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        params.set('url', url);
        params.set('sessionId', sessionId);
        const res = await fetch(`/api/youtube?${params.toString()}`);
        const json = (await res.json()) as YouTubeApiResponse;
        if (!res.ok) {
          throw new Error(json.error || 'Could not load YouTube');
        }
        if (!cancelled) {
          setData(json);
          if (json.mode === 'watch' && json.watchMeta?.title) {
            onPageTitleUpdate(`${json.watchMeta.title} - YouTube`);
          } else if (json.mode === 'search' && json.query) {
            onPageTitleUpdate(`${json.query} - YouTube`);
          } else {
            onPageTitleUpdate('YouTube');
          }
          onLoadComplete({ blockedTrackers: 4, bytes: 42000 });
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to reach YouTube');
          onLoadComplete({ blockedTrackers: 0, bytes: 0 });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [url, sessionId, reloadToken, onPageTitleUpdate, onLoadComplete]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchInput.trim();
    if (!q) return;
    onNavigate(`https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`);
  };

  return (
    <div className="flex-1 h-full overflow-y-auto bg-[#0F0F0F] text-zinc-100">
      {/* Native YouTube Sticky Header */}
      <header className="sticky top-0 z-20 h-14 px-3 sm:px-5 bg-[#0F0F0F]/95 backdrop-blur border-b border-white/[0.08] flex items-center gap-2.5 sm:gap-4">
        <button
          type="button"
          onClick={() => onNavigate('https://www.youtube.com/')}
          className="flex items-center gap-1.5 sm:gap-2 font-bold text-sm sm:text-base tracking-tight text-white shrink-0"
        >
          <span className="w-7 h-5 rounded-[5px] bg-[#FF0033] flex items-center justify-center">
            <Play className="w-3 h-3 text-white fill-white ml-0.5" />
          </span>
          <span className="hidden sm:inline">YouTube</span>
        </button>

        <form onSubmit={handleSearchSubmit} className="flex-1 min-w-0 max-w-[560px] mx-auto flex">
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search YouTube videos..."
            aria-label="Search YouTube"
            className="flex-1 min-w-0 h-9 px-3 sm:px-4 rounded-l-full bg-[#121212] border border-white/[0.16] border-r-0 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-sky-400"
          />
          <button
            type="submit"
            aria-label="Submit YouTube search"
            className="h-9 px-3 sm:px-4 rounded-r-full bg-[#222222] hover:bg-[#2F2F2F] border border-white/[0.16] text-zinc-200 flex items-center gap-1.5 text-xs font-semibold transition-colors shrink-0"
          >
            <Search className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Search</span>
          </button>
        </form>
      </header>

      {/* Loading State */}
      {loading && (
        <div className="py-20 flex flex-col items-center justify-center gap-3 text-zinc-400 text-sm">
          <Loader2 className="w-6 h-6 animate-spin text-[#FF0033]" />
          <span>Loading live YouTube videos...</span>
        </div>
      )}

      {/* Error State */}
      {!loading && error && (
        <div className="max-w-lg mx-auto my-14 p-6 rounded-2xl bg-[#181818] border border-white/[0.08] text-center space-y-3">
          <p className="text-sm text-zinc-200 font-medium">{error}</p>
          <button
            type="button"
            onClick={() => onNavigate('https://www.youtube.com/')}
            className="px-4 py-2 rounded-lg bg-[#FF0033] text-xs font-semibold text-white hover:opacity-90"
          >
            Reload YouTube Home
          </button>
        </div>
      )}

      {/* Watch Mode with Live HD YouTube Player */}
      {!loading && !error && data?.mode === 'watch' && data.watchMeta && (
        <div className="max-w-[1400px] mx-auto px-5 py-5 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-6">
          <div className="min-w-0">
            <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-black shadow-2xl">
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(data.watchMeta.videoId)}?rel=0`}
                title={data.watchMeta.title}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                referrerPolicy="strict-origin-when-cross-origin"
                className="absolute inset-0 w-full h-full border-0"
              />
            </div>

            <h1 className="text-lg sm:text-xl font-bold text-white mt-4 leading-snug">
              {data.watchMeta.title}
            </h1>
            <div className="flex flex-wrap items-center gap-3 mt-2 pb-3 border-b border-white/[0.08] text-xs text-zinc-400">
              <span className="text-sm font-semibold text-zinc-100">{data.watchMeta.channel}</span>
              {data.watchMeta.views && <span>{data.watchMeta.views}</span>}
            </div>
            {data.watchMeta.description && (
              <div className="mt-3 p-3.5 rounded-xl bg-[#1A1A1A] text-xs text-zinc-300 leading-relaxed whitespace-pre-wrap break-words">
                {data.watchMeta.description}
              </div>
            )}
          </div>

          <aside className="space-y-3">
            <h2 className="text-sm font-semibold text-zinc-200">Up next</h2>
            <div className="space-y-2.5">
              {data.watchMeta.related.map((item) => (
                <button
                  key={item.videoId}
                  type="button"
                  onClick={() =>
                    onNavigate(`https://www.youtube.com/watch?v=${encodeURIComponent(item.videoId)}`)
                  }
                  className="w-full flex gap-2.5 p-1.5 rounded-lg hover:bg-white/[0.06] text-left transition-colors"
                >
                  <div className="relative w-[156px] aspect-video rounded-lg overflow-hidden bg-[#1E1E1E] shrink-0">
                    <img
                      src={item.thumbnail}
                      alt=""
                      loading="lazy"
                      className="w-full h-full object-cover"
                    />
                    {item.duration && (
                      <span className="absolute right-1 bottom-1 px-1.5 py-0.5 rounded bg-black/85 text-[10px] font-semibold text-white tabular-nums">
                        {item.duration}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-zinc-100 line-clamp-2 leading-snug">
                      {item.title}
                    </div>
                    <div className="text-[11px] text-zinc-400 mt-1 truncate">{item.channel}</div>
                    {(item.views || item.published) && (
                      <div className="text-[10.5px] text-zinc-500 mt-0.5 truncate">
                        {[item.views, item.published].filter(Boolean).join(' • ')}
                      </div>
                    )}
                  </div>
                </button>
              ))}
            </div>
          </aside>
        </div>
      )}

      {/* Home / Search Grid Mode */}
      {!loading && !error && data && data.mode !== 'watch' && (
        <div className="max-w-[1400px] mx-auto px-5 py-4 space-y-5">
          {/* Category Chips */}
          <div className="flex items-center gap-2 flex-wrap">
            {CATEGORIES.map((cat) => {
              const isActive = data.mode === 'home' && data.category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() =>
                    onNavigate(`https://www.youtube.com/?vortex_cat=${encodeURIComponent(cat.id)}`)
                  }
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    isActive
                      ? 'bg-white text-[#0F0F0F] font-semibold'
                      : 'bg-[#222222] text-zinc-200 hover:bg-[#333333]'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>

          <h2 className="text-sm font-semibold text-zinc-200">
            {data.mode === 'search' && data.query
              ? `Search results for "${data.query}"`
              : CATEGORIES.find((c) => c.id === data.category)?.label || 'Trending'}
          </h2>

          {data.videos.length === 0 ? (
            <div className="py-12 text-center rounded-xl bg-[#181818] border border-white/[0.06] text-sm text-zinc-400">
              No videos returned for this query. Try searching another topic above.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-6">
              {data.videos.map((v) => (
                <button
                  key={v.videoId}
                  type="button"
                  onClick={() =>
                    onNavigate(`https://www.youtube.com/watch?v=${encodeURIComponent(v.videoId)}`)
                  }
                  className="group text-left flex flex-col gap-2.5 focus-visible:outline-none"
                >
                  <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-[#1E1E1E]">
                    <img
                      src={v.thumbnail}
                      alt=""
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                    />
                    {v.duration && (
                      <span className="absolute right-1.5 bottom-1.5 px-1.5 py-0.5 rounded bg-black/85 text-[11px] font-semibold text-white tabular-nums">
                        {v.duration}
                      </span>
                    )}
                  </div>
                  <div className="px-0.5 space-y-1">
                    <div className="text-[13.5px] font-semibold text-zinc-100 line-clamp-2 leading-snug group-hover:text-white">
                      {v.title}
                    </div>
                    <div className="text-xs text-zinc-400 truncate">{v.channel}</div>
                    {(v.views || v.published) && (
                      <div className="text-[11.5px] text-zinc-500 truncate">
                        {[v.views, v.published].filter(Boolean).join(' • ')}
                      </div>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
