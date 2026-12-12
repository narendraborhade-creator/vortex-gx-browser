package com.vortexgx.browser.engine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.net.URI

class VortexEngineTest {
  @Test
  fun urlGuardBlocksPrivateIpsAndInternalHosts() {
    assertTrue(UrlGuard.isPrivateIp("127.0.0.1"))
    assertTrue(UrlGuard.isPrivateIp("10.0.0.5"))
    assertTrue(UrlGuard.isPrivateIp("192.168.1.1"))
    assertTrue(UrlGuard.isPrivateIp("169.254.169.254"))
    assertFalse(UrlGuard.isPrivateIp("8.8.8.8"))

    val publicUri = UrlGuard.validateExternalUrl("https://example.com/path")
    assertEquals("example.com", publicUri.host)

    var blocked = false
    try {
      UrlGuard.validateExternalUrl("http://localhost:3000/")
    } catch (_: IllegalArgumentException) {
      blocked = true
    }
    assertTrue(blocked)
  }

  @Test
  fun urlGuardRewritesHtmlAndStripsTrackers() {
    val raw = """<html><head><script src="https://www.google-analytics.com/analytics.js"></script><title>Hello</title></head><body><a href="https://example.org/docs" target="_blank">Docs</a></body></html>"""
    val res = UrlGuard.stripTrackersAndRewriteHtml(
      rawHtml = raw,
      baseUrl = "https://example.com/start",
      blockTrackers = true,
      proxyOrigin = "http://localhost:38472",
      sessionId = "vx_norm_12345678",
    )
    assertEquals("Hello", res.title)
    assertEquals(1, res.blockedTrackers)
    assertTrue(res.html.contains("data-vortex-newtab=\"1\""))
    assertTrue(res.html.contains("<base href=\"https://example.com/start\" target=\"_self\" />"))
    assertTrue(res.html.contains("vortex:navigate"))
  }

  @Test
  fun cookieJarIsolatesSessions() {
    val jar = ScopedCookieJar()
    val url = URI("https://example.com/login")
    jar.storeFromHeaders("vx_norm_aaaaaaaa", listOf("sid=abc123; Path=/; Secure"), url)
    assertEquals("sid=abc123", jar.getCookieHeader("vx_norm_aaaaaaaa", url))
    assertEquals("", jar.getCookieHeader("vx_priv_bbbbbbbb", url))
    jar.clearSession("vx_norm_aaaaaaaa")
    assertEquals("", jar.getCookieHeader("vx_norm_aaaaaaaa", url))
  }

  @Test
  fun mathEvaluatorCalculatesSafely() {
    val calc = SearchService.tryEvaluateMath("(12 + 8) * 3 / 2")
    assertNotNull(calc)
    assertEquals("30", calc?.result)
    assertNull(SearchService.tryEvaluateMath("hello world"))
  }

  @Test
  fun youtubeClassifierDetectsWatchSearchAndHome() {
    assertTrue(YouTubeRenderer.isYouTubeUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ"))
    assertEquals("dQw4w9WgXcQ", YouTubeRenderer.extractYouTubeVideoId("https://youtu.be/dQw4w9WgXcQ"))
    assertEquals("watch", YouTubeRenderer.classifyYouTubeRequest("https://www.youtube.com/watch?v=dQw4w9WgXcQ").mode)
    assertEquals("search", YouTubeRenderer.classifyYouTubeRequest("https://www.youtube.com/results?search_query=kotlin").mode)
    assertEquals("home", YouTubeRenderer.classifyYouTubeRequest("https://www.youtube.com/").mode)
  }
}
