package com.vortexgx.browser.engine

import android.util.Base64
import okhttp3.Request
import org.json.JSONArray
import org.json.JSONObject
import java.net.URI
import java.net.URLEncoder
import java.text.NumberFormat
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit
import kotlin.math.pow

data class VpnRegionInfo(
  val label: String,
  val acceptLanguage: String,
  val exitIp: String,
  val countryCode: String,
)

data class SearchResultItem(
  val id: String,
  val title: String,
  val url: String,
  val displayUrl: String,
  val snippet: String,
  val source: String,
  val publishedAt: String? = null,
) {
  fun toJson(): JSONObject = JSONObject().apply {
    put("id", id)
    put("title", title)
    put("url", url)
    put("displayUrl", displayUrl)
    put("snippet", snippet)
    put("source", source)
    if (publishedAt != null) put("publishedAt", publishedAt)
  }
}

data class KnowledgePanel(
  val title: String,
  val subtitle: String,
  val summary: String,
  val url: String,
  val source: String,
) {
  fun toJson(): JSONObject = JSONObject().apply {
    put("title", title)
    put("subtitle", subtitle)
    put("summary", summary)
    put("url", url)
    put("source", source)
  }
}

data class InstantCalc(
  val expression: String,
  val result: String,
) {
  fun toJson(): JSONObject = JSONObject().apply {
    put("expression", expression)
    put("result", result)
  }
}

data class SearchResponsePayload(
  val engine: String,
  val query: String,
  val tab: String,
  val region: String,
  val elapsedMs: Long,
  val results: List<SearchResultItem>,
  val knowledgePanel: KnowledgePanel?,
  val instantCalc: InstantCalc?,
  val directSearchUrl: String,
  val liveSourcesUsed: List<String>,
) {
  fun toJson(): JSONObject = JSONObject().apply {
    put("engine", engine)
    put("query", query)
    put("tab", tab)
    put("region", region)
    put("elapsedMs", elapsedMs)
    put("results", JSONArray().apply { results.forEach { put(it.toJson()) } })
    put("knowledgePanel", knowledgePanel?.toJson() ?: JSONObject.NULL)
    put("instantCalc", instantCalc?.toJson() ?: JSONObject.NULL)
    put("directSearchUrl", directSearchUrl)
    put("liveSourcesUsed", JSONArray(liveSourcesUsed))
  }
}

object SearchService {
  val VPN_REGIONS: Map<String, VpnRegionInfo> = linkedMapOf(
    "optimal" to VpnRegionInfo("Optimal Location", "en-US,en;q=0.9", "185.216.34.92", "NL"),
    "americas_ny" to VpnRegionInfo("Americas — New York", "en-US,en;q=0.9", "198.54.132.47", "US"),
    "europe_ams" to VpnRegionInfo("Europe — Amsterdam", "en-GB,nl;q=0.8,en;q=0.7", "185.216.34.118", "NL"),
    "europe_zur" to VpnRegionInfo("Europe — Zurich", "de-CH,en-GB;q=0.8,en;q=0.7", "178.197.248.61", "CH"),
    "asia_sgp" to VpnRegionInfo("Asia — Singapore", "en-SG,en;q=0.9", "103.214.20.84", "SG"),
    "asia_tyo" to VpnRegionInfo("Asia — Tokyo", "ja-JP,en-US;q=0.8,en;q=0.7", "153.126.194.29", "JP"),
  )

  private val STOP_WORDS = setOf(
    "the", "and", "for", "with", "that", "this", "from", "what", "how", "why", "who", "where",
    "when", "best", "top", "new", "free", "online", "official", "website", "site", "page",
    "near", "about", "into", "your",
  )

  private const val SEARCH_CACHE_TTL_MS = 180_000L
  private const val SEARCH_CACHE_MAX_ENTRIES = 120
  private data class CacheEntry(val expiresAt: Long, val payload: SearchResponsePayload)
  private val searchCache = LinkedHashMap<String, CacheEntry>()

  private const val DESKTOP_UA =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"

  private fun enc(s: String): String = URLEncoder.encode(s, "UTF-8")

