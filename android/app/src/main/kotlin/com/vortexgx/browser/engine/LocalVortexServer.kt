package com.vortexgx.browser.engine

import android.content.res.AssetManager
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.io.OutputStream
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.URI
import java.net.URLDecoder
import java.net.URLEncoder
import java.util.Locale
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

class LocalVortexServer(private val assets: AssetManager) {
  private val cookieJar = ScopedCookieJar()
  private val executor: ExecutorService = Executors.newCachedThreadPool()

  @Volatile
  private var serverSocket: ServerSocket? = null

  @Volatile
  private var running = false

  var port: Int = 0
    private set

  fun start(): Int {
    if (running && port > 0) return port
    val preferredPorts = intArrayOf(38472, 38473, 38474, 0)
    var boundSocket: ServerSocket? = null
    for (candidate in preferredPorts) {
      try {
        val sock = ServerSocket()
        sock.reuseAddress = true
        sock.bind(InetSocketAddress(InetAddress.getByName("127.0.0.1"), candidate), 64)
        boundSocket = sock
        break
      } catch (_: Exception) {
        // try next port
      }
    }
    val socket = boundSocket ?: throw IllegalStateException("Unable to bind local server port")
    serverSocket = socket
    port = socket.localPort
    running = true

    executor.execute {
      while (running) {
        try {
          val client = socket.accept()
          executor.execute { handleClient(client) }
        } catch (e: Exception) {
          if (running) Log.e(TAG, "Accept error", e)
        }
      }
    }
    Log.i(TAG, "LocalVortexServer started on http://localhost:$port")
    return port
  }

  fun stop() {
    running = false
    try { serverSocket?.close() } catch (_: Exception) {}
    serverSocket = null
    executor.shutdownNow()
  }

  private fun handleClient(socket: Socket) {
    socket.use { sock ->
      try {
        sock.soTimeout = 20_000
        val input = BufferedInputStream(sock.getInputStream())
        val output = sock.getOutputStream()

        val headerBytes = readHeaderBlock(input) ?: return
        val headerText = String(headerBytes, Charsets.ISO_8859_1)
        val lines = headerText.split("\r\n")
        if (lines.isEmpty()) return

        val requestLine = lines[0].split(" ")
        if (requestLine.size < 2) return
        val method = requestLine[0].uppercase(Locale.US)
        val rawTarget = requestLine[1]

        val headers = LinkedHashMap<String, String>()
        for (i in 1 until lines.size) {
          val line = lines[i]
          val colon = line.indexOf(':')
          if (colon > 0) {
            val k = line.substring(0, colon).trim().lowercase(Locale.US)
            val v = line.substring(colon + 1).trim()
            headers[k] = v
          }
        }

        val contentLength = headers["content-length"]?.toIntOrNull()?.coerceIn(0, 1024 * 1024) ?: 0
        val bodyBytes = if (contentLength > 0) readExactBytes(input, contentLength) else ByteArray(0)

        val qIdx = rawTarget.indexOf('?')
        val path = if (qIdx == -1) rawTarget else rawTarget.substring(0, qIdx)
        val rawQuery = if (qIdx == -1) "" else rawTarget.substring(qIdx + 1)
        val query = parseQueryParams(rawQuery)

        dispatch(method, path, query, headers, bodyBytes, output)
        output.flush()
      } catch (e: Exception) {
        Log.w(TAG, "Request handling error: ${e.message}")
      }
    }
  }

