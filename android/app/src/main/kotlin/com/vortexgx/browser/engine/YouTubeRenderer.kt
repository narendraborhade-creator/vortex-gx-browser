package com.vortexgx.browser.engine

import org.json.JSONArray
import org.json.JSONObject
import java.net.URI
import java.net.URLEncoder
import java.text.NumberFormat
import java.util.Locale

data class YouTubeVideoItem(
  val videoId: String,
  val title: String,
  val channel: String,
  val views: String,
  val duration: String,
  val published: String,
  val thumbnail: String,
) {
  fun toJson(): JSONObject = JSONObject().apply {
    put("videoId", videoId)
    put("title", title)
    put("channel", channel)
    put("views", views)
    put("duration", duration)
    put("published", published)
    put("thumbnail", thumbnail)
  }
}

data class YouTubeWatchMeta(
  val videoId: String,
  var title: String,
  var channel: String,
  val views: String,
  val description: String,
  var related: List<YouTubeVideoItem>,
) {
  fun toJson(): JSONObject = JSONObject().apply {
    put("videoId", videoId)
    put("title", title)
    put("channel", channel)
    put("views", views)
    put("description", description)
    put("related", JSONArray().apply { related.forEach { put(it.toJson()) } })
  }
}

data class YouTubeRouteInfo(
  val mode: String,
  val videoId: String? = null,
  val query: String? = null,
  val category: String? = null,
  val fetchUrl: String,
)

object YouTubeRenderer {
  data class Category(val id: String, val label: String, val query: String)

  val CATEGORIES = listOf(
    Category("trending", "Trending", "official trailer tech review music video 2026"),
    Category("music", "Music", "official music video 2026"),
    Category("gaming", "Gaming", "gaming highlights walkthrough 2026"),
    Category("tech", "Technology", "tech review gadgets 2026"),
    Category("coding", "Programming", "web development tutorial 2026"),
    Category("news", "News", "world news live today"),
    Category("science", "Science", "space science documentary"),
  )

  private val VIDEO_ID_RE = Regex("^[a-zA-Z0-9_-]{11}$")
  private val PATH_ID_RE = Regex("^/(?:shorts|embed|live|v)/([a-zA-Z0-9_-]{11})")

  private fun enc(s: String): String = URLEncoder.encode(s, "UTF-8")

  fun isYouTubeUrl(rawUrl: String): Boolean {
    return try {
      val parsed = URI(rawUrl)
      val scheme = parsed.scheme?.lowercase()
      if (scheme != "http" && scheme != "https") return false
      val host = (parsed.host ?: "").lowercase().removePrefix("www.")
      host == "youtube.com" || host == "m.youtube.com" || host == "music.youtube.com" || host == "youtu.be"
    } catch (_: Exception) {
      false
    }
  }

  fun extractYouTubeVideoId(rawUrl: String): String? {
    return try {
      val parsed = URI(rawUrl)
      val host = (parsed.host ?: "").lowercase().removePrefix("www.")
      if (host == "youtu.be") {
        val seg = (parsed.rawPath ?: "").trimStart('/').split('/').firstOrNull() ?: ""
        return if (VIDEO_ID_RE.matches(seg)) seg else null
      }
      if (host == "youtube.com" || host == "m.youtube.com" || host == "music.youtube.com") {
        val vParam = queryParam(parsed.rawQuery, "v") ?: ""
        if (VIDEO_ID_RE.matches(vParam)) return vParam
        val pathMatch = PATH_ID_RE.find(parsed.rawPath ?: "")
        if (pathMatch != null && VIDEO_ID_RE.matches(pathMatch.groupValues[1])) {
          return pathMatch.groupValues[1]
        }
      }
      null
    } catch (_: Exception) {
      null
    }
  }

  private fun queryParam(rawQuery: String?, key: String): String? {
    if (rawQuery.isNullOrEmpty()) return null
    for (pair in rawQuery.split("&")) {
      val eq = pair.indexOf('=')
      val k = if (eq == -1) pair else pair.substring(0, eq)
      if (k == key) {
        val v = if (eq == -1) "" else pair.substring(eq + 1)
        return try { java.net.URLDecoder.decode(v, "UTF-8") } catch (_: Exception) { v }
      }
    }
    return null
  }