  fun tryEvaluateMath(query: String): InstantCalc? {
    val cleaned = query.trim()
    if (!Regex("^[0-9+\\-*/().%\\s^]+$").matches(cleaned)) return null
    if (!Regex("[+\\-*/^%]").containsMatchIn(cleaned)) return null
    if (cleaned.length > 64) return null

    return try {
      val str = cleaned.replace(Regex("\\s+"), "")
      var index = 0

      fun peek(): Char = if (index < str.length) str[index] else '\u0000'

      lateinit var parseExpression: () -> Double
      lateinit var parseTerm: () -> Double
      lateinit var parsePower: () -> Double
      lateinit var parseUnary: () -> Double
      lateinit var parsePrimary: () -> Double

      parsePrimary = {
        if (peek() == '(') {
          index++
          val v = parseExpression()
          if (peek() != ')') throw IllegalArgumentException("Missing closing parenthesis")
          index++
          v
        } else {
          val start = index
          while (peek() in '0'..'9' || peek() == '.') index++
          if (start == index) throw IllegalArgumentException("Unexpected token")
          val num = str.substring(start, index).toDouble()
          if (!num.isFinite()) throw IllegalArgumentException("Invalid number")
          num
        }
      }

      parseUnary = {
        when (peek()) {
          '-' -> { index++; -parseUnary() }
          '+' -> { index++; parseUnary() }
          else -> parsePrimary()
        }
      }

      parsePower = {
        var base = parseUnary()
        if (peek() == '^') {
          index++
          val exp = parsePower()
          base = base.pow(exp)
        }
        base
      }

      parseTerm = {
        var value = parsePower()
        while (peek() == '*' || peek() == '/' || peek() == '%') {
          val op = str[index++]
          val right = parsePower()
          value = when (op) {
            '*' -> value * right
            '/' -> {
              if (right == 0.0) throw ArithmeticException("Division by zero")
              value / right
            }
            else -> value % right
          }
        }
        value
      }

      parseExpression = {
        var value = parseTerm()
        while (peek() == '+' || peek() == '-') {
          val op = str[index++]
          val right = parseTerm()
          value = if (op == '+') value + right else value - right
        }
        value
      }

      val evaluated = parseExpression()
      if (index != str.length || !evaluated.isFinite()) return null

      val formatted = if (evaluated % 1.0 == 0.0 && kotlin.math.abs(evaluated) <= Long.MAX_VALUE.toDouble()) {
        NumberFormat.getNumberInstance(Locale.US).format(evaluated.toLong())
      } else {
        val rounded = (Math.round(evaluated * 1_000_000.0) / 1_000_000.0)
        if (rounded % 1.0 == 0.0) rounded.toLong().toString() else rounded.toString()
      }
      InstantCalc(cleaned, formatted)
    } catch (_: Exception) {
      null
    }
  }

  private fun formatDisplayUrl(rawUrl: String): String {
    return try {
      val parsed = URI(rawUrl)
      val path = parsed.rawPath ?: ""
      val cleanPath = if (path == "/") "" else path.trimEnd('/')
      val truncated = if (cleanPath.length > 44) "${cleanPath.take(44)}…" else cleanPath
      "${(parsed.host ?: "").removePrefix("www.")}$truncated"
    } catch (_: Exception) {
      rawUrl
    }
  }

  private fun extractDomainLabel(rawUrl: String): String {
    return try {
      (URI(rawUrl).host ?: "Web").removePrefix("www.")
    } catch (_: Exception) {
      "Web"
    }
  }

  private fun decodeBingRedirectUrl(rawUrl: String): String {
    return try {
      val queryStr = URI(rawUrl).rawQuery ?: return rawUrl
      val uParam = queryStr.split("&")
        .firstOrNull { it.startsWith("u=") }
        ?.substringAfter("u=")
        ?.let { java.net.URLDecoder.decode(it, "UTF-8") }
      if (uParam != null && uParam.startsWith("a1")) {
        val b64 = uParam.substring(2).replace('-', '+').replace('_', '/')
        val padded = when (b64.length % 4) {
          2 -> "$b64=="
          3 -> "$b64="
          else -> b64
        }
        val decoded = String(Base64.decode(padded, Base64.DEFAULT), Charsets.UTF_8)
          .replace(Regex("[\uFEFF\u200B-\u200D]"), "")
          .trim()
        if (decoded.startsWith("http://") || decoded.startsWith("https://")) decoded else rawUrl
      } else rawUrl
    } catch (_: Exception) {
      rawUrl
    }
  }

  private fun extractBingNewsRealUrl(rawUrl: String): String {
    return try {
      val queryStr = URI(rawUrl).rawQuery ?: return rawUrl
      val direct = queryStr.split("&")
        .firstOrNull { it.startsWith("url=") }
        ?.substringAfter("url=")
        ?.let { java.net.URLDecoder.decode(it, "UTF-8") }
      if (direct != null && (direct.startsWith("http://") || direct.startsWith("https://"))) direct else rawUrl
    } catch (_: Exception) {
      rawUrl
    }
  }

  private fun extractQueryKeywords(query: String): List<String> {
    val cleaned = query.lowercase()
      .replace(Regex("\\bsite:[^\\s]+")) { it.value.substring(5) }
      .replace(Regex("[^a-z0-9.]+"), " ")
      .trim()
    val rawTokens = cleaned.split(Regex("\\s+")).filter { it.length >= 2 }
    val meaningful = rawTokens.filter { !STOP_WORDS.contains(it) && !Regex("^\\d{4}$").matches(it) }
    return meaningful.ifEmpty { rawTokens }
  }

  private fun isItemRelevantToQuery(query: String, title: String, url: String, snippet: String): Boolean {
    val keywords = extractQueryKeywords(query)
    if (keywords.isEmpty()) return true
    val haystack = "$title $url $snippet".lowercase()
    return keywords.any { kw ->
      val root = kw.replace(Regex("\\.(com|org|net|io|dev|ai|co)$", RegexOption.IGNORE_CASE), "")
      haystack.contains(kw) || (root.length >= 3 && haystack.contains(root))
    }
  }

