package com.vortexgx.browser.engine

import org.json.JSONArray
import org.json.JSONObject
import java.net.Inet4Address
import java.net.Inet6Address
import java.net.InetAddress
import java.net.URI

data class RewriteResult(
  val html: String,
  val blockedTrackers: Int,
  val title: String,
)

data class BlockedPageCheck(
  val blocked: Boolean,
  val reason: String,
)

data class ReaderBlock(
  val type: String,
  val text: String,
)

data class ReaderArticle(
  val title: String,
  val byline: String,
  val siteName: String,
  val url: String,
  val blocks: List<ReaderBlock>,
  val wordCount: Int,
) {
  fun toJson(): JSONObject = JSONObject().apply {
    put("title", title)
    put("byline", byline)
    put("siteName", siteName)
    put("url", url)
    put("wordCount", wordCount)
    val arr = JSONArray()
    for (b in blocks) {
      arr.put(JSONObject().apply {
        put("type", b.type)
        put("text", b.text)
      })
    }
    put("blocks", arr)
  }
}

object UrlGuard {
  val TRACKER_HOST_PATTERNS: List<Regex> = listOf(
    Regex("doubleclick\\.net", RegexOption.IGNORE_CASE),
    Regex("googlesyndication\\.com", RegexOption.IGNORE_CASE),
    Regex("google-analytics\\.com", RegexOption.IGNORE_CASE),
    Regex("googletagmanager\\.com", RegexOption.IGNORE_CASE),
    Regex("adservice\\.google\\.", RegexOption.IGNORE_CASE),
    Regex("connect\\.facebook\\.net", RegexOption.IGNORE_CASE),
    Regex("facebook\\.com/tr", RegexOption.IGNORE_CASE),
    Regex("static\\.hotjar\\.com", RegexOption.IGNORE_CASE),
    Regex("cdn\\.taboola\\.com", RegexOption.IGNORE_CASE),
    Regex("widgets\\.outbrain\\.com", RegexOption.IGNORE_CASE),
    Regex("scorecardresearch\\.com", RegexOption.IGNORE_CASE),
    Regex("quantserve\\.com", RegexOption.IGNORE_CASE),
    Regex("amazon-adsystem\\.com", RegexOption.IGNORE_CASE),
    Regex("criteo\\.com", RegexOption.IGNORE_CASE),
    Regex("cdn\\.mxpnl\\.com", RegexOption.IGNORE_CASE),
    Regex("cdn\\.segment\\.com", RegexOption.IGNORE_CASE),
    Regex("clarity\\.ms", RegexOption.IGNORE_CASE),
    Regex("adnxs\\.com", RegexOption.IGNORE_CASE),
    Regex("rubiconproject\\.com", RegexOption.IGNORE_CASE),
    Regex("pubmatic\\.com", RegexOption.IGNORE_CASE),
  )

  private val BLOCKED_HOSTNAMES = setOf(
    "localhost",
    "localhost.localdomain",
    "ip6-localhost",
    "ip6-loopback",
    "metadata.google.internal",
    "metadata",
  )

  private val SAFE_EMBED_HOSTS = listOf(
    Regex("(?:^|\\.)youtube\\.com$", RegexOption.IGNORE_CASE),
    Regex("(?:^|\\.)youtube-nocookie\\.com$", RegexOption.IGNORE_CASE),
    Regex("(?:^|\\.)youtu\\.be$", RegexOption.IGNORE_CASE),
    Regex("(?:^|\\.)vimeo\\.com$", RegexOption.IGNORE_CASE),
    Regex("(?:^|\\.)player\\.vimeo\\.com$", RegexOption.IGNORE_CASE),
    Regex("(?:^|\\.)codepen\\.io$", RegexOption.IGNORE_CASE),
    Regex("(?:^|\\.)codesandbox\\.io$", RegexOption.IGNORE_CASE),
    Regex("(?:^|\\.)openstreetmap\\.org$", RegexOption.IGNORE_CASE),
    Regex("(?:^|\\.)open\\.spotify\\.com$", RegexOption.IGNORE_CASE),
    Regex("(?:^|\\.)w\\.soundcloud\\.com$", RegexOption.IGNORE_CASE),
  )

  private val IPV4_RE = Regex("^(\\d{1,3}\\.){3}\\d{1,3}$")

  private fun isNumericIpLiteral(host: String): Boolean {
    return IPV4_RE.matches(host) || host.contains(':')
  }