  fun classifyYouTubeRequest(rawUrl: String): YouTubeRouteInfo {
    val videoId = extractYouTubeVideoId(rawUrl)
    if (videoId != null) {
      return YouTubeRouteInfo(
        mode = "watch",
        videoId = videoId,
        fetchUrl = "https://www.youtube.com/watch?v=${enc(videoId)}",
      )
    }
    return try {
      val parsed = URI(rawUrl)
      val searchQuery = queryParam(parsed.rawQuery, "search_query")?.trim()
      if (!searchQuery.isNullOrEmpty()) {
        return YouTubeRouteInfo(
          mode = "search",
          query = searchQuery,
          fetchUrl = "https://www.youtube.com/results?search_query=${enc(searchQuery)}",
        )
      }
      val catParam = queryParam(parsed.rawQuery, "vortex_cat")?.trim()?.lowercase()
      val matchedCat = CATEGORIES.find { it.id == catParam } ?: CATEGORIES[0]
      YouTubeRouteInfo(
        mode = "home",
        category = matchedCat.id,
        fetchUrl = "https://www.youtube.com/results?search_query=${enc(matchedCat.query)}",
      )
    } catch (_: Exception) {
      val fallback = CATEGORIES[0]
      YouTubeRouteInfo(
        mode = "home",
        category = fallback.id,
        fetchUrl = "https://www.youtube.com/results?search_query=${enc(fallback.query)}",
      )
    }
  }

  private fun extractBalancedJsonAfter(source: String, markerRegex: Regex): JSONObject? {
    val match = markerRegex.find(source) ?: return null
    val startIdx = source.indexOf('{', match.range.first + match.value.length - 1)
    if (startIdx == -1) return null

    var depth = 0
    var inString = false
    var escaped = false
    for (i in startIdx until source.length) {
      val ch = source[i]
      if (inString) {
        if (escaped) {
          escaped = false
        } else if (ch == '\\') {
          escaped = true
        } else if (ch == '"') {
          inString = false
        }
        continue
      }
      if (ch == '"') {
        inString = true
      } else if (ch == '{') {
        depth++
      } else if (ch == '}') {
        depth--
        if (depth == 0) {
          return try {
            JSONObject(source.substring(startIdx, i + 1))
          } catch (_: Exception) {
            null
          }
        }
      }
    }
    return null
  }

  private fun readYtText(node: Any?): String {
    if (node !is JSONObject) return ""
    val simple = node.optString("simpleText", "")
    if (simple.isNotEmpty()) return simple.trim()
    val runs = node.optJSONArray("runs") ?: return ""
    val sb = StringBuilder()
    for (i in 0 until runs.length()) {
      val r = runs.optJSONObject(i) ?: continue
      sb.append(r.optString("text", ""))
    }
    return sb.toString().trim()
  }

  private fun toVideoItem(renderer: JSONObject): YouTubeVideoItem? {
    val videoId = renderer.optString("videoId", "").trim()
    if (!VIDEO_ID_RE.matches(videoId)) return null
    val title = readYtText(renderer.opt("title"))
    if (title.isEmpty()) return null
    val channel = readYtText(renderer.opt("ownerText")).ifEmpty {
      readYtText(renderer.opt("longBylineText")).ifEmpty {
        readYtText(renderer.opt("shortBylineText")).ifEmpty { "YouTube" }
      }
    }
    val views = readYtText(renderer.opt("shortViewCountText")).ifEmpty {
      readYtText(renderer.opt("viewCountText"))
    }
    val duration = readYtText(renderer.opt("lengthText"))
    val published = readYtText(renderer.opt("publishedTimeText"))

    return YouTubeVideoItem(
      videoId = videoId,
      title = title,
      channel = channel,
      views = views,
      duration = duration,
      published = published,
      thumbnail = "https://i.ytimg.com/vi/$videoId/hqdefault.jpg",
    )
  }

  private fun collectVideos(root: Any?, limit: Int = 24): List<YouTubeVideoItem> {
    val seen = HashSet<String>()
    val results = ArrayList<YouTubeVideoItem>()

    fun walk(node: Any?, depth: Int) {
      if (node == null || depth > 22 || results.size >= limit) return
      if (node is JSONArray) {
        for (i in 0 until node.length()) {
          if (results.size >= limit) break
          walk(node.opt(i), depth + 1)
        }
        return
      }
      if (node !is JSONObject) return

      val candidate = node.optJSONObject("videoRenderer")
        ?: node.optJSONObject("compactVideoRenderer")
        ?: node.optJSONObject("gridVideoRenderer")

      if (candidate != null) {
        val parsed = toVideoItem(candidate)
        if (parsed != null && seen.add(parsed.videoId)) {
          results.add(parsed)
          return
        }
      }

      val keys = node.keys()
      while (keys.hasNext() && results.size < limit) {
        val key = keys.next()
        val v = node.opt(key)
        if (v is JSONObject || v is JSONArray) {
          walk(v, depth + 1)
        }
      }
    }

    walk(root, 0)
    return results
  }