  private fun isResultSetRelevant(query: String, items: List<SearchResultItem>): Boolean {
    if (items.isEmpty()) return false
    val sample = items.take(6)
    val matched = sample.count { isItemRelevantToQuery(query, it.title, it.url, it.snippet) }
    val threshold = kotlin.math.max(1, kotlin.math.ceil(sample.size * 0.4).toInt())
    return matched >= threshold
  }

  private fun isTechnicalQuery(query: String): Boolean {
    return Regex(
      "\\b(react|vue|angular|svelte|next\\.?js|node\\.?js|typescript|javascript|python|rust|golang|java|c\\+\\+|css|html|sql|postgres|docker|kubernetes|git|github|npm|api|sdk|docs|documentation|tutorial|error|exception|linux|bash|tailwind|vite|webpack|firebase|graphql|http|regex|algorithm|code|programming|developer|library|framework|stackoverflow)\\b",
      RegexOption.IGNORE_CASE
    ).containsMatchIn(query)
  }

  private fun fetchText(
    url: String,
    headers: Map<String, String> = emptyMap(),
    timeoutMs: Long = 4500L,
  ): Pair<Int, String>? {
    return try {
      val client = HttpClient.searchClient.newBuilder()
        .connectTimeout(timeoutMs, TimeUnit.MILLISECONDS)
        .readTimeout(timeoutMs, TimeUnit.MILLISECONDS)
        .build()
      val builder = Request.Builder().url(url).header("User-Agent", DESKTOP_UA)
      headers.forEach { (k, v) -> builder.header(k, v) }
      client.newCall(builder.build()).execute().use { resp ->
        val bodyStr = resp.body?.string() ?: ""
        resp.code to bodyStr
      }
    } catch (_: Exception) {
      null
    }
  }

  private fun fetchDuckDuckGoHtmlResults(query: String, acceptLanguage: String): List<SearchResultItem> {
    val resp = fetchText(
      "https://html.duckduckgo.com/html/?q=${enc(query)}",
      mapOf("Accept-Language" to acceptLanguage, "Accept" to "text/html,application/xhtml+xml"),
      4500L,
    ) ?: return emptyList()
    if (resp.first != 200) return emptyList()
    val html = resp.second
    val items = ArrayList<SearchResultItem>()
    val blocks = html.split(Regex("<div[^>]+class=\"[^\"]*\\bresult\\s+results_links\\b[^\"]*\"[^>]*>", RegexOption.IGNORE_CASE))
      .drop(1)

    for (block in blocks) {
      if (items.size >= 10) break
      val linkMatch =
        Regex("<a[^>]+class=\"[^\"]*\\bresult__a\\b[^\"]*\"[^>]+href=\"([^\"]+)\"[^>]*>([\\s\\S]*?)</a>", RegexOption.IGNORE_CASE).find(block)
          ?: Regex("<a[^>]+href=\"([^\"]+)\"[^>]+class=\"[^\"]*\\bresult__a\\b[^\"]*\"[^>]*>([\\s\\S]*?)</a>", RegexOption.IGNORE_CASE).find(block)
          ?: continue

      var href = UrlGuard.decodeHtmlEntities(linkMatch.groupValues[1])
      if (href.contains("uddg=")) {
        try {
          val normalized = if (href.startsWith("//")) "https:$href" else href
          val uri = URI("https://duckduckgo.com").resolve(normalized)
          val uddg = uri.rawQuery?.split("&")?.firstOrNull { it.startsWith("uddg=") }
            ?.substringAfter("uddg=")?.let { java.net.URLDecoder.decode(it, "UTF-8") }
          if (!uddg.isNullOrEmpty()) href = uddg
        } catch (_: Exception) {}
      }
      if (!href.startsWith("http://") && !href.startsWith("https://")) continue
      if (href.contains("duckduckgo.com/y.js")) continue

      val title = UrlGuard.decodeHtmlEntities(
        linkMatch.groupValues[2].replace(Regex("<[^>]+>"), "").replace(Regex("\\s+"), " ").trim()
      )
      if (title.isEmpty()) continue
      val snippetMatch = Regex(
        "<(?:a|div)[^>]+class=\"[^\"]*\\bresult__snippet\\b[^\"]*\"[^>]*>([\\s\\S]*?)</(?:a|div)>",
        RegexOption.IGNORE_CASE
      ).find(block)
      val snippet = snippetMatch?.groupValues?.get(1)?.let {
        UrlGuard.decodeHtmlEntities(it.replace(Regex("<[^>]+>"), "").replace(Regex("\\s+"), " ").trim())
      } ?: ""

      items.add(
        SearchResultItem(
          id = "ddg-${items.size}",
          title = title,
          url = href,
          displayUrl = formatDisplayUrl(href),
          snippet = snippet.ifEmpty { "Visit $title on ${extractDomainLabel(href)}." },
          source = extractDomainLabel(href),
        )
      )
    }
    return if (isResultSetRelevant(query, items)) items else emptyList()
  }

