package com.vortexgx.browser.engine

import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import java.io.ByteArrayOutputStream
import java.net.URI
import java.util.concurrent.TimeUnit

data class ExternalFetchResult(
  val statusCode: Int,
  val contentType: String,
  val bodyBytes: ByteArray,
  val finalUrl: String,
)

object HttpClient {
  const val MAX_PROXY_BYTES = 5 * 1024 * 1024
  private const val MAX_REDIRECTS = 5

  val client: OkHttpClient = OkHttpClient.Builder()
    .followRedirects(false)
    .followSslRedirects(false)
    .connectTimeout(15, TimeUnit.SECONDS)
    .readTimeout(15, TimeUnit.SECONDS)
    .writeTimeout(15, TimeUnit.SECONDS)
    .build()

  val searchClient: OkHttpClient = OkHttpClient.Builder()
    .followRedirects(true)
    .followSslRedirects(true)
    .connectTimeout(5, TimeUnit.SECONDS)
    .readTimeout(5, TimeUnit.SECONDS)
    .build()

  fun safeFetchExternal(
    initialUrl: String,
    baseHeaders: Map<String, String>,
    cookieJar: ScopedCookieJar,
    method: String = "GET",
    body: String? = null,
    contentType: String? = null,
    sessionId: String? = null,
  ): ExternalFetchResult {
    var currentUrl = initialUrl
    var currentMethod = if (method == "POST") "POST" else "GET"
    var currentBody = if (currentMethod == "POST") body else null
    val validSessionId = if (ScopedCookieJar.isValidSessionId(sessionId)) sessionId else null

    for (hop in 0..MAX_REDIRECTS) {
      val parsed = UrlGuard.validateExternalUrl(currentUrl)
      val host = parsed.host ?: throw IllegalArgumentException("Missing host")
      UrlGuard.assertPublicDns(host)

      val reqBuilder = Request.Builder().url(parsed.toString())
      for ((k, v) in baseHeaders) {
        reqBuilder.header(k, v)
      }
      if (validSessionId != null) {
        val cookieHeader = cookieJar.getCookieHeader(validSessionId, parsed)
        if (cookieHeader.isNotEmpty()) {
          reqBuilder.header("Cookie", cookieHeader)
        }
      }
      if (currentMethod == "POST") {
        val mediaType = (contentType ?: "application/x-www-form-urlencoded;charset=UTF-8").toMediaTypeOrNull()
        reqBuilder.post((currentBody ?: "").toRequestBody(mediaType))
      } else {
        reqBuilder.get()
      }

      client.newCall(reqBuilder.build()).execute().use { response ->
        if (validSessionId != null) {
          val setCookies = response.headers("Set-Cookie")
          if (setCookies.isNotEmpty()) {
            cookieJar.storeFromHeaders(validSessionId, setCookies, parsed)
          }
        }

        val code = response.code
        if (code in 300..399) {
          val location = response.header("Location")
          if (location.isNullOrEmpty()) {
            val bytes = readLimitedBody(response, MAX_PROXY_BYTES)
            val ct = response.header("Content-Type") ?: "text/html; charset=utf-8"
            return ExternalFetchResult(code, ct, bytes, parsed.toString())
          }
          currentUrl = parsed.resolve(location).toString()
          if (currentMethod == "POST" && (code == 301 || code == 302 || code == 303)) {
            currentMethod = "GET"
            currentBody = null
          }
        } else {
          val bytes = readLimitedBody(response, MAX_PROXY_BYTES)
          val ct = response.header("Content-Type") ?: "text/html; charset=utf-8"
          return ExternalFetchResult(code, ct, bytes, parsed.toString())
        }
      }
    }

    throw IllegalStateException("Too many redirects")
  }

  private fun readLimitedBody(response: Response, maxBytes: Int): ByteArray {
    val body = response.body ?: return ByteArray(0)
    val stream = body.byteStream()
    val out = ByteArrayOutputStream()
    val buffer = ByteArray(16384)
    var total = 0
    while (true) {
      val read = stream.read(buffer)
      if (read == -1) break
      total += read
      if (total > maxBytes) {
        throw IllegalStateException("Page exceeds maximum allowed size")
      }
      out.write(buffer, 0, read)
    }
    return out.toByteArray()
  }
}
