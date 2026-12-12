package com.vortexgx.browser.engine

import java.net.URI
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone

data class StoredCookie(
  val name: String,
  val value: String,
  val domain: String,
  val hostOnly: Boolean,
  val path: String,
  val secure: Boolean,
  val expiresAt: Long?,
)

class ScopedCookieJar {
  private class SessionBucket(var lastAccessedAt: Long) {
    val cookies = LinkedHashMap<String, StoredCookie>()
  }

  private val sessions = LinkedHashMap<String, SessionBucket>()

  @Synchronized
  private fun prune(now: Long = System.currentTimeMillis()) {
    val iter = sessions.entries.iterator()
    while (iter.hasNext()) {
      val entry = iter.next()
      if (now - entry.value.lastAccessedAt > SESSION_TTL_MS) {
        iter.remove()
      }
    }
    while (sessions.size > MAX_SESSIONS) {
      val oldestKey = sessions.keys.firstOrNull() ?: break
      sessions.remove(oldestKey)
    }
  }

  @Synchronized
  fun storeFromHeaders(
    sessionId: String?,
    setCookieHeaders: List<String>,
    requestUrl: URI,
    now: Long = System.currentTimeMillis(),
  ) {
    if (!isValidSessionId(sessionId) || setCookieHeaders.isEmpty()) return
    val sid = sessionId!!
    prune(now)

    val bucket = sessions.getOrPut(sid) { SessionBucket(now) }
    bucket.lastAccessedAt = now

    for (raw in setCookieHeaders) {
      val parsed = parseSetCookieHeader(raw, requestUrl, now) ?: continue
      val key = "${parsed.domain}|${parsed.path}|${parsed.name}"
      if (parsed.expiresAt != null && parsed.expiresAt <= now) {
        bucket.cookies.remove(key)
        continue
      }
      if (!bucket.cookies.containsKey(key) && bucket.cookies.size >= MAX_COOKIES_PER_SESSION) {
        val oldestCookie = bucket.cookies.keys.firstOrNull()
        if (oldestCookie != null) {
          bucket.cookies.remove(oldestCookie)
        }
      }
      bucket.cookies[key] = parsed
    }
  }

  @Synchronized
  fun getCookieHeader(
    sessionId: String?,
    requestUrl: URI,
    now: Long = System.currentTimeMillis(),
  ): String {
    if (!isValidSessionId(sessionId)) return ""
    val sid = sessionId!!
    val bucket = sessions[sid] ?: return ""
    if (now - bucket.lastAccessedAt > SESSION_TTL_MS) {
      sessions.remove(sid)
      return ""
    }
    bucket.lastAccessedAt = now

    val isHttps = requestUrl.scheme.equals("https", ignoreCase = true)
    val reqHost = (requestUrl.host ?: "").lowercase()
    val reqPath = requestUrl.rawPath.takeIf { !it.isNullOrEmpty() } ?: "/"

    val pairs = ArrayList<String>()
    val iter = bucket.cookies.entries.iterator()
    while (iter.hasNext()) {
      val (_, cookie) = iter.next()
      if (cookie.expiresAt != null && cookie.expiresAt <= now) {
        iter.remove()
        continue
      }
      if (cookie.secure && !isHttps) continue
      if (domainMatches(reqHost, cookie) && pathMatches(reqPath, cookie.path)) {
        pairs.add("${cookie.name}=${cookie.value}")
      }
    }
    return pairs.joinToString("; ")
  }

  @Synchronized
  fun clearSession(sessionId: String?) {
    if (isValidSessionId(sessionId)) {
      sessions.remove(sessionId!!)
    }
  }

  companion object {
    private const val MAX_SESSIONS = 100
    private const val MAX_COOKIES_PER_SESSION = 60
    private const val SESSION_TTL_MS = 30L * 60L * 1000L
    private val SESSION_ID_RE = Regex("^[a-zA-Z0-9_-]{8,64}$")

    private val DATE_FORMATS = listOf(
      "EEE, dd MMM yyyy HH:mm:ss zzz",
      "EEE, dd-MMM-yyyy HH:mm:ss zzz",
      "EEE MMM d HH:mm:ss yyyy",
      "EEE, dd MMM yyyy HH:mm:ss Z",
    )

    fun isValidSessionId(raw: String?): Boolean {
      return raw != null && SESSION_ID_RE.matches(raw)
    }

    private fun parseHttpDate(raw: String): Long? {
      for (pattern in DATE_FORMATS) {
        try {
          val sdf = SimpleDateFormat(pattern, Locale.US).apply {
            timeZone = TimeZone.getTimeZone("GMT")
          }
          val date = sdf.parse(raw)
          if (date != null) return date.time
        } catch (_: Exception) {
          // try next format
        }
      }
      return null
    }

    fun parseSetCookieHeader(
      header: String,
      requestUrl: URI,
      now: Long = System.currentTimeMillis(),
    ): StoredCookie? {
      val parts = header.split(";").map { it.trim() }.filter { it.isNotEmpty() }
      if (parts.isEmpty()) return null

      val eqIdx = parts[0].indexOf('=')
      if (eqIdx <= 0) return null
      val name = parts[0].substring(0, eqIdx).trim()
      val value = parts[0].substring(eqIdx + 1).trim()
      if (name.isEmpty() || name.length > 128 || value.length > 4096) return null

      val reqHost = (requestUrl.host ?: "").lowercase()
      var domain = reqHost
      var hostOnly = true
      var path = "/"
      var secure = false
      var expiresAt: Long? = null

      for (i in 1 until parts.size) {
        val attr = parts[i]
        val sep = attr.indexOf('=')
        val key = (if (sep == -1) attr else attr.substring(0, sep)).trim().lowercase()
        val attrVal = if (sep == -1) "" else attr.substring(sep + 1).trim()

        when (key) {
          "domain" -> if (attrVal.isNotEmpty()) {
            val cleaned = attrVal.trimStart('.').lowercase()
            if (cleaned.isNotEmpty() && (reqHost == cleaned || reqHost.endsWith(".$cleaned"))) {
              domain = cleaned
              hostOnly = false
            } else {
              return null
            }
          }
          "path" -> if (attrVal.startsWith("/")) {
            path = attrVal
          }
          "secure" -> secure = true
          "max-age" -> {
            val secs = attrVal.toLongOrNull()
            if (secs != null) {
              expiresAt = if (secs <= 0L) 0L else now + secs * 1000L
            }
          }
          "expires" -> if (expiresAt == null) {
            expiresAt = parseHttpDate(attrVal)
          }
        }
      }

      return StoredCookie(name, value, domain, hostOnly, path, secure, expiresAt)
    }

    fun domainMatches(requestHost: String, cookie: StoredCookie): Boolean {
      val host = requestHost.lowercase()
      return if (cookie.hostOnly) {
        host == cookie.domain
      } else {
        host == cookie.domain || host.endsWith(".${cookie.domain}")
      }
    }

    fun pathMatches(requestPath: String, cookiePath: String): Boolean {
      if (cookiePath == "/") return true
      if (requestPath == cookiePath) return true
      val prefix = if (cookiePath.endsWith("/")) cookiePath else "$cookiePath/"
      return requestPath.startsWith(prefix)
    }
  }
}