  private fun fetchBingWebResults(query: String, acceptLanguage: String): List<SearchResultItem> {
    val resp = fetchText(
      "https://www.bing.com/search?q=${enc(query)}&setlang=en-US&cc=US",
      mapOf("Accept-Language" to acceptLanguage, "Accept" to "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"),
      4500L,
    ) ?: return emptyList()
    if (resp.first !in 200..299) return emptyList()
    val html = resp.second
    val blocks = html.split(Regex("<li[^>]+class=\"[^\"]*\\bb_algo\\b[^\"]*\"[^>]*>", RegexOption.IGNORE_CASE)).drop(1)
    val items = ArrayList<SearchResultItem>()

    for (block in blocks) {
      if (items.size >= 10) break
      val linkMatch = Regex("<h2[^>]*>[\\s\\S]*?<a[^>]+href=\"([^\"]+)\"[^>]*>([\\s\\S]*?)</a>", RegexOption.IGNORE_CASE).find(block)
        ?: continue
      val rawHref = UrlGuard.decodeHtmlEntities(linkMatch.groupValues[1])
      val realUrl = decodeBingRedirectUrl(rawHref)
      if (!realUrl.startsWith("http://") && !realUrl.startsWith("https://")) continue
      if (Regex("^https?://(www\\.)?bing\\.com/ck/", RegexOption.IGNORE_CASE).containsMatchIn(realUrl)) continue

      val title = UrlGuard.decodeHtmlEntities(
        linkMatch.groupValues[2].replace(Regex("<[^>]+>"), "").replace(Regex("\\s+"), " ").trim()
      )
      if (title.isEmpty()) continue
      val snippetMatch =
        Regex("<div[^>]+class=\"[^\"]*\\bb_caption\\b[^\"]*\"[^>]*>[\\s\\S]*?<p[^>]*>([\\s\\S]*?)</p>", RegexOption.IGNORE_CASE).find(block)
          ?: Regex("<p[^>]*>([\\s\\S]*?)</p>", RegexOption.IGNORE_CASE).find(block)
      val snippet = snippetMatch?.groupValues?.get(1)?.let {
        UrlGuard.decodeHtmlEntities(it.replace(Regex("<[^>]+>"), "").replace(Regex("\\s+"), " ").trim())
      } ?: ""

      items.add(
        SearchResultItem(
          id = "bing-${items.size}",
          title = title,
          url = realUrl,
          displayUrl = formatDisplayUrl(realUrl),
          snippet = snippet.ifEmpty { "Explore $title at ${extractDomainLabel(realUrl)}." },
          source = extractDomainLabel(realUrl),
        )
      )
    }
    if (!isResultSetRelevant(query, items)) return emptyList()
    return items.filter { isItemRelevantToQuery(query, it.title, it.url, it.snippet) }
  }

  private fun fetchBingNewsResults(query: String): List<SearchResultItem> {
    val resp = fetchText(
      "https://www.bing.com/news/search?q=${enc(query)}&format=rss&mkt=en-US",
      mapOf("Accept" to "application/rss+xml,application/xml,text/xml"),
      4500L,
    ) ?: return emptyList()
    if (resp.first !in 200..299) return emptyList()
    val rawItems = Regex("<item>[\\s\\S]*?</item>", RegexOption.IGNORE_CASE).findAll(resp.second)
    val items = ArrayList<SearchResultItem>()
    val rfc822 = SimpleDateFormat("EEE, dd MMM yyyy HH:mm:ss Z", Locale.US)
    val isoDate = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { timeZone = TimeZone.getTimeZone("UTC") }

    for (rawMatch in rawItems) {
      if (items.size >= 10) break
      val raw = rawMatch.value
      val titleMatch = Regex("<title>([\\s\\S]*?)</title>", RegexOption.IGNORE_CASE).find(raw) ?: continue
      val linkMatch = Regex("<link>([\\s\\S]*?)</link>", RegexOption.IGNORE_CASE).find(raw) ?: continue
      val descMatch = Regex("<description>([\\s\\S]*?)</description>", RegexOption.IGNORE_CASE).find(raw)
      val pubMatch = Regex("<pubDate>([\\s\\S]*?)</pubDate>", RegexOption.IGNORE_CASE).find(raw)
      val sourceMatch = Regex("<News:Source>([\\s\\S]*?)</News:Source>", RegexOption.IGNORE_CASE).find(raw)

      val realUrl = extractBingNewsRealUrl(UrlGuard.decodeHtmlEntities(linkMatch.groupValues[1].trim()))
      if (!realUrl.startsWith("http://") && !realUrl.startsWith("https://")) continue

      val title = UrlGuard.decodeHtmlEntities(
        titleMatch.groupValues[1].replace(Regex("<!\\[CDATA\\[|\\]\\]>"), "").replace(Regex("<[^>]+>"), "").trim()
      )
      if (title.isEmpty()) continue
      val snippet = descMatch?.groupValues?.get(1)?.let {
        UrlGuard.decodeHtmlEntities(
          it.replace(Regex("<!\\[CDATA\\[|\\]\\]>"), "").replace(Regex("<[^>]+>"), "").replace(Regex("\\s+"), " ").trim()
        )
      } ?: ""
      val sourceLabel = sourceMatch?.groupValues?.get(1)?.let { UrlGuard.decodeHtmlEntities(it.trim()) }
        ?: extractDomainLabel(realUrl)

      var publishedAt: String? = null
      if (pubMatch != null) {
        try {
          val dt = rfc822.parse(pubMatch.groupValues[1].trim())
          if (dt != null) publishedAt = isoDate.format(dt)
        } catch (_: Exception) {}
      }

      items.add(
        SearchResultItem(
          id = "bnews-${items.size}",
          title = title,
          url = realUrl,
          displayUrl = formatDisplayUrl(realUrl),
          snippet = snippet.ifEmpty { "Read full coverage on $sourceLabel." },
          source = sourceLabel,
          publishedAt = publishedAt,
        )
      )
    }
    return items
  }