  fun isPrivateInetAddress(addr: InetAddress): Boolean {
    if (addr.isAnyLocalAddress || addr.isLoopbackAddress || addr.isLinkLocalAddress ||
      addr.isSiteLocalAddress || addr.isMulticastAddress
    ) {
      return true
    }
    val bytes = addr.address
    if (addr is Inet4Address && bytes.size == 4) {
      val a = bytes[0].toInt() and 0xFF
      val b = bytes[1].toInt() and 0xFF
      val c = bytes[2].toInt() and 0xFF
      if (a == 0) return true
      if (a == 10) return true
      if (a == 100 && b in 64..127) return true
      if (a == 127) return true
      if (a == 169 && b == 254) return true
      if (a == 172 && b in 16..31) return true
      if (a == 192 && b == 168) return true
      if (a == 192 && b == 0 && c == 0) return true
      if (a == 198 && (b == 18 || b == 19)) return true
      if (a >= 224) return true
      return false
    }
    if (addr is Inet6Address && bytes.size == 16) {
      val firstByte = bytes[0].toInt() and 0xFF
      val secondByte = bytes[1].toInt() and 0xFF
      if ((firstByte and 0xFE) == 0xFC) return true // fc00::/7
      if (firstByte == 0xFE && (secondByte and 0xC0) == 0x80) return true // fe80::/10
      if (firstByte == 0xFF) return true // ff00::/8
      if (bytes.all { it.toInt() == 0 }) return true
      if (bytes.take(15).all { it.toInt() == 0 } && bytes[15].toInt() == 1) return true
    }
    return false
  }

  fun isPrivateIp(ip: String): Boolean {
    val normalized = ip.trim().lowercase().removePrefix("[").removeSuffix("]")
    if (!isNumericIpLiteral(normalized)) return true
    return try {
      val addr = InetAddress.getByName(normalized)
      isPrivateInetAddress(addr)
    } catch (_: Exception) {
      true
    }
  }

  fun validateExternalUrl(rawUrl: String): URI {
    val parsed = try {
      URI(rawUrl.trim())
    } catch (_: Exception) {
      throw IllegalArgumentException("Invalid URL format")
    }

    val scheme = parsed.scheme?.lowercase()
    if (scheme != "http" && scheme != "https") {
      throw IllegalArgumentException("Only http and https URLs are allowed")
    }
    if (!parsed.userInfo.isNullOrEmpty()) {
      throw IllegalArgumentException("URLs with embedded credentials are not allowed")
    }
    val host = (parsed.host ?: "").lowercase().removePrefix("[").removeSuffix("]")
    if (host.isEmpty()) {
      throw IllegalArgumentException("URL hostname is required")
    }
    if (BLOCKED_HOSTNAMES.contains(host) ||
      host.endsWith(".localhost") ||
      host.endsWith(".local") ||
      host.endsWith(".internal")
    ) {
      throw IllegalArgumentException("Access to internal or local addresses is blocked")
    }
    if (isNumericIpLiteral(host) && isPrivateIp(host)) {
      throw IllegalArgumentException("Access to private or reserved IP ranges is blocked")
    }
    return parsed
  }

  fun assertPublicDns(hostname: String) {
    val cleanHost = hostname.lowercase().removePrefix("[").removeSuffix("]")
    if (isNumericIpLiteral(cleanHost)) {
      if (isPrivateIp(cleanHost)) {
        throw IllegalArgumentException("Access to private or reserved IP ranges is blocked")
      }
      return
    }
    val records = try {
      InetAddress.getAllByName(cleanHost)
    } catch (_: Exception) {
      throw IllegalArgumentException("Could not resolve hostname")
    }
    if (records.isEmpty()) {
      throw IllegalArgumentException("Could not resolve hostname")
    }
    for (record in records) {
      if (isPrivateInetAddress(record)) {
        throw IllegalArgumentException("Hostname resolved to a private or reserved IP address")
      }
    }
  }

  fun escapeHtmlAttr(value: String): String {
    return value
      .replace("&", "&amp;")
      .replace("\"", "&quot;")
      .replace("'", "&#39;")
      .replace("<", "&lt;")
      .replace(">", "&gt;")
  }

  fun decodeHtmlEntities(input: String): String {
    var out = input
      .replace("&amp;", "&")
      .replace("&lt;", "<")
      .replace("&gt;", ">")
      .replace("&quot;", "\"")
      .replace("&#39;", "'")
      .replace("&#x27;", "'")
      .replace("&#x2F;", "/")
      .replace("&nbsp;", " ")
    out = Regex("&#(\\d+);").replace(out) { m ->
      val code = m.groupValues[1].toIntOrNull()
      if (code != null && code in 1..0xFFFF) code.toChar().toString() else ""
    }
    return out
  }