  fun parseYouTubeVideosFromHtml(html: String, limit: Int = 24): List<YouTubeVideoItem> {
    val initialData =
      extractBalancedJsonAfter(html, Regex("(?:var\\s+ytInitialData|window\\[\"ytInitialData\"\\])\\s*=\\s*\\{"))
        ?: extractBalancedJsonAfter(html, Regex("ytInitialData\\s*=\\s*\\{"))
        ?: return emptyList()
    return collectVideos(initialData, limit)
  }

  private fun formatViewCount(rawCount: String?): String {
    if (rawCount.isNullOrEmpty()) return ""
    val num = rawCount.toLongOrNull() ?: return ""
    if (num <= 0) return ""
    return "${NumberFormat.getNumberInstance(Locale.US).format(num)} views"
  }

  fun parseYouTubeWatchMeta(html: String, videoId: String): YouTubeWatchMeta {
    val playerResponse = extractBalancedJsonAfter(
      html,
      Regex("(?:var\\s+ytInitialPlayerResponse|window\\[\"ytInitialPlayerResponse\"\\])\\s*=\\s*\\{"),
    )
    val videoDetails = playerResponse?.optJSONObject("videoDetails")
    val titleFromTag = Regex("<title[^>]*>([\\s\\S]*?)</title>", RegexOption.IGNORE_CASE)
      .find(html)?.groupValues?.get(1)
      ?.replace(Regex("\\s*-\\s*YouTube\\s*$", RegexOption.IGNORE_CASE), "")
      ?.trim()

    val title = videoDetails?.optString("title", "")?.trim()?.ifEmpty { null }
      ?: titleFromTag?.ifEmpty { null }
      ?: "YouTube Video"
    val channel = videoDetails?.optString("author", "")?.trim()?.ifEmpty { null } ?: "YouTube Creator"
    val views = formatViewCount(videoDetails?.optString("viewCount", "")?.ifEmpty { null })
    val description = (videoDetails?.optString("shortDescription", "") ?: "").trim().take(1400)
    val related = parseYouTubeVideosFromHtml(html, 16).filter { it.videoId != videoId }

    return YouTubeWatchMeta(
      videoId = videoId,
      title = title,
      channel = channel,
      views = views,
      description = description,
      related = related,
    )
  }

  fun enrichYouTubeWatchMeta(
    rawWatchHtml: String,
    videoId: String,
    cookieJar: ScopedCookieJar,
    sessionId: String?,
  ): YouTubeWatchMeta {
    val meta = parseYouTubeWatchMeta(rawWatchHtml, videoId)
    val needsTitle = meta.title.isEmpty() || meta.title == "YouTube Video" || meta.channel == "YouTube Creator"
    val desktopUa =
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"

    if (needsTitle) {
      try {
        val oembedUrl = "https://www.youtube.com/oembed?url=${enc("https://www.youtube.com/watch?v=$videoId")}&format=json"
        val res = HttpClient.safeFetchExternal(
          oembedUrl,
          mapOf("User-Agent" to desktopUa, "Accept" to "application/json"),
          cookieJar,
          sessionId = sessionId,
        )
        if (res.statusCode in 200..299) {
          val oeJson = JSONObject(String(res.bodyBytes, Charsets.UTF_8))
          val t = oeJson.optString("title", "").trim()
          val a = oeJson.optString("author_name", "").trim()
          if (t.isNotEmpty()) meta.title = t
          if (a.isNotEmpty()) meta.channel = a
        }
      } catch (_: Exception) {}
    }

    if (meta.related.isEmpty()) {
      try {
        val querySeed = if (meta.title.isNotEmpty() && meta.title != "YouTube Video") {
          meta.title.split(Regex("\\s+")).take(5).joinToString(" ")
        } else {
          "official trailer tech review music video"
        }
        val relUrl = "https://www.youtube.com/results?search_query=${enc(querySeed)}"
        val res = HttpClient.safeFetchExternal(
          relUrl,
          mapOf(
            "User-Agent" to desktopUa,
            "Accept" to "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
            "Accept-Language" to "en-US,en;q=0.9",
          ),
          cookieJar,
          sessionId = sessionId,
        )
        meta.related = parseYouTubeVideosFromHtml(String(res.bodyBytes, Charsets.UTF_8), 14)
          .filter { it.videoId != videoId }
      } catch (_: Exception) {}
    }

    return meta
  }