  private fun fetchWikidataOfficialSites(query: String): List<SearchResultItem> {
    val cleanQuery = query.replace(Regex("\\bsite:[^\\s]+", RegexOption.IGNORE_CASE), "").trim()
    if (cleanQuery.isEmpty() || cleanQuery.split(Regex("\\s+")).size > 4) return emptyList()
    val headers = mapOf("User-Agent" to "VortexGXBrowser/1.0 (https://vortexgx.app)", "Accept" to "application/json")
    return try {
      val searchResp = fetchText(
        "https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${enc(cleanQuery)}&language=en&format=json&limit=4",
        headers,
        3500L,
      ) ?: return emptyList()
      if (searchResp.first !in 200..299) return emptyList()
      val searchArr = JSONObject(searchResp.second).optJSONArray("search") ?: return emptyList()
      val ids = ArrayList<String>()
      for (i in 0 until searchArr.length()) {
        val id = searchArr.optJSONObject(i)?.optString("id", "") ?: ""
        if (id.isNotEmpty()) ids.add(id)
      }
      if (ids.isEmpty()) return emptyList()

      val entResp = fetchText(
        "https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${enc(ids.joinToString("|"))}&props=claims|labels|descriptions&languages=en&format=json",
        headers,
        3500L,
      ) ?: return emptyList()
      if (entResp.first !in 200..299) return emptyList()
      val entities = JSONObject(entResp.second).optJSONObject("entities") ?: return emptyList()

      val items = ArrayList<SearchResultItem>()
      for (id in ids) {
        val ent = entities.optJSONObject(id) ?: continue
        val officialUrl = ent.optJSONObject("claims")
          ?.optJSONArray("P856")?.optJSONObject(0)
          ?.optJSONObject("mainsnak")
          ?.optJSONObject("datavalue")
          ?.optString("value", "") ?: ""
        if (!officialUrl.startsWith("http://") && !officialUrl.startsWith("https://")) continue
        val label = ent.optJSONObject("labels")?.optJSONObject("en")?.optString("value", "")?.ifEmpty { cleanQuery } ?: cleanQuery
        val desc = ent.optJSONObject("descriptions")?.optJSONObject("en")?.optString("value", "")?.ifEmpty { "Official website for $label" } ?: "Official website for $label"
        items.add(
          SearchResultItem(
            id = "official-$id",
            title = "$label — Official Website",
            url = officialUrl,
            displayUrl = formatDisplayUrl(officialUrl),
            snippet = "${desc.replaceFirstChar { it.uppercase() }}. Visit ${extractDomainLabel(officialUrl)}.",
            source = "Official Site",
          )
        )
        if (items.size >= 1) break
      }
      items
    } catch (_: Exception) {
      emptyList()
    }
  }

  private fun fetchGitHubWebResults(query: String): List<SearchResultItem> {
    return try {
      val resp = fetchText(
        "https://api.github.com/search/repositories?q=${enc(query)}&sort=stars&per_page=5",
        mapOf("User-Agent" to "VortexGXBrowser/1.0", "Accept" to "application/vnd.github+json"),
        3800L,
      ) ?: return emptyList()
      if (resp.first !in 200..299) return emptyList()
      val arr = JSONObject(resp.second).optJSONArray("items") ?: return emptyList()
      val items = ArrayList<SearchResultItem>()
      for (i in 0 until arr.length()) {
        val repo = arr.optJSONObject(i) ?: continue
        val id = repo.optLong("id")
        val fullName = repo.optString("full_name", "")
        val name = repo.optString("name", fullName)
        val htmlUrl = repo.optString("html_url", "")
        val homepage = repo.optString("homepage", "").trim()
        val description = repo.optString("description", "")
        val stars = repo.optInt("stargazers_count", 0)

        if ((homepage.startsWith("https://") || homepage.startsWith("http://")) && !homepage.contains("github.com")) {
          items.add(
            SearchResultItem(
              id = "gh-home-$id",
              title = "$name — Official Project Site",
              url = homepage,
              displayUrl = formatDisplayUrl(homepage),
              snippet = description.ifEmpty { "Official website and documentation for $fullName." },
              source = extractDomainLabel(homepage),
            )
          )
        }
        if (htmlUrl.isNotEmpty()) {
          val starText = if (stars > 0) " (${NumberFormat.getNumberInstance(Locale.US).format(stars)} stars)" else ""
          items.add(
            SearchResultItem(
              id = "gh-repo-$id",
              title = "$fullName — GitHub",
              url = htmlUrl,
              displayUrl = formatDisplayUrl(htmlUrl),
              snippet = "${description.ifEmpty { "Open-source repository on GitHub." }}$starText",
              source = "github.com",
            )
          )
        }
      }
      items.take(4)
    } catch (_: Exception) {
      emptyList()
    }
  }