  fun safeJsonForScript(value: String?): String {
    if (value == null) return "null"
    val sb = StringBuilder(value.length + 16)
    sb.append('"')
    for (ch in value) {
      when (ch) {
        '"' -> sb.append("\\\"")
        '\\' -> sb.append("\\\\")
        '\b' -> sb.append("\\b")
        '\u000C' -> sb.append("\\f")
        '\n' -> sb.append("\\n")
        '\r' -> sb.append("\\r")
        '\t' -> sb.append("\\t")
        '<' -> sb.append("\\u003c")
        '>' -> sb.append("\\u003e")
        '&' -> sb.append("\\u0026")
        '\u2028' -> sb.append("\\u2028")
        '\u2029' -> sb.append("\\u2029")
        else -> if (ch.code < 0x20) {
          sb.append("\\u").append(ch.code.toString(16).padStart(4, '0'))
        } else {
          sb.append(ch)
        }
      }
    }
    sb.append('"')
    return sb.toString()
  }

  fun detectBlockedOrChallengePage(status: Int, html: String): BlockedPageCheck {
    val sample = html.take(64000)
    val hasCfTitle = Regex(
      "<title[^>]*>\\s*(Just a moment\\.\\.\\.|Attention Required!|Checking your browser)",
      RegexOption.IGNORE_CASE
    ).containsMatchIn(sample)
    val hasCfBody = Regex(
      "cdn-cgi/challenge-platform|cf-browser-verification|_cf_chl_opt|Enable JavaScript and cookies to continue",
      RegexOption.IGNORE_CASE
    ).containsMatchIn(sample)

    if ((hasCfTitle || hasCfBody) && (status == 403 || status == 429 || status == 503 || status == 200)) {
      return BlockedPageCheck(
        blocked = true,
        reason = "This website uses an anti-bot security challenge that requires a direct browser session.",
      )
    }

    if (status == 401 || status == 403 || status == 429 || status == 503) {
      val visibleText = html
        .replace(Regex("<script[\\s\\S]*?</script>", RegexOption.IGNORE_CASE), " ")
        .replace(Regex("<style[\\s\\S]*?</style>", RegexOption.IGNORE_CASE), " ")
        .replace(Regex("<[^>]+>"), " ")
        .replace(Regex("\\s+"), " ")
        .trim()

      val looksLikeErrorWall = Regex(
        "Access Denied|Request blocked|blocked by network security|Whoa there, pardner|Bot Protection|Please verify (?:that )?you are a human|Please enable JS and disable any ad blocker|PerimeterX|datadome|captcha",
        RegexOption.IGNORE_CASE
      ).containsMatchIn(sample) || sample.length < 4000 || visibleText.length < 350

      if (looksLikeErrorWall) {
        return BlockedPageCheck(
          blocked = true,
          reason = "The destination server returned HTTP $status and restricted proxied access.",
        )
      }
    }

    return BlockedPageCheck(blocked = false, reason = "")
  }

  private fun isSafeMediaEmbed(rawSrc: String, baseUrl: String): Boolean {
    return try {
      val resolved = URI(baseUrl).resolve(rawSrc)
      val scheme = resolved.scheme?.lowercase()
      if (scheme != "https" && scheme != "http") return false
      val host = resolved.host ?: return false
      SAFE_EMBED_HOSTS.any { it.containsMatchIn(host) }
    } catch (_: Exception) {
      false
    }
  }

  fun rewriteCssRelativeUrls(css: String, cssBaseUrl: String): String {
    val baseUri = try { URI(cssBaseUrl) } catch (_: Exception) { return css }
    val regex = Regex("url\\(\\s*(['\"]?)([^)'\"]+)\\1\\s*\\)", RegexOption.IGNORE_CASE)
    return regex.replace(css) { match ->
      val quote = match.groupValues[1]
      val trimmed = match.groupValues[2].trim()
      if (trimmed.isEmpty() || Regex("^(?:data:|blob:|https?:|#|//)", RegexOption.IGNORE_CASE).containsMatchIn(trimmed)) {
        match.value
      } else {
        try {
          val resolved = baseUri.resolve(trimmed).toString()
          "url($quote$resolved$quote)"
        } catch (_: Exception) {
          match.value
        }
      }
    }
  }