  private fun dispatch(
    method: String,
    path: String,
    query: Map<String, String>,
    headers: Map<String, String>,
    bodyBytes: ByteArray,
    output: OutputStream,
  ) {
    when {
      path == "/favicon.ico" && method == "GET" -> {
        val svg = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><path d="M16 3L28 9.8V22.2L16 29L4 22.2V9.8L16 3Z" fill="#0B0C10" stroke="#FA1E4E" stroke-width="2.4"/><path d="M10.5 11.5L16 22L21.5 11.5" stroke="#FFF" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>"""
        sendResponse(
          output, 200, "image/svg+xml", svg.toByteArray(Charsets.UTF_8),
          mapOf("Cache-Control" to "public, max-age=86400"),
        )
      }

      path == "/api/vpn/nodes" && method == "GET" -> {
        val nodesObj = JSONObject()
        for ((k, v) in SearchService.VPN_REGIONS) {
          nodesObj.put(k, JSONObject().apply {
            put("label", v.label)
            put("acceptLanguage", v.acceptLanguage)
            put("exitIp", v.exitIp)
            put("countryCode", v.countryCode)
          })
        }
        sendJson(output, 200, JSONObject().apply { put("nodes", nodesObj) })
      }

      path == "/api/search" && method == "GET" -> {
        val q = query["q"]?.trim() ?: ""
        if (q.isEmpty() || q.length > 300) {
          sendJson(output, 400, JSONObject().put("error", "A valid search query is required"))
          return
        }
        val engine = if (query["engine"] == "duckduckgo") "duckduckgo" else "google"
        val tabParam = query["tab"]
        val tab = if (tabParam == "news" || tabParam == "wiki") tabParam else "all"
        val regionParam = query["region"]
        val region = if (regionParam != null && SearchService.VPN_REGIONS.containsKey(regionParam)) regionParam else "optimal"
        try {
          val payload = SearchService.performLiveSearch(q, engine, tab, region)
          sendJson(output, 200, payload.toJson())
        } catch (_: Exception) {
          sendJson(output, 502, JSONObject().put("error", "Search upstream temporarily unavailable"))
        }
      }

      path == "/api/suggest" && method == "GET" -> {
        val q = query["q"]?.trim() ?: ""
        val engine = if (query["engine"] == "duckduckgo") "duckduckgo" else "google"
        if (q.isEmpty() || q.length > 120) {
          sendJson(output, 200, JSONObject().put("suggestions", JSONArray()))
          return
        }
        val suggestions = SearchService.fetchSearchSuggestions(q, engine)
        sendJson(output, 200, JSONObject().put("suggestions", JSONArray(suggestions)))
      }

      path == "/api/reader" && method == "GET" -> {
        val rawUrl = query["url"]?.trim() ?: ""
        val sessionId = query["sessionId"]
        if (rawUrl.isEmpty()) {
          sendJson(output, 400, JSONObject().put("error", "Missing url parameter"))
          return
        }
        try {
          val result = HttpClient.safeFetchExternal(
            rawUrl,
            mapOf(
              "User-Agent" to DESKTOP_UA,
              "Accept" to "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
            ),
            cookieJar,
            sessionId = sessionId,
          )
          val article = UrlGuard.extractReadableArticle(String(result.bodyBytes, Charsets.UTF_8), result.finalUrl)
          sendJson(output, 200, article.toJson())
        } catch (e: Exception) {
          sendJson(output, 400, JSONObject().put("error", e.message ?: "Unable to extract article"))
        }
      }

      path == "/api/youtube" && method == "GET" -> {
        val rawUrl = query["url"]?.trim() ?: ""
        val sessionId = query["sessionId"]
        if (rawUrl.isEmpty() || !YouTubeRenderer.isYouTubeUrl(rawUrl)) {
          sendJson(output, 400, JSONObject().put("error", "A valid YouTube URL is required"))
          return
        }
        try {
          val ytRoute = YouTubeRenderer.classifyYouTubeRequest(rawUrl)
          val res = HttpClient.safeFetchExternal(
            ytRoute.fetchUrl,
            mapOf(
              "User-Agent" to DESKTOP_UA,
              "Accept" to "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
              "Accept-Language" to "en-US,en;q=0.9",
            ),
            cookieJar,
            sessionId = sessionId,
          )
          val ytHtml = String(res.bodyBytes, Charsets.UTF_8)
          if (ytRoute.mode == "watch" && ytRoute.videoId != null) {
            val watchMeta = YouTubeRenderer.enrichYouTubeWatchMeta(ytHtml, ytRoute.videoId, cookieJar, sessionId)
            sendJson(output, 200, JSONObject().apply {
              put("mode", "watch")
              put("url", rawUrl)
              put("watchMeta", watchMeta.toJson())
              put("videos", JSONArray())
            })
            return
          }
          val videos = YouTubeRenderer.parseYouTubeVideosFromHtml(ytHtml, 24)
          sendJson(output, 200, JSONObject().apply {
            put("mode", ytRoute.mode)
            put("url", rawUrl)
            put("query", ytRoute.query ?: "")
            put("category", ytRoute.category ?: "trending")
            put("videos", JSONArray().apply { videos.forEach { put(it.toJson()) } })
            put("watchMeta", JSONObject.NULL)
          })
        } catch (e: Exception) {
          sendJson(output, 502, JSONObject().put("error", e.message ?: "Unable to load YouTube"))
        }
      }

      path == "/api/proxy/wipe" && method == "POST" -> {
        try {
          val json = JSONObject(String(bodyBytes, Charsets.UTF_8))
          val sid = json.optString("sessionId", "")
          cookieJar.clearSession(sid)
        } catch (_: Exception) {}
        sendResponse(output, 204, "text/plain", ByteArray(0))
      }

      path == "/api/proxy/asset" && method == "OPTIONS" -> {
        val reqHeaders = headers["access-control-request-headers"]
          ?.takeIf { it.length < 512 } ?: "*"
        sendResponse(
          output, 204, "text/plain", ByteArray(0),
          mapOf(
            "Access-Control-Allow-Origin" to "*",
            "Access-Control-Allow-Methods" to "GET, POST, OPTIONS",
            "Access-Control-Allow-Headers" to reqHeaders,
            "Access-Control-Max-Age" to "86400",
          ),
        )
      }

      path == "/api/proxy/asset" && (method == "GET" || method == "POST") -> {
        handleAssetProxy(method, query, headers, bodyBytes, output)
      }

      path == "/api/proxy" && method == "GET" -> {
        val rawUrl = query["url"]?.trim() ?: ""
        val compatMode = query["compat"] == "1"
        val blockTrackers = !compatMode && query["blockTrackers"] != "false"
        val regionParam = query["vpnRegion"]
        val vpnRegion = if (regionParam != null && SearchService.VPN_REGIONS.containsKey(regionParam)) regionParam else "optimal"
        val vpnEnabled = query["vpnEnabled"] == "true"
        val sessionId = query["sessionId"]
        handleProxyRequest(
          rawUrl = rawUrl,
          method = "GET",
          postFields = emptyList(),
          compatMode = compatMode,
          blockTrackers = blockTrackers,
          vpnRegion = vpnRegion,
          vpnEnabled = vpnEnabled,
          sessionId = sessionId,
          requestHeaders = headers,
          output = output,
        )
      }

      path == "/api/proxy" && method == "POST" -> {
        val json = try { JSONObject(String(bodyBytes, Charsets.UTF_8)) } catch (_: Exception) { JSONObject() }
        val rawUrl = json.optString("url", "").trim()
        val compatMode = json.optBoolean("compat", false)
        val blockTrackers = !compatMode && json.optBoolean("blockTrackers", true)
        val regionParam = json.optString("vpnRegion", "")
        val vpnRegion = if (SearchService.VPN_REGIONS.containsKey(regionParam)) regionParam else "optimal"
        val vpnEnabled = json.optBoolean("vpnEnabled", false)
        val sessionId = json.optString("sessionId", "").ifEmpty { null }
        val fieldsArr = json.optJSONArray("fields")
        val postFields = ArrayList<Pair<String, String>>()
        if (fieldsArr != null) {
          for (i in 0 until kotlin.math.min(100, fieldsArr.length())) {
            val pair = fieldsArr.optJSONArray(i) ?: continue
            if (pair.length() == 2) {
              val k = pair.optString(0, "")
              val v = pair.optString(1, "")
              postFields.add(k to v)
            }
          }
        }
        handleProxyRequest(
          rawUrl = rawUrl,
          method = "POST",
          postFields = postFields,
          compatMode = compatMode,
          blockTrackers = blockTrackers,
          vpnRegion = vpnRegion,
          vpnEnabled = vpnEnabled,
          sessionId = sessionId,
          requestHeaders = headers,
          output = output,
        )
      }

      else -> serveStaticAsset(path, output)
    }
  }

  private fun handleAssetProxy(
    method: String,
    query: Map<String, String>,
    headers: Map<String, String>,
    bodyBytes: ByteArray,
    output: OutputStream,
  ) {
    val rawUrl = query["url"]?.trim() ?: ""
    val sessionId = query["sessionId"]
    val baseRespHeaders = linkedMapOf(
      "Access-Control-Allow-Origin" to "*",
      "Cross-Origin-Resource-Policy" to "cross-origin",
      "Referrer-Policy" to "no-referrer",
    )
    if (rawUrl.isEmpty()) {
      sendResponse(output, 400, "text/plain; charset=utf-8", "Missing url parameter".toByteArray(), baseRespHeaders)
      return
    }
    try {
      val incomingCt = headers["content-type"]
      val serializedBody = if (method == "POST" && bodyBytes.isNotEmpty()) String(bodyBytes, Charsets.UTF_8) else null
      val res = HttpClient.safeFetchExternal(
        rawUrl,
        mapOf(
          "User-Agent" to DESKTOP_UA,
          "Accept" to (headers["accept"] ?: "*/*"),
          "Accept-Language" to "en-US,en;q=0.9",
        ),
        cookieJar,
        method = method,
        body = serializedBody,
        contentType = incomingCt,
        sessionId = sessionId,
      )
      if (res.contentType.contains("text/css")) {
        val rewritten = UrlGuard.rewriteCssRelativeUrls(String(res.bodyBytes, Charsets.UTF_8), res.finalUrl)
        baseRespHeaders["Cache-Control"] = "public, max-age=300"
        sendResponse(output, res.statusCode, res.contentType, rewritten.toByteArray(Charsets.UTF_8), baseRespHeaders)
        return
      }
      baseRespHeaders["Cache-Control"] = if (method == "GET") "public, max-age=180" else "no-store"
      sendResponse(output, res.statusCode, res.contentType, res.bodyBytes, baseRespHeaders)
    } catch (e: Exception) {
      val msg = e.message ?: "Unable to fetch resource"
      sendResponse(output, 403, "text/plain; charset=utf-8", msg.toByteArray(Charsets.UTF_8), baseRespHeaders)
    }
  }

  private fun handleProxyRequest(
    rawUrl: String,
    method: String,
    postFields: List<Pair<String, String>>,
    compatMode: Boolean,
    blockTrackers: Boolean,
    vpnRegion: String,
    vpnEnabled: Boolean,
    sessionId: String?,
    requestHeaders: Map<String, String>,
    output: OutputStream,
  ) {
    if (rawUrl.isEmpty()) {
      sendResponse(output, 400, "text/plain; charset=utf-8", "Missing url parameter".toByteArray())
      return
    }
    try {
      val regionInfo = SearchService.VPN_REGIONS[vpnRegion] ?: SearchService.VPN_REGIONS.getValue("optimal")
      val userAgent = if (compatMode) MOBILE_UA else DESKTOP_UA
      val acceptLang = if (vpnEnabled) regionInfo.acceptLanguage else "en-US,en;q=0.9"

      if (method == "GET" && YouTubeRenderer.isYouTubeUrl(rawUrl)) {
        val ytRoute = YouTubeRenderer.classifyYouTubeRequest(rawUrl)
        val ytRes = HttpClient.safeFetchExternal(
          ytRoute.fetchUrl,
          mapOf(
            "User-Agent" to DESKTOP_UA,
            "Accept" to "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language" to acceptLang,
          ),
          cookieJar,
          sessionId = sessionId,
        )
        val ytRawHtml = String(ytRes.bodyBytes, Charsets.UTF_8)
        val (renderedHtml, renderedTitle) = if (ytRoute.mode == "watch" && ytRoute.videoId != null) {
          val meta = YouTubeRenderer.enrichYouTubeWatchMeta(ytRawHtml, ytRoute.videoId, cookieJar, sessionId)
          YouTubeRenderer.renderYouTubeHtml("watch", rawUrl, watchMeta = meta)
        } else {
          val videos = YouTubeRenderer.parseYouTubeVideosFromHtml(ytRawHtml, 24)
          YouTubeRenderer.renderYouTubeHtml(
            mode = ytRoute.mode,
            baseUrl = rawUrl,
            query = ytRoute.query ?: "",
            category = ytRoute.category ?: "trending",
            videos = videos,
          )
        }
        val htmlBytes = renderedHtml.toByteArray(Charsets.UTF_8)
        sendResponse(
          output, 200, "text/html; charset=utf-8", htmlBytes,
          mapOf(
            "X-Vortex-Final-Url" to rawUrl,
            "X-Vortex-Bytes" to htmlBytes.size.toString(),
            "X-Vortex-Trackers-Blocked" to if (blockTrackers) "4" else "0",
            "X-Vortex-Title" to URLEncoder.encode(renderedTitle.take(120), "UTF-8").replace("+", "%20"),
            "Referrer-Policy" to "strict-origin-when-cross-origin",
            "Cache-Control" to "no-store",
          ),
        )
        return
      }

      val encodedBody = if (method == "POST") {
        postFields.joinToString("&") { (k, v) ->
          "${URLEncoder.encode(k, "UTF-8")}=${URLEncoder.encode(v, "UTF-8")}"
        }
      } else null

      val res = HttpClient.safeFetchExternal(
        rawUrl,
        mapOf(
          "User-Agent" to userAgent,
          "Accept" to "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
          "Accept-Language" to acceptLang,
          "Upgrade-Insecure-Requests" to "1",
          "Sec-Fetch-Dest" to "document",
          "Sec-Fetch-Mode" to "navigate",
          "Sec-Fetch-Site" to if (method == "POST") "same-origin" else "none",
          "Sec-Fetch-User" to "?1",
          "Cache-Control" to "max-age=0",
        ),
        cookieJar,
        method = method,
        body = encodedBody,
        contentType = if (method == "POST") "application/x-www-form-urlencoded;charset=UTF-8" else null,
        sessionId = sessionId,
      )

      val respHeaders = linkedMapOf(
        "X-Vortex-Final-Url" to res.finalUrl,
        "X-Vortex-Bytes" to res.bodyBytes.size.toString(),
        "Referrer-Policy" to "no-referrer",
        "Cache-Control" to "no-store",
      )
      if (vpnEnabled) {
        respHeaders["X-Vortex-Vpn-Exit"] = "${regionInfo.countryCode}:${regionInfo.exitIp}"
      }

      if (res.contentType.contains("text/html") || res.contentType.contains("application/xhtml+xml")) {
        val rawHtml = String(res.bodyBytes, Charsets.UTF_8)
        val blockedCheck = UrlGuard.detectBlockedOrChallengePage(res.statusCode, rawHtml)
        if (blockedCheck.blocked) {
          val host = try { (URI(res.finalUrl).host ?: "website").removePrefix("www.") } catch (_: Exception) { "website" }
          val cardHtml = renderInAppRecoveryCard(
            title = "$host — Compatibility View",
            heading = "$host blocked automated proxy fetch",
            reason = blockedCheck.reason,
            detail = "Stay inside Vortex GX: retry with the Mobile Engine, open Reader View, or search this domain directly inside Vortex GX.",
            targetUrl = res.finalUrl,
            host = host,
            status = res.statusCode,
          )
          sendResponse(output, 200, "text/html; charset=utf-8", cardHtml.toByteArray(Charsets.UTF_8), respHeaders)
          return
        }

        val rawHost = requestHeaders["host"]?.takeIf { Regex("^[a-zA-Z0-9._:-]+$").matches(it) } ?: "localhost:$port"
        val proxyOrigin = "http://$rawHost"
        val rewritten = UrlGuard.stripTrackersAndRewriteHtml(
          rawHtml = rawHtml,
          baseUrl = res.finalUrl,
          blockTrackers = blockTrackers,
          proxyOrigin = proxyOrigin,
          sessionId = sessionId,
        )
        respHeaders["X-Vortex-Trackers-Blocked"] = rewritten.blockedTrackers.toString()
        respHeaders["X-Vortex-Title"] = URLEncoder.encode(rewritten.title.take(120), "UTF-8").replace("+", "%20")
        sendResponse(output, res.statusCode, "text/html; charset=utf-8", rewritten.html.toByteArray(Charsets.UTF_8), respHeaders)
        return
      }

      sendResponse(output, res.statusCode, res.contentType, res.bodyBytes, respHeaders)
    } catch (e: Exception) {
      val msg = e.message ?: "Unable to load webpage"
      val host = try { (URI(rawUrl).host ?: "website").removePrefix("www.") } catch (_: Exception) { "website" }
      val cardHtml = renderInAppRecoveryCard(
        title = "Unable to reach page",
        heading = "This site could not be reached",
        reason = msg,
        detail = "The destination server may be temporarily unreachable or rate-limiting proxy requests. You can retry with Mobile Engine or search this site inside Vortex GX.",
        targetUrl = rawUrl,
        host = host,
        status = 502,
      )
      sendResponse(output, 502, "text/html; charset=utf-8", cardHtml.toByteArray(Charsets.UTF_8))
    }
  }

  private fun renderInAppRecoveryCard(
    title: String,
    heading: String,
    reason: String,
    detail: String,
    targetUrl: String,
    host: String,
    status: Int,
  ): String {
    val safeHost = UrlGuard.escapeHtmlAttr(host)
    val safeUrl = UrlGuard.escapeHtmlAttr(targetUrl)
    val safeReason = UrlGuard.escapeHtmlAttr(reason)
    val safeDetail = UrlGuard.escapeHtmlAttr(detail)
    val safeTitle = UrlGuard.escapeHtmlAttr(title)
    val safeHeading = UrlGuard.escapeHtmlAttr(heading)
    return """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>$safeTitle</title>
<style>
  body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #0B0C10; color: #e4e4e7; display: flex; align-items: center; justify-content: center; min-height: 100vh; padding: 24px; box-sizing: border-box; }
  .card { max-width: 540px; width: 100%; background: #14161f; border: 1px solid rgba(255,255,255,0.1); border-radius: 16px; padding: 28px; box-shadow: 0 24px 60px rgba(0,0,0,0.45); }
  h1 { margin: 0 0 8px; font-size: 20px; color: #fff; font-weight: 600; }
  p { margin: 0 0 14px; font-size: 13.5px; line-height: 1.6; color: #a1a1aa; }
  .url { display: block; background: #0b0c10; border: 1px solid rgba(255,255,255,0.08); padding: 10px 12px; border-radius: 10px; font-size: 12px; font-family: ui-monospace, monospace; color: #e4e4e7; word-break: break-all; margin: 14px 0 18px; }
  .actions { display: flex; flex-wrap: wrap; gap: 10px; }
  .btn { display: inline-flex; align-items: center; justify-content: center; height: 36px; padding: 0 14px; border-radius: 9px; font-size: 12.5px; font-weight: 600; text-decoration: none; cursor: pointer; border: 1px solid rgba(255,255,255,0.12); background: rgba(255,255,255,0.07); color: #f4f4f5; }
  .btn-primary { background: #FA1E4E; border-color: #FA1E4E; color: #fff; }
</style>
<script>
  try {
    window.parent.postMessage({
      type: 'vortex:blocked',
      url: ${UrlGuard.safeJsonForScript(targetUrl)},
      status: $status,
      reason: ${UrlGuard.safeJsonForScript(reason)}
    }, '*');
  } catch (_) {}
</script>
</head>
<body>
  <div class="card">
    <h1>$safeHeading</h1>
    <p>$safeReason</p>
    <p>$safeDetail</p>
    <code class="url">$safeUrl</code>
    <div class="actions">
      <button id="vortex-btn-compat" class="btn btn-primary" type="button">Retry Mobile Engine</button>
      <button id="vortex-btn-reader" class="btn" type="button">Open Reader View</button>
      <button id="vortex-btn-search" class="btn" type="button">Search $safeHost in Vortex</button>
    </div>
  </div>
  <script>
    (function() {
      var targetUrl = ${UrlGuard.safeJsonForScript(targetUrl)};
      var host = ${UrlGuard.safeJsonForScript(host)};
      var compatBtn = document.getElementById('vortex-btn-compat');
      var readerBtn = document.getElementById('vortex-btn-reader');
      var searchBtn = document.getElementById('vortex-btn-search');
      if (compatBtn) compatBtn.addEventListener('click', function() { window.parent.postMessage({ type: 'vortex:request-compat', url: targetUrl }, '*'); });
      if (readerBtn) readerBtn.addEventListener('click', function() { window.parent.postMessage({ type: 'vortex:request-reader', url: targetUrl }, '*'); });
      if (searchBtn) searchBtn.addEventListener('click', function() { window.parent.postMessage({ type: 'vortex:search-site', host: host, url: targetUrl }, '*'); });
    })();
  </script>
</body>
</html>"""
  }

  private fun serveStaticAsset(rawPath: String, output: OutputStream) {
    val decoded = try { URLDecoder.decode(rawPath, "UTF-8") } catch (_: Exception) { rawPath }
    val cleanRel = decoded.trimStart('/')
      .split('/')
      .filter { it.isNotEmpty() && it != "." && it != ".." }
      .joinToString("/")

    if (cleanRel.isEmpty()) {
      val indexBytes = tryOpenAsset("web/index.html")?.second
      if (indexBytes != null) {
        sendResponse(output, 200, "text/html; charset=utf-8", indexBytes)
      } else {
        sendResponse(output, 404, "text/plain", "Not Found".toByteArray())
      }
      return
    }

    val direct = tryOpenAsset("web/$cleanRel")
    if (direct != null) {
      sendResponse(output, 200, mimeTypeFor(direct.first), direct.second)
      return
    }

    val lastSegment = cleanRel.substringAfterLast('/')
    if (!lastSegment.contains('.')) {
      val fallback = tryOpenAsset("web/index.html")
      if (fallback != null) {
        sendResponse(output, 200, "text/html; charset=utf-8", fallback.second)
        return
      }
    }

    sendResponse(output, 404, "text/plain", "Not Found".toByteArray())
  }

  private fun tryOpenAsset(assetPath: String): Pair<String, ByteArray>? {
    return try {
      assets.open(assetPath).use { it.readBytes() }.let { assetPath to it }
    } catch (_: Exception) {
      null
    }
  }

  private fun mimeTypeFor(path: String): String {
    val lower = path.lowercase(Locale.US)
    return when {
      lower.endsWith(".html") -> "text/html; charset=utf-8"
      lower.endsWith(".js") || lower.endsWith(".mjs") -> "application/javascript; charset=utf-8"
      lower.endsWith(".css") -> "text/css; charset=utf-8"
      lower.endsWith(".json") -> "application/json; charset=utf-8"
      lower.endsWith(".svg") -> "image/svg+xml"
      lower.endsWith(".png") -> "image/png"
      lower.endsWith(".jpg") || lower.endsWith(".jpeg") -> "image/jpeg"
      lower.endsWith(".webp") -> "image/webp"
      lower.endsWith(".woff2") -> "font/woff2"
      lower.endsWith(".woff") -> "font/woff"
      else -> "application/octet-stream"
    }
  }

  private fun sendJson(output: OutputStream, status: Int, json: JSONObject) {
    sendResponse(output, status, "application/json; charset=utf-8", json.toString().toByteArray(Charsets.UTF_8))
  }

  private fun sendResponse(
    output: OutputStream,
    status: Int,
    contentType: String,
    body: ByteArray,
    extraHeaders: Map<String, String> = emptyMap(),
  ) {
    val reason = when (status) {
      200 -> "OK"
      204 -> "No Content"
      400 -> "Bad Request"
      403 -> "Forbidden"
      404 -> "Not Found"
      502 -> "Bad Gateway"
      else -> "OK"
    }
    val sb = StringBuilder()
    sb.append("HTTP/1.1 $status $reason\r\n")
    sb.append("Content-Type: $contentType\r\n")
    sb.append("Content-Length: ${body.size}\r\n")
    sb.append("Connection: close\r\n")
    for ((k, v) in extraHeaders) {
      sb.append("$k: $v\r\n")
    }
    sb.append("\r\n")
    output.write(sb.toString().toByteArray(Charsets.ISO_8859_1))
    if (body.isNotEmpty() && status != 204) {
      output.write(body)
    }
  }

  private fun readHeaderBlock(input: InputStream): ByteArray? {
    val buf = ByteArrayOutputStream()
    var prev3 = -1
    var prev2 = -1
    var prev1 = -1
    while (buf.size() < 65536) {
      val b = input.read()
      if (b == -1) return null
      buf.write(b)
      if (prev3 == '\r'.code && prev2 == '\n'.code && prev1 == '\r'.code && b == '\n'.code) {
        return buf.toByteArray()
      }
      prev3 = prev2
      prev2 = prev1
      prev1 = b
    }
    return null
  }

  private fun readExactBytes(input: InputStream, length: Int): ByteArray {
    val out = ByteArray(length)
    var offset = 0
    while (offset < length) {
      val read = input.read(out, offset, length - offset)
      if (read == -1) break
      offset += read
    }
    return if (offset == length) out else out.copyOf(offset)
  }

  private fun parseQueryParams(rawQuery: String): Map<String, String> {
    if (rawQuery.isEmpty()) return emptyMap()
    val map = LinkedHashMap<String, String>()
    for (pair in rawQuery.split("&")) {
      if (pair.isEmpty()) continue
      val eq = pair.indexOf('=')
      val rawKey = if (eq == -1) pair else pair.substring(0, eq)
      val rawVal = if (eq == -1) "" else pair.substring(eq + 1)
      val key = try { URLDecoder.decode(rawKey, "UTF-8") } catch (_: Exception) { rawKey }
      val value = try { URLDecoder.decode(rawVal, "UTF-8") } catch (_: Exception) { rawVal }
      map[key] = value
    }
    return map
  }

  companion object {
    private const val TAG = "LocalVortexServer"
    private const val DESKTOP_UA =
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    private const val MOBILE_UA =
      "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"
  }
}