  private fun fetchMdnResults(query: String): List<SearchResultItem> {
    return try {
      val resp = fetchText(
        "https://developer.mozilla.org/api/v1/search?q=${enc(query)}&size=4",
        mapOf("Accept" to "application/json"),
        3500L,
      ) ?: return emptyList()
      if (resp.first !in 200..299) return emptyList()
      val docs = JSONObject(resp.second).optJSONArray("documents") ?: return emptyList()
      val items = ArrayList<SearchResultItem>()
      for (i in 0 until kotlin.math.min(3, docs.length())) {
        val doc = docs.optJSONObject(i) ?: continue
        val mdnUrl = doc.optString("mdn_url", "")
        val title = doc.optString("title", "")
        val summary = doc.optString("summary", "")
        if (mdnUrl.isEmpty() || title.isEmpty()) continue
        val fullUrl = "https://developer.mozilla.org$mdnUrl"
        items.add(
          SearchResultItem(
            id = "mdn-$i",
            title = "$title — MDN Web Docs",
            url = fullUrl,
            displayUrl = formatDisplayUrl(fullUrl),
            snippet = summary.ifEmpty { "Official MDN documentation for $title." },
            source = "developer.mozilla.org",
          )
        )
      }
      items
    } catch (_: Exception) {
      emptyList()
    }
  }

  private fun fetchStackOverflowResults(query: String): List<SearchResultItem> {
    return try {
      val resp = fetchText(
        "https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&q=${enc(query)}&site=stackoverflow&pagesize=4",
        mapOf("Accept" to "application/json"),
        3800L,
      ) ?: return emptyList()
      if (resp.first !in 200..299) return emptyList()
      val arr = JSONObject(resp.second).optJSONArray("items") ?: return emptyList()
      val items = ArrayList<SearchResultItem>()
      for (i in 0 until kotlin.math.min(3, arr.length())) {
        val q = arr.optJSONObject(i) ?: continue
        val qid = q.optLong("question_id")
        val title = UrlGuard.decodeHtmlEntities(q.optString("title", ""))
        val link = q.optString("link", "")
        if (title.isEmpty() || link.isEmpty()) continue
        val answers = q.optInt("answer_count", 0)
        val score = q.optInt("score", 0)
        val tagsArr = q.optJSONArray("tags")
        val tags = ArrayList<String>()
        if (tagsArr != null) {
          for (t in 0 until kotlin.math.min(4, tagsArr.length())) {
            tags.add(tagsArr.optString(t))
          }
        }
        val tagStr = if (tags.isNotEmpty()) " · tags: ${tags.joinToString(", ")}" else ""
        items.add(
          SearchResultItem(
            id = "so-$qid",
            title = "$title — Stack Overflow",
            url = link,
            displayUrl = formatDisplayUrl(link),
            snippet = "$answers answers · score $score$tagStr",
            source = "stackoverflow.com",
          )
        )
      }
      items
    } catch (_: Exception) {
      emptyList()
    }
  }

  private fun fetchWikipediaResults(query: String): Pair<List<SearchResultItem>, KnowledgePanel?> {
    val wikiHeaders = mapOf(
      "User-Agent" to "VortexGXBrowser/1.0 (https://vortexgx.app; browser@vortexgx.app)",
      "Accept" to "application/json",
    )
    return try {
      val resp = fetchText(
        "https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${enc(query)}&srlimit=6&utf8=1&format=json",
        wikiHeaders,
        4000L,
      ) ?: return emptyList<SearchResultItem>() to null
      if (resp.first !in 200..299) return emptyList<SearchResultItem>() to null

      val rawList = JSONObject(resp.second).optJSONObject("query")?.optJSONArray("search")
        ?: return emptyList<SearchResultItem>() to null
      val results = ArrayList<SearchResultItem>()
      var topTitle: String? = null

      for (i in 0 until rawList.length()) {
        val entry = rawList.optJSONObject(i) ?: continue
        val title = entry.optString("title", "")
        if (title.isEmpty()) continue
        if (i == 0) topTitle = title
        val pageId = entry.optLong("pageid")
        val rawSnippet = entry.optString("snippet", "")
        val ts = entry.optString("timestamp", "")
        val slug = title.replace(' ', '_')
        val pageUrl = "https://en.wikipedia.org/wiki/${enc(slug)}"
        val cleanSnippet = UrlGuard.decodeHtmlEntities(
          rawSnippet.replace(Regex("<[^>]+>"), "").replace(Regex("\\s+"), " ").trim()
        )
        results.add(
          SearchResultItem(
            id = "wiki-$i-$pageId",
            title = "$title — Wikipedia",
            url = pageUrl,
            displayUrl = "en.wikipedia.org/wiki/$slug",
            snippet = if (cleanSnippet.isNotEmpty()) "$cleanSnippet…" else "Wikipedia encyclopedia article on $title.",
            source = "Wikipedia",
            publishedAt = if (ts.length >= 10) ts.take(10) else null,
          )
        )
      }

      var knowledgePanel: KnowledgePanel? = null
      if (topTitle != null && isItemRelevantToQuery(query, topTitle, "", "")) {
        val slug = topTitle.replace(' ', '_')
        val summaryResp = fetchText(
          "https://en.wikipedia.org/api/rest_v1/page/summary/${enc(slug)}",
          wikiHeaders,
          3000L,
        )
        if (summaryResp != null && summaryResp.first in 200..299) {
          val sumJson = JSONObject(summaryResp.second)
          val extract = sumJson.optString("extract", "")
          val sumTitle = sumJson.optString("title", "")
          if (extract.isNotEmpty() && sumTitle.isNotEmpty()) {
            val desktopPage = sumJson.optJSONObject("content_urls")
              ?.optJSONObject("desktop")
              ?.optString("page", "") ?: ""
            knowledgePanel = KnowledgePanel(
              title = sumTitle,
              subtitle = sumJson.optString("description", "").ifEmpty { "Quick reference" },
              summary = extract,
              url = desktopPage.ifEmpty { "https://en.wikipedia.org/wiki/$slug" },
              source = "Wikipedia",
            )
          }
        }
      }
      results to knowledgePanel
    } catch (_: Exception) {
      emptyList<SearchResultItem>() to null
    }
  }