  fun stripTrackersAndRewriteHtml(
    rawHtml: String,
    baseUrl: String,
    blockTrackers: Boolean,
    proxyOrigin: String?,
    sessionId: String?,
  ): RewriteResult {
    var html = rawHtml
    var blockedTrackers = 0
    val assetProxyBase = if (!proxyOrigin.isNullOrEmpty()) "$proxyOrigin/api/proxy/asset" else ""
    val safeSessionParam = if (ScopedCookieJar.isValidSessionId(sessionId)) {
      "&sessionId=${java.net.URLEncoder.encode(sessionId, "UTF-8")}"
    } else ""

    val baseUri = try { URI(baseUrl) } catch (_: Exception) { null }
    val titleMatch = Regex("<title[^>]*>([\\s\\S]*?)</title>", RegexOption.IGNORE_CASE).find(html)
    val title = if (titleMatch != null) {
      decodeHtmlEntities(titleMatch.groupValues[1].replace(Regex("\\s+"), " ").trim())
    } else {
      baseUri?.host ?: "Web Page"
    }

    html = html.replace(
      Regex("<meta[^>]+http-equiv=[\"']?(Content-Security-Policy|X-Frame-Options)[\"']?[^>]*>", RegexOption.IGNORE_CASE),
      ""
    )

    var metaRefreshTarget: String? = null
    html = Regex(
      "<meta[^>]+http-equiv=[\"']?refresh[\"']?[^>]*content=[\"'][^\"']*url=([^\"';\\s]+)[^\"']*[\"'][^>]*>",
      RegexOption.IGNORE_CASE
    ).replace(html) { m ->
      try {
        val target = m.groupValues[1].trim('\'', '"')
        metaRefreshTarget = baseUri?.resolve(target)?.toString()
      } catch (_: Exception) {}
      ""
    }

    html = html.replace(
      Regex("<link\\b[^>]*\\brel=[\"']?(?:modulepreload|preload)[\"']?[^>]*>", RegexOption.IGNORE_CASE),
      ""
    )

    html = Regex("<(?:link|img|script)\\b[^>]*>", RegexOption.IGNORE_CASE).replace(html) { m ->
      m.value.replace(
        Regex("\\s+(?:crossorigin|integrity|nonce)(?:=(?:\"[^\"]*\"|'[^']*'|[^\\s>]+))?", RegexOption.IGNORE_CASE),
        ""
      )
    }

    html = Regex("<(a|area|form)\\b[^>]*>", RegexOption.IGNORE_CASE).replace(html) { m ->
      Regex("\\btarget\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))", RegexOption.IGNORE_CASE).replace(m.value) { tm ->
        val valStr = (tm.groupValues[1].ifEmpty { tm.groupValues[2].ifEmpty { tm.groupValues[3] } }).trim().lowercase()
        if (valStr == "_blank" || (valStr.isNotEmpty() && valStr != "_self" && valStr != "_parent" && valStr != "_top")) {
          "target=\"_self\" data-vortex-newtab=\"1\""
        } else {
          "target=\"_self\""
        }
      }
    }

    html = Regex(
      "<img\\b([^>]*?)\\bdata-(?:lazy-)?src=[\"'](https?://[^\"']+|//[^\"']+|/[^\"']+)[\"']([^>]*)>",
      RegexOption.IGNORE_CASE
    ).replace(html) { m ->
      val before = m.groupValues[1]
      val dataSrc = m.groupValues[2]
      val after = m.groupValues[3]
      val attrs = "$before $after"
      val hasRealSrc = Regex("\\bsrc=[\"'](?!data:|about:|javascript:)[^\"']+[\"']", RegexOption.IGNORE_CASE)
        .containsMatchIn(attrs)
      if (hasRealSrc) {
        m.value
      } else {
        val cleanedBefore = before.replace(Regex("\\bsrc=[\"'][^\"']*[\"']", RegexOption.IGNORE_CASE), "")
        val cleanedAfter = after.replace(Regex("\\bsrc=[\"'][^\"']*[\"']", RegexOption.IGNORE_CASE), "")
        "<img$cleanedBefore src=\"${escapeHtmlAttr(dataSrc)}\"$cleanedAfter>"
      }
    }

    if (blockTrackers) {
      html = Regex(
        "<script\\b[^>]*\\bsrc=[\"']([^\"']+)[\"'][^>]*>[\\s\\S]*?</script>",
        RegexOption.IGNORE_CASE
      ).replace(html) { m ->
        val src = m.groupValues[1]
        if (TRACKER_HOST_PATTERNS.any { it.containsMatchIn(src) }) {
          blockedTrackers += 1
          "<!-- blocked tracker -->"
        } else {
          m.value
        }
      }
    }

    html = Regex(
      "<iframe\\b([^>]*)\\bsrc=[\"']([^\"']+)[\"']([^>]*)>[\\s\\S]*?</iframe>",
      RegexOption.IGNORE_CASE
    ).replace(html) { m ->
      val src = m.groupValues[2]
      if (blockTrackers && TRACKER_HOST_PATTERNS.any { it.containsMatchIn(src) }) {
        blockedTrackers += 1
        "<!-- blocked ad frame -->"
      } else if (isSafeMediaEmbed(src, baseUrl)) {
        m.value
      } else {
        "<!-- nested frame filtered -->"
      }
    }

    if (assetProxyBase.isNotEmpty() && baseUri != null) {
      val enc = { s: String -> java.net.URLEncoder.encode(s, "UTF-8") }
      html = Regex(
        "<script\\b([^>]*\\btype=[\"']module[\"'][^>]*)\\bsrc=[\"']([^\"']+)[\"']([^>]*)>",
        RegexOption.IGNORE_CASE
      ).replace(html) { m ->
        val src = m.groupValues[2]
        try {
          val resolved = baseUri.resolve(src).toString()
          if (resolved.startsWith("http://") || resolved.startsWith("https://")) {
            val proxied = "$assetProxyBase?url=${enc(resolved)}$safeSessionParam"
            "<script${m.groupValues[1]} src=\"${escapeHtmlAttr(proxied)}\"${m.groupValues[3]}>"
          } else m.value
        } catch (_: Exception) { m.value }
      }
      html = Regex(
        "<script\\b([^>]*)\\bsrc=[\"']([^\"']+)[\"']([^>]*\\btype=[\"']module[\"'][^>]*)>",
        RegexOption.IGNORE_CASE
      ).replace(html) { m ->
        val src = m.groupValues[2]
        if (src.startsWith(assetProxyBase)) m.value
        else try {
          val resolved = baseUri.resolve(src).toString()
          if (resolved.startsWith("http://") || resolved.startsWith("https://")) {
            val proxied = "$assetProxyBase?url=${enc(resolved)}$safeSessionParam"
            "<script${m.groupValues[1]} src=\"${escapeHtmlAttr(proxied)}\"${m.groupValues[3]}>"
          } else m.value
        } catch (_: Exception) { m.value }
      }
    }

    html = html.replace(Regex("<base\\b[^>]*>", RegexOption.IGNORE_CASE), "")

    val safeBase = escapeHtmlAttr(baseUrl)
    val bridgeScript = buildBridgeScript(safeBase, baseUrl, assetProxyBase, safeSessionParam, metaRefreshTarget)

    val headMatch = Regex("<head\\b[^>]*>", RegexOption.IGNORE_CASE).find(html)
    val htmlMatch = Regex("<html\\b[^>]*>", RegexOption.IGNORE_CASE).find(html)
    html = when {
      headMatch != null -> html.replaceRange(headMatch.range, "${headMatch.value}\n$bridgeScript")
      htmlMatch != null -> html.replaceRange(htmlMatch.range, "${htmlMatch.value}\n<head>$bridgeScript</head>")
      else -> "<head>$bridgeScript</head>$html"
    }

    return RewriteResult(html = html, blockedTrackers = blockedTrackers, title = title)
  }