  private fun renderVideoCard(v: YouTubeVideoItem, compact: Boolean = false): String {
    val watchUrl = "https://www.youtube.com/watch?v=${enc(v.videoId)}"
    val metaParts = listOf(v.views, v.published).filter { it.isNotEmpty() }.joinToString(" • ")
    val durBadge = if (v.duration.isNotEmpty()) "<span class=\"yt-dur\">${UrlGuard.escapeHtmlAttr(v.duration)}</span>" else ""

    if (compact) {
      return """<a class="yt-compact-card" href="${UrlGuard.escapeHtmlAttr(watchUrl)}">
      <div class="yt-compact-thumb">
        <img src="${UrlGuard.escapeHtmlAttr(v.thumbnail)}" alt="" loading="lazy" />
        $durBadge
      </div>
      <div class="yt-compact-info">
        <div class="yt-compact-title">${UrlGuard.escapeHtmlAttr(v.title)}</div>
        <div class="yt-compact-chan">${UrlGuard.escapeHtmlAttr(v.channel)}</div>
        ${if (metaParts.isNotEmpty()) "<div class=\"yt-compact-meta\">${UrlGuard.escapeHtmlAttr(metaParts)}</div>" else ""}
      </div>
    </a>"""
    }

    return """<a class="yt-card" href="${UrlGuard.escapeHtmlAttr(watchUrl)}">
    <div class="yt-thumb-wrap">
      <img src="${UrlGuard.escapeHtmlAttr(v.thumbnail)}" alt="" loading="lazy" />
      $durBadge
    </div>
    <div class="yt-card-body">
      <div class="yt-card-title">${UrlGuard.escapeHtmlAttr(v.title)}</div>
      <div class="yt-card-chan">${UrlGuard.escapeHtmlAttr(v.channel)}</div>
      ${if (metaParts.isNotEmpty()) "<div class=\"yt-card-meta\">${UrlGuard.escapeHtmlAttr(metaParts)}</div>" else ""}
    </div>
  </a>"""
  }