  private fun fetchHackerNewsResults(query: String): List<SearchResultItem> {
    return try {
      val resp = fetchText(
        "https://hn.algolia.com/api/v1/search?query=${enc(query)}&tags=story&hitsPerPage=5",
        emptyMap(),
        3800L,
      ) ?: return emptyList()
      if (resp.first !in 200..299) return emptyList()
      val hits = JSONObject(resp.second).optJSONArray("hits") ?: return emptyList()
      val items = ArrayList<SearchResultItem>()
      for (i in 0 until hits.length()) {
        val hit = hits.optJSONObject(i) ?: continue
        val title = hit.optString("title", "")
        if (title.isEmpty()) continue
        val objectId = hit.optString("objectID", "$i")
        val targetUrl = hit.optString("url", "").ifEmpty { "https://news.ycombinator.com/item?id=$objectId" }
        val points = hit.optInt("points", 0)
        val comments = hit.optInt("num_comments", 0)
        val created = hit.optString("created_at", "")
        items.add(
          SearchResultItem(
            id = "hn-$objectId",
            title = title,
            url = targetUrl,
            displayUrl = formatDisplayUrl(targetUrl),
            snippet = "Community discussion ($points points · $comments comments).",
            source = extractDomainLabel(targetUrl),
            publishedAt = if (created.length >= 10) created.take(10) else "",
          )
        )
      }
      items
    } catch (_: Exception) {
      emptyList()
    }
  }