  private fun buildBridgeScript(
    safeBase: String,
    baseUrl: String,
    assetProxyBase: String,
    safeSessionParam: String,
    metaRefreshTarget: String?,
  ): String {
    return """
<base href="$safeBase" target="_self" />
<script>
(function() {
  var BASE = ${safeJsonForScript(baseUrl)};
  var ASSET_PROXY = ${safeJsonForScript(assetProxyBase)};
  var SESSION_PARAM = ${safeJsonForScript(safeSessionParam)};
  var REFRESH_TARGET = ${safeJsonForScript(metaRefreshTarget)};

  function postToVortex(payload) {
    try { window.parent.postMessage(payload, '*'); } catch (_) {}
  }

  function resolveHttpUrl(raw) {
    if (!raw || typeof raw !== 'string') return null;
    var trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('#') || /^javascript:|^mailto:|^tel:|^data:|^blob:/i.test(trimmed)) {
      return null;
    }
    try {
      var u = new URL(trimmed, BASE);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
      return u.href;
    } catch (_) {
      return null;
    }
  }

  function toAssetProxyUrl(rawUrl) {
    if (!ASSET_PROXY) return rawUrl;
    if (typeof rawUrl === 'string' && rawUrl.indexOf(ASSET_PROXY) === 0) return rawUrl;
    var resolved = resolveHttpUrl(rawUrl);
    if (!resolved) return rawUrl;
    return ASSET_PROXY + '?url=' + encodeURIComponent(resolved) + SESSION_PARAM;
  }

  if (REFRESH_TARGET) {
    postToVortex({ type: 'vortex:navigate', url: REFRESH_TARGET });
  }

  window.open = function(url, target) {
    var resolved = resolveHttpUrl(url);
    if (resolved) {
      var sameTab = typeof target === 'string' && target.toLowerCase() === '_self';
      postToVortex({ type: sameTab ? 'vortex:navigate' : 'vortex:newtab', url: resolved });
    }
    return null;
  };

  try {
    var origAnchorClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function() {
      var href = this.getAttribute && this.getAttribute('href');
      var resolved = resolveHttpUrl(href);
      if (resolved) {
        var newTab =
          this.getAttribute('data-vortex-newtab') === '1' ||
          (this.getAttribute('target') || '').toLowerCase() === '_blank';
        postToVortex({ type: newTab ? 'vortex:newtab' : 'vortex:navigate', url: resolved });
        return;
      }
      return origAnchorClick.apply(this, arguments);
    };
  } catch (_) {}

  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function() {};
  window.ga = window.ga || function() {};
  window.fbq = window.fbq || function() {};
  window.hj = window.hj || function() {};

  try { void document.cookie; } catch (e) {
    var memCookie = '';
    try {
      Object.defineProperty(document, 'cookie', {
        configurable: true,
        get: function() { return memCookie; },
        set: function(v) { memCookie = String(v || ''); }
      });
    } catch (_) {}
  }

  function makeMemoryStorage() {
    var store = Object.create(null);
    return {
      getItem: function(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
      setItem: function(k, v) { store[String(k)] = String(v); },
      removeItem: function(k) { delete store[k]; },
      clear: function() { store = Object.create(null); },
      key: function(i) { return Object.keys(store)[i] || null; },
      get length() { return Object.keys(store).length; }
    };
  }

  ['localStorage', 'sessionStorage'].forEach(function(prop) {
    try { void window[prop]; } catch (e) {
      try {
        Object.defineProperty(window, prop, { configurable: true, value: makeMemoryStorage() });
      } catch (_) {}
    }
  });

  try { void window.caches; } catch (e) {
    try {
      Object.defineProperty(window, 'caches', {
        configurable: true,
        value: {
          open: function() { return Promise.resolve({ match: function() { return Promise.resolve(undefined); }, put: function() { return Promise.resolve(); }, delete: function() { return Promise.resolve(false); } }); },
          match: function() { return Promise.resolve(undefined); },
          has: function() { return Promise.resolve(false); },
          delete: function() { return Promise.resolve(false); },
          keys: function() { return Promise.resolve([]); }
        }
      });
    } catch (_) {}
  }

  try {
    var origPush = history.pushState;
    var origReplace = history.replaceState;
    history.pushState = function(_state, _title, nextUrl) {
      var resolved = resolveHttpUrl(nextUrl);
      if (resolved) postToVortex({ type: 'vortex:url-sync', url: resolved });
      try { return origPush.apply(history, arguments); } catch (_) {}
    };
    history.replaceState = function(_state, _title, nextUrl) {
      var resolved = resolveHttpUrl(nextUrl);
      if (resolved) postToVortex({ type: 'vortex:url-sync', url: resolved });
      try { return origReplace.apply(history, arguments); } catch (_) {}
    };
  } catch (_) {}

  if (typeof window.fetch === 'function' && ASSET_PROXY) {
    var origFetch = window.fetch.bind(window);
    window.fetch = function(input, init) {
      try {
        var reqUrl = typeof input === 'string' ? input : (input && input.url) || '';
        if (reqUrl && !/^data:|^blob:/i.test(reqUrl)) {
          var proxiedUrl = toAssetProxyUrl(reqUrl);
          if (proxiedUrl !== reqUrl) {
            var nextInit = init ? Object.assign({}, init) : {};
            if (typeof input !== 'string' && input) {
              if (!nextInit.method && input.method) nextInit.method = input.method;
            }
            nextInit.credentials = 'omit';
            return origFetch(proxiedUrl, nextInit).catch(function() {
              return new Response('', { status: 204 });
            });
          }
        }
        return origFetch(input, init).catch(function() {
          return new Response('', { status: 204 });
        });
      } catch (_) {
        return Promise.resolve(new Response('', { status: 204 }));
      }
    };
  }

  try {
    if (ASSET_PROXY && typeof XMLHttpRequest !== 'undefined') {
      var origXhrOpen = XMLHttpRequest.prototype.open;
      XMLHttpRequest.prototype.open = function(method, url) {
        var nextUrl = typeof url === 'string' ? toAssetProxyUrl(url) : url;
        var args = Array.prototype.slice.call(arguments);
        args[1] = nextUrl;
        return origXhrOpen.apply(this, args);
      };
    }
  } catch (_) {}

  window.addEventListener('error', function(ev) { ev.preventDefault(); }, true);
  window.addEventListener('unhandledrejection', function(ev) { ev.preventDefault(); }, true);

  function postMeta() {
    try {
      var textLen = document.body && document.body.innerText ? document.body.innerText.trim().length : 0;
      postToVortex({
        type: 'vortex:meta',
        title: document.title || '',
        url: BASE,
        textLength: textLen
      });
    } catch (e) {}
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', postMeta);
  } else {
    postMeta();
  }
  window.addEventListener('load', postMeta);

  function findLinkElement(start) {
    var el = start;
    while (el && el.tagName !== 'A' && el.tagName !== 'AREA') {
      el = el.parentElement;
    }
    return el;
  }

  function handleLinkActivation(ev, forceNewTab) {
    var el = findLinkElement(ev.target);
    if (!el || !el.getAttribute) return;
    var href = el.getAttribute('href');
    var resolved = resolveHttpUrl(href);
    if (!resolved) return;
    ev.preventDefault();
    ev.stopPropagation();
    var openNewTab =
      forceNewTab ||
      el.getAttribute('data-vortex-newtab') === '1' ||
      (el.getAttribute('target') || '').toLowerCase() === '_blank' ||
      ev.ctrlKey ||
      ev.metaKey ||
      ev.shiftKey;
    postToVortex({ type: openNewTab ? 'vortex:newtab' : 'vortex:navigate', url: resolved });
  }

  document.addEventListener('click', function(ev) {
    if (ev.button !== 0) return;
    handleLinkActivation(ev, false);
  }, true);

  document.addEventListener('auxclick', function(ev) {
    if (ev.button === 1) {
      handleLinkActivation(ev, true);
    }
  }, true);

  document.addEventListener('submit', function(ev) {
    var form = ev.target;
    if (!form || form.tagName !== 'FORM') return;
    var method = (form.getAttribute('method') || 'get').toLowerCase();
    var action = form.getAttribute('action') || BASE;
    var resolvedTarget = resolveHttpUrl(action) || BASE;
    var openNewTab =
      form.getAttribute('data-vortex-newtab') === '1' ||
      (form.getAttribute('target') || '').toLowerCase() === '_blank';

    ev.preventDefault();
    ev.stopPropagation();

    if (method === 'post') {
      try {
        var fdPost = new FormData(form);
        var fields = [];
        fdPost.forEach(function(val, key) {
          if (typeof val === 'string' && fields.length < 100) {
            fields.push([String(key), val]);
          }
        });
        postToVortex({
          type: 'vortex:submit-post',
          url: resolvedTarget,
          fields: fields
        });
      } catch (_) {}
      return;
    }

    try {
      var resolved = new URL(resolvedTarget);
      var fd = new FormData(form);
      fd.forEach(function(val, key) {
        if (typeof val === 'string') resolved.searchParams.set(key, val);
      });
      postToVortex({ type: openNewTab ? 'vortex:newtab' : 'vortex:navigate', url: resolved.href });
    } catch (_) {}
  }, true);

  window.addEventListener('message', function(ev) {
    if (ev.source !== window.parent) return;
    var msg = ev.data;
    if (!msg || typeof msg !== 'object' || msg.type !== 'vortex:autofill') return;
    if (typeof msg.domain !== 'string' || typeof msg.password !== 'string') return;
    try {
      var currentHost = new URL(BASE).hostname.toLowerCase().replace(/^www\./, '');
      var targetDomain = msg.domain.toLowerCase().replace(/^www\./, '');
      if (currentHost !== targetDomain && !currentHost.endsWith('.' + targetDomain)) return;

      var setNativeValue = function(input, val) {
        var setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value');
        if (setter && setter.set) {
          setter.set.call(input, val);
        } else {
          input.value = val;
        }
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
      };

      var inputs = Array.prototype.slice.call(document.querySelectorAll('input'));
      var pwInput = inputs.find(function(el) {
        return el.type === 'password' && !el.disabled && !el.readOnly;
      });
      var userInput = null;
      if (pwInput) {
        var pwIndex = inputs.indexOf(pwInput);
        for (var i = pwIndex - 1; i >= 0; i -= 1) {
          var cand = inputs[i];
          var t = (cand.type || 'text').toLowerCase();
          if ((t === 'email' || t === 'text' || t === 'tel') && !cand.disabled && !cand.readOnly) {
            userInput = cand;
            break;
          }
        }
      } else {
        userInput = inputs.find(function(el) {
          var t = (el.type || 'text').toLowerCase();
          var nameHint = ((el.name || '') + ' ' + (el.id || '') + ' ' + (el.autocomplete || '')).toLowerCase();
          return (t === 'email' || /user|login|email|account/.test(nameHint)) && !el.disabled && !el.readOnly;
        }) || null;
      }

      var filled = false;
      if (userInput && typeof msg.username === 'string' && msg.username) {
        setNativeValue(userInput, msg.username);
        filled = true;
      }
      if (pwInput && msg.password) {
        setNativeValue(pwInput, msg.password);
        filled = true;
      }
      postToVortex({ type: 'vortex:autofill-result', filled: filled });
    } catch (_) {}
  });
})();
</script>""".trimIndent()
  }