  fun renderYouTubeHtml(
    mode: String,
    baseUrl: String,
    query: String = "",
    category: String = "trending",
    videos: List<YouTubeVideoItem> = emptyList(),
    watchMeta: YouTubeWatchMeta? = null,
  ): Pair<String, String> {
    val pageTitle = when {
      mode == "watch" && watchMeta != null -> "${watchMeta.title} - YouTube"
      mode == "search" && query.isNotEmpty() -> "$query - YouTube"
      else -> "YouTube"
    }

    val chipsHtml = CATEGORIES.joinToString("") { cat ->
      val active = mode == "home" && category == cat.id
      val href = "https://www.youtube.com/?vortex_cat=${enc(cat.id)}"
      "<a class=\"yt-chip${if (active) " active" else ""}\" href=\"${UrlGuard.escapeHtmlAttr(href)}\">${UrlGuard.escapeHtmlAttr(cat.label)}</a>"
    }

    val mainHtml = if (mode == "watch" && watchMeta != null) {
      val embedUrl = "https://www.youtube-nocookie.com/embed/${enc(watchMeta.videoId)}?rel=0"
      val relatedHtml = if (watchMeta.related.isNotEmpty()) {
        watchMeta.related.joinToString("") { renderVideoCard(it, true) }
      } else {
        "<div class=\"yt-empty\">Search above to discover more videos.</div>"
      }
      val viewsHtml = if (watchMeta.views.isNotEmpty()) "<span class=\"yt-watch-views\">${UrlGuard.escapeHtmlAttr(watchMeta.views)}</span>" else ""
      val descHtml = if (watchMeta.description.isNotEmpty()) {
        "<div class=\"yt-watch-desc\">${UrlGuard.escapeHtmlAttr(watchMeta.description).replace("\n", "<br />")}</div>"
      } else ""
      """<div class="yt-watch-layout">
      <div class="yt-watch-primary">
        <div class="yt-player-frame">
          <iframe src="${UrlGuard.escapeHtmlAttr(embedUrl)}" title="${UrlGuard.escapeHtmlAttr(watchMeta.title)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>
        </div>
        <h1 class="yt-watch-title">${UrlGuard.escapeHtmlAttr(watchMeta.title)}</h1>
        <div class="yt-watch-sub"><span class="yt-watch-channel">${UrlGuard.escapeHtmlAttr(watchMeta.channel)}</span>$viewsHtml</div>
        $descHtml
      </div>
      <aside class="yt-watch-sidebar"><div class="yt-sidebar-heading">Up next</div><div class="yt-compact-list">$relatedHtml</div></aside>
    </div>"""
    } else {
      val heading = if (mode == "search" && query.isNotEmpty()) {
        "Search results for \"$query\""
      } else {
        CATEGORIES.find { it.id == category }?.label ?: "Trending"
      }
      val gridHtml = if (videos.isNotEmpty()) {
        "<div class=\"yt-grid\">${videos.joinToString("") { renderVideoCard(it, false) }}</div>"
      } else {
        "<div class=\"yt-empty\">No videos loaded for this query yet. Try searching another topic above.</div>"
      }
      """<div class="yt-feed-wrap"><div class="yt-chips">$chipsHtml</div><div class="yt-section-title">${UrlGuard.escapeHtmlAttr(heading)}</div>$gridHtml</div>"""
    }

    val html = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${UrlGuard.escapeHtmlAttr(pageTitle)}</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; background: #0f0f0f; color: #f1f1f1; min-height: 100vh; }
  a { color: inherit; text-decoration: none; }
  .yt-header { position: sticky; top: 0; z-index: 30; height: 56px; padding: 0 20px; background: rgba(15, 15, 15, 0.96); backdrop-filter: blur(8px); border-bottom: 1px solid rgba(255,255,255,0.08); display: flex; align-items: center; gap: 20px; }
  .yt-brand { display: inline-flex; align-items: center; gap: 8px; font-weight: 700; font-size: 18px; letter-spacing: -0.02em; flex-shrink: 0; }
  .yt-logo-badge { width: 28px; height: 20px; border-radius: 5px; background: #ff0033; display: inline-flex; align-items: center; justify-content: center; }
  .yt-logo-tri { width: 0; height: 0; border-left: 7px solid #fff; border-top: 4.5px solid transparent; border-bottom: 4.5px solid transparent; margin-left: 2px; }
  .yt-search-form { flex: 1; max-width: 580px; margin: 0 auto; display: flex; }
  .yt-search-input { flex: 1; height: 38px; padding: 0 14px; border-radius: 20px 0 0 20px; border: 1px solid rgba(255,255,255,0.16); border-right: 0; background: #121212; color: #f1f1f1; font-size: 14px; outline: none; }
  .yt-search-btn { height: 38px; padding: 0 18px; border-radius: 0 20px 20px 0; border: 1px solid rgba(255,255,255,0.16); background: #222222; color: #f1f1f1; font-size: 13px; font-weight: 600; cursor: pointer; }
  .yt-feed-wrap { max-width: 1400px; margin: 0 auto; padding: 16px 24px 40px; }
  .yt-chips { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 18px; }
  .yt-chip { padding: 6px 14px; border-radius: 8px; background: #222222; color: #e4e4e7; font-size: 13px; font-weight: 500; }
  .yt-chip.active { background: #f1f1f1; color: #0f0f0f; font-weight: 600; }
  .yt-section-title { font-size: 16px; font-weight: 600; margin-bottom: 14px; color: #f1f1f1; }
  .yt-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(270px, 1fr)); gap: 20px 16px; }
  .yt-card { display: flex; flex-direction: column; gap: 10px; border-radius: 12px; }
  .yt-thumb-wrap { position: relative; aspect-ratio: 16 / 9; border-radius: 12px; overflow: hidden; background: #1e1e1e; }
  .yt-thumb-wrap img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .yt-dur { position: absolute; right: 6px; bottom: 6px; padding: 2px 6px; border-radius: 4px; background: rgba(0,0,0,0.82); color: #fff; font-size: 11px; font-weight: 600; }
  .yt-card-body { padding: 0 2px; }
  .yt-card-title { font-size: 14px; font-weight: 600; line-height: 1.35; color: #f1f1f1; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .yt-card-chan { font-size: 12.5px; color: #aaaaaa; margin-top: 5px; }
  .yt-card-meta { font-size: 12px; color: #888888; margin-top: 2px; }
  .yt-watch-layout { max-width: 1420px; margin: 0 auto; padding: 20px 24px 40px; display: grid; grid-template-columns: minmax(0, 1fr) 360px; gap: 24px; }
  @media (max-width: 980px) { .yt-watch-layout { grid-template-columns: 1fr; } }
  .yt-player-frame { position: relative; width: 100%; aspect-ratio: 16 / 9; border-radius: 14px; overflow: hidden; background: #000; }
  .yt-player-frame iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; }
  .yt-watch-title { font-size: 20px; font-weight: 700; margin: 14px 0 8px; line-height: 1.35; }
  .yt-watch-sub { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; font-size: 13.5px; color: #aaaaaa; padding-bottom: 14px; border-bottom: 1px solid rgba(255,255,255,0.08); }
  .yt-watch-channel { color: #f1f1f1; font-weight: 600; }
  .yt-watch-desc { margin-top: 14px; padding: 14px; border-radius: 12px; background: #1a1a1a; font-size: 13px; line-height: 1.55; color: #d4d4d8; white-space: pre-wrap; word-break: break-word; }
  .yt-sidebar-heading { font-size: 14px; font-weight: 600; margin-bottom: 12px; color: #e4e4e7; }
  .yt-compact-list { display: flex; flex-direction: column; gap: 10px; }
  .yt-compact-card { display: flex; gap: 10px; border-radius: 8px; padding: 4px; }
  .yt-compact-thumb { position: relative; width: 156px; aspect-ratio: 16 / 9; border-radius: 8px; overflow: hidden; background: #1e1e1e; flex-shrink: 0; }
  .yt-compact-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .yt-compact-info { min-width: 0; flex: 1; }
  .yt-compact-title { font-size: 13px; font-weight: 600; line-height: 1.3; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .yt-compact-chan { font-size: 11.5px; color: #aaaaaa; margin-top: 4px; }
  .yt-compact-meta { font-size: 11px; color: #888888; margin-top: 2px; }
  .yt-empty { padding: 36px 20px; text-align: center; color: #a1a1aa; font-size: 14px; border-radius: 12px; background: #181818; border: 1px solid rgba(255,255,255,0.06); }
</style>
</head>
<body>
  <header class="yt-header">
    <a class="yt-brand" href="https://www.youtube.com/"><span class="yt-logo-badge"><span class="yt-logo-tri"></span></span><span>YouTube</span></a>
    <form class="yt-search-form" id="yt-search-form" action="https://www.youtube.com/results" method="get">
      <input class="yt-search-input" id="yt-search-input" type="search" name="search_query" value="${UrlGuard.escapeHtmlAttr(query)}" placeholder="Search YouTube videos..." aria-label="Search YouTube" />
      <button class="yt-search-btn" type="submit">Search</button>
    </form>
  </header>
  <main>$mainHtml</main>
  <script>
    (function() {
      var BASE = ${UrlGuard.safeJsonForScript(baseUrl)};
      var TITLE = ${UrlGuard.safeJsonForScript(pageTitle)};
      function post(msg) { try { window.parent.postMessage(msg, '*'); } catch (_) {} }
      post({ type: 'vortex:meta', title: TITLE, url: BASE, textLength: 500 });
      document.addEventListener('click', function(ev) {
        var el = ev.target;
        while (el && el.tagName !== 'A') el = el.parentElement;
        if (!el) return;
        var href = el.getAttribute('href');
        if (!href) return;
        try {
          var resolved = new URL(href, BASE).href;
          if (resolved.startsWith('http://') || resolved.startsWith('https://')) {
            ev.preventDefault();
            var newTab = ev.ctrlKey || ev.metaKey || ev.shiftKey;
            post({ type: newTab ? 'vortex:newtab' : 'vortex:navigate', url: resolved });
          }
        } catch (_) {}
      }, true);
      var form = document.getElementById('yt-search-form');
      if (form) {
        form.addEventListener('submit', function(ev) {
          ev.preventDefault();
          var input = document.getElementById('yt-search-input');
          var q = input && typeof input.value === 'string' ? input.value.trim() : '';
          if (!q) return;
          post({ type: 'vortex:navigate', url: 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q) });
        });
      }
    })();
  </script>
</body>
</html>"""
    return html to pageTitle
  }
}