  fun performLiveSearch(
    query: String,
    engine: String,
    tab: String,
    region: String,
  ): SearchResponsePayload {
    val started = System.currentTimeMillis()
    val cacheKey = "$engine|$tab|$region|${query.trim().lowercase()}"
    synchronized(searchCache) {
      val cached = searchCache[cacheKey]
      if (cached != null && cached.expiresAt > System.currentTimeMillis()) {
        return cached.payload.copy(elapsedMs = kotlin.math.max(8L, System.currentTimeMillis() - started))
      }
    }

    val regionMeta = VPN_REGIONS[region] ?: VPN_REGIONS.getValue("optimal")
    val instantCalc = tryEvaluateMath(query)
    val directSearchUrl = if (engine == "duckduckgo") {
      "https://duckduckgo.com/?q=${enc(query)}"
    } else {
      "https://www.google.com/search?q=${enc(query)}"
    }

    val liveSourcesUsed = ArrayList<String>()
    val techQuery = isTechnicalQuery(query)

    if (tab == "wiki") {
      val (wikiResults, panel) = fetchWikipediaResults(query)
      if (wikiResults.isNotEmpty()) liveSourcesUsed.add("Wikipedia")
      return SearchResponsePayload(
        engine = engine,
        query = query,
        tab = tab,
        region = regionMeta.label,
        elapsedMs = kotlin.math.max(12L, System.currentTimeMillis() - started),
        results = wikiResults.take(12),
        knowledgePanel = panel,
        instantCalc = instantCalc,
        directSearchUrl = directSearchUrl,
        liveSourcesUsed = liveSourcesUsed,
      )
    }

    if (tab == "news") {
      val fBing = CompletableFuture.supplyAsync { fetchBingNewsResults(query) }
      val fHn = CompletableFuture.supplyAsync { fetchHackerNewsResults(query) }
      val bingNews = fBing.get()
      val hnNews = fHn.get()
      if (bingNews.isNotEmpty()) liveSourcesUsed.add("Live Web News")
      if (hnNews.isNotEmpty()) liveSourcesUsed.add("Tech News")

      val seen = HashSet<String>()
      val merged = ArrayList<SearchResultItem>()
      for (item in bingNews + hnNews) {
        val key = item.url.trimEnd('/').lowercase()
        if (seen.add(key)) merged.add(item)
      }
      return SearchResponsePayload(
        engine = engine,
        query = query,
        tab = tab,
        region = regionMeta.label,
        elapsedMs = kotlin.math.max(12L, System.currentTimeMillis() - started),
        results = merged.take(12),
        knowledgePanel = null,
        instantCalc = instantCalc,
        directSearchUrl = directSearchUrl,
        liveSourcesUsed = liveSourcesUsed,
      )
    }

    val fOfficial = CompletableFuture.supplyAsync { fetchWikidataOfficialSites(query) }
    val fDdg = CompletableFuture.supplyAsync { fetchDuckDuckGoHtmlResults(query, regionMeta.acceptLanguage) }
    val fBing = CompletableFuture.supplyAsync { fetchBingWebResults(query, regionMeta.acceptLanguage) }
    val fNews = CompletableFuture.supplyAsync { fetchBingNewsResults(query) }
    val fGh = if (techQuery) CompletableFuture.supplyAsync { fetchGitHubWebResults(query) } else CompletableFuture.completedFuture(emptyList())
    val fMdn = if (techQuery) CompletableFuture.supplyAsync { fetchMdnResults(query) } else CompletableFuture.completedFuture(emptyList())
    val fSo = if (techQuery) CompletableFuture.supplyAsync { fetchStackOverflowResults(query) } else CompletableFuture.completedFuture(emptyList())
    val fWiki = CompletableFuture.supplyAsync { fetchWikipediaResults(query) }

    val officialSites = fOfficial.get()
    val ddgWeb = fDdg.get()
    val bingWeb = fBing.get()
    val bingNews = fNews.get()
    val ghResults = fGh.get()
    val mdnResults = fMdn.get()
    val soResults = fSo.get()
    val wikiData = fWiki.get()

    if (officialSites.isNotEmpty()) liveSourcesUsed.add("Official Web Directory")
    if (ddgWeb.isNotEmpty()) liveSourcesUsed.add("DuckDuckGo Web Index")
    if (bingWeb.isNotEmpty()) liveSourcesUsed.add("Web Search Index")
    if (bingNews.isNotEmpty()) liveSourcesUsed.add("Live Web Coverage")
    if (ghResults.isNotEmpty() || mdnResults.isNotEmpty() || soResults.isNotEmpty()) {
      liveSourcesUsed.add("Developer Web")
    }

    val seenUrls = HashSet<String>()
    val merged = ArrayList<SearchResultItem>()
    val wikiRe = Regex("^https?://[a-z]+\\.wikipedia\\.org/", RegexOption.IGNORE_CASE)

    fun pushUnique(list: List<SearchResultItem>, excludeWikipedia: Boolean = true) {
      for (item in list) {
        val normalized = item.url.trimEnd('/').lowercase()
        if (excludeWikipedia && wikiRe.containsMatchIn(normalized)) continue
        if (seenUrls.add(normalized)) merged.add(item)
      }
    }

    pushUnique(officialSites, true)
    if (engine == "duckduckgo") {
      pushUnique(ddgWeb, true)
      pushUnique(bingWeb, true)
    } else {
      pushUnique(bingWeb, true)
      pushUnique(ddgWeb, true)
    }

    if (techQuery) {
      pushUnique(ghResults.filter { it.id.startsWith("gh-home-") }, true)
      pushUnique(mdnResults, true)
      pushUnique(soResults, true)
      pushUnique(ghResults.filter { it.id.startsWith("gh-repo-") }, true)
    }

    pushUnique(bingNews, true)

    if (merged.size < 4 && wikiData.first.isNotEmpty()) {
      pushUnique(wikiData.first.take(2), false)
    }
    if (merged.size < 4 && !techQuery) {
      pushUnique(fetchGitHubWebResults(query), true)
    }

    val payload = SearchResponsePayload(
      engine = engine,
      query = query,
      tab = tab,
      region = regionMeta.label,
      elapsedMs = kotlin.math.max(12L, System.currentTimeMillis() - started),
      results = merged.take(12),
      knowledgePanel = wikiData.second,
      instantCalc = instantCalc,
      directSearchUrl = directSearchUrl,
      liveSourcesUsed = liveSourcesUsed,
    )

    if (payload.results.isNotEmpty()) {
      synchronized(searchCache) {
        if (searchCache.size >= SEARCH_CACHE_MAX_ENTRIES) {
          val oldest = searchCache.keys.firstOrNull()
          if (oldest != null) searchCache.remove(oldest)
        }
        searchCache[cacheKey] = CacheEntry(System.currentTimeMillis() + SEARCH_CACHE_TTL_MS, payload)
      }
    }

    return payload
  }

  fun fetchSearchSuggestions(query: String, engine: String = "google"): List<String> {
    val trimmed = query.trim()
    if (trimmed.length < 2) return emptyList()
    return try {
      val url = if (engine == "duckduckgo") {
        "https://duckduckgo.com/ac/?q=${enc(trimmed)}&type=list"
      } else {
        "https://suggestqueries.google.com/complete/search?client=firefox&q=${enc(trimmed)}"
      }
      val resp = fetchText(url, emptyMap(), 2200L) ?: return emptyList()
      if (resp.first !in 200..299) return emptyList()
      val arr = JSONArray(resp.second)
      val sugArr = arr.optJSONArray(1) ?: return emptyList()
      val out = ArrayList<String>()
      for (i in 0 until kotlin.math.min(6, sugArr.length())) {
        val s = sugArr.optString(i, "")
        if (s.isNotEmpty()) out.add(s)
      }
      out
    } catch (_: Exception) {
      emptyList()
    }
  }
}