  fun extractReadableArticle(rawHtml: String, url: String): ReaderArticle {
    val parsedUrl = URI(url)
    val titleMatch = Regex("<title[^>]*>([\\s\\S]*?)</title>", RegexOption.IGNORE_CASE).find(rawHtml)
    val ogTitleMatch = Regex(
      "<meta[^>]+property=[\"']og:title[\"'][^>]+content=[\"']([^\"']+)[\"']",
      RegexOption.IGNORE_CASE
    ).find(rawHtml)
    val descMatch = Regex(
      "<meta[^>]+name=[\"']description[\"'][^>]+content=[\"']([^\"']+)[\"']",
      RegexOption.IGNORE_CASE
    ).find(rawHtml)

    var cleaned = rawHtml
      .replace(Regex("<script[\\s\\S]*?</script>", RegexOption.IGNORE_CASE), " ")
      .replace(Regex("<style[\\s\\S]*?</style>", RegexOption.IGNORE_CASE), " ")
      .replace(Regex("<noscript[\\s\\S]*?</noscript>", RegexOption.IGNORE_CASE), " ")
      .replace(Regex("<svg[\\s\\S]*?</svg>", RegexOption.IGNORE_CASE), " ")
      .replace(Regex("<nav[\\s\\S]*?</nav>", RegexOption.IGNORE_CASE), " ")
      .replace(Regex("<footer[\\s\\S]*?</footer>", RegexOption.IGNORE_CASE), " ")

    val articleMatch = Regex("<(article|main)\\b[^>]*>([\\s\\S]*?)</\\1>", RegexOption.IGNORE_CASE).find(cleaned)
    if (articleMatch != null) {
      cleaned = articleMatch.groupValues[2]
    }

    val blocks = ArrayList<ReaderBlock>()
    val blockRegex = Regex("<(h1|h2|h3|p|li)\\b(?:[^\"'>]+|\"[^\"]*\"|'[^']*')*>([\\s\\S]*?)</\\1>", RegexOption.IGNORE_CASE)
    val stripTagRegex = Regex("<(?:[^\"'>]+|\"[^\"]*\"|'[^']*')*>")
    for (match in blockRegex.findAll(cleaned)) {
      if (blocks.size >= 120) break
      val tag = match.groupValues[1].lowercase()
      val text = decodeHtmlEntities(
        match.groupValues[2].replace(stripTagRegex, " ").replace(Regex("\\s+"), " ").trim()
      )
      if (text.length < (if (tag == "p") 28 else 4)) continue
      val type = when (tag) {
        "h1" -> "h1"
        "h2", "h3" -> "h2"
        "li" -> "li"
        else -> "p"
      }
      blocks.add(ReaderBlock(type, text))
    }

    val host = parsedUrl.host ?: "article"
    val title = decodeHtmlEntities(
      (ogTitleMatch?.groupValues?.get(1) ?: titleMatch?.groupValues?.get(1) ?: host)
        .replace(Regex("\\s+"), " ")
        .trim()
    )
    val byline = descMatch?.groupValues?.get(1)?.let { decodeHtmlEntities(it.trim()) } ?: ""
    val wordCount = blocks.sumOf { it.text.split(Regex("\\s+")).count { w -> w.isNotEmpty() } }

    return ReaderArticle(
      title = title,
      byline = byline,
      siteName = host.removePrefix("www."),
      url = url,
      blocks = blocks,
      wordCount = wordCount,
    )
  }
}
