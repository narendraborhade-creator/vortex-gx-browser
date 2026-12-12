package com.vortexgx.browser

import android.annotation.SuppressLint
import android.app.AlertDialog
import android.app.DownloadManager
import android.content.Context
import android.content.res.AssetManager
import android.graphics.Color as AndroidColor
import android.net.Uri
import android.os.Bundle
import android.os.Environment
import android.os.Message
import android.util.Log
import android.view.View
import android.view.ViewGroup
import android.webkit.ConsoleMessage
import android.webkit.CookieManager
import android.webkit.DownloadListener
import android.webkit.JsPromptResult
import android.webkit.JsResult
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.vortexgx.browser.engine.LocalVortexServer

object VortexServerHolder {
  private var server: LocalVortexServer? = null

  @Synchronized
  fun ensureStarted(assets: AssetManager): Int {
    val existing = server
    if (existing != null && existing.port > 0) return existing.port
    val created = LocalVortexServer(assets)
    val port = created.start()
    server = created
    return port
  }
}

class MainActivity : ComponentActivity() {
  private var mainWebView: WebView? = null
  private var popupWebView by mutableStateOf<WebView?>(null)
  private var fullscreenCustomView by mutableStateOf<View?>(null)
  private var fullscreenCallback: WebChromeClient.CustomViewCallback? = null
  private var filePathCallback: ValueCallback<Array<Uri>>? = null
  private var lastBackPressMs = 0L

  private val fileChooserLauncher =
    registerForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris ->
      val cb = filePathCallback
      filePathCallback = null
      if (cb != null) {
        cb.onReceiveValue(if (uris.isNullOrEmpty()) null else uris.toTypedArray())
      }
    }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)

    val serverPort = VortexServerHolder.ensureStarted(applicationContext.assets)
    val baseOrigin = "http://localhost:$serverPort/"

    enableEdgeToEdge(
      statusBarStyle = SystemBarStyle.dark(AndroidColor.rgb(11, 12, 16)),
      navigationBarStyle = SystemBarStyle.dark(AndroidColor.rgb(11, 12, 16)),
    )

    onBackPressedDispatcher.addCallback(
      this,
      object : OnBackPressedCallback(true) {
        override fun handleOnBackPressed() {
          val custom = fullscreenCustomView
          if (custom != null) {
            fullscreenCallback?.onCustomViewHidden()
            fullscreenCustomView = null
            fullscreenCallback = null
            return
          }
          val popup = popupWebView
          if (popup != null) {
            if (popup.canGoBack()) {
              popup.goBack()
            } else {
              closePopupWebView()
            }
            return
          }
          val wv = mainWebView
          if (wv == null) {
            finish()
            return
          }
          wv.evaluateJavascript(
            "(function(){try{return window.__vortexAndroidBack?Boolean(window.__vortexAndroidBack()):false;}catch(e){return false;}})()"
          ) { rawResult ->
            if (rawResult == "true") return@evaluateJavascript
            if (wv.canGoBack()) {
              wv.goBack()
            } else {
              val now = System.currentTimeMillis()
              if (now - lastBackPressMs < 2000L) {
                finish()
              } else {
                lastBackPressMs = now
                Toast.makeText(this@MainActivity, "Press Back again to exit Vortex GX", Toast.LENGTH_SHORT).show()
              }
            }
          }
        }
      },
    )

    setContent {
      Box(
        modifier = Modifier
          .fillMaxSize()
          .background(Color(0xFF0B0C10))
          .windowInsetsPadding(WindowInsets.safeDrawing)
      ) {
        AndroidView(
          modifier = Modifier.fillMaxSize(),
          factory = { ctx ->
            createConfiguredWebView(ctx, isPopup = false).apply {
              mainWebView = this
              loadUrl(baseOrigin)
            }
          },
          update = { wv ->
            mainWebView = wv
          },
        )

        val currentPopup = popupWebView
        if (currentPopup != null) {
          Dialog(
            onDismissRequest = { closePopupWebView() },
            properties = DialogProperties(usePlatformDefaultWidth = false),
          ) {
            Box(
              modifier = Modifier
                .fillMaxSize()
                .background(Color(0xFF0B0C10))
                .windowInsetsPadding(WindowInsets.safeDrawing)
            ) {
              Row(
                modifier = Modifier
                  .fillMaxWidth()
                  .height(48.dp)
                  .background(Color(0xFF131418))
                  .padding(horizontal = 12.dp)
                  .align(Alignment.TopCenter),
                verticalAlignment = Alignment.CenterVertically,
              ) {
                Text(
                  text = "Sign-in & External Window",
                  color = Color.White,
                  fontSize = 14.sp,
                  fontWeight = FontWeight.SemiBold,
                )
                Spacer(modifier = Modifier.weight(1f))
                TextButton(onClick = { closePopupWebView() }) {
                  Text(text = "Close", color = Color(0xFFFA1E4E))
                }
              }
              AndroidView(
                modifier = Modifier
                  .fillMaxSize()
                  .padding(top = 48.dp),
                factory = { currentPopup },
              )
            }
          }
        }

        val fsView = fullscreenCustomView
        if (fsView != null) {
          AndroidView(
            modifier = Modifier
              .fillMaxSize()
              .background(Color.Black),
            factory = { ctx ->
              FrameLayout(ctx).apply {
                (fsView.parent as? ViewGroup)?.removeView(fsView)
                addView(
                  fsView,
                  ViewGroup.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT,
                  ),
                )
              }
            },
          )
        }
      }
    }
  }

  @SuppressLint("SetJavaScriptEnabled")
  private fun createConfiguredWebView(context: Context, isPopup: Boolean): WebView {
    return WebView(context).apply {
      layoutParams = ViewGroup.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.MATCH_PARENT,
      )
      setBackgroundColor(AndroidColor.rgb(11, 12, 16))
      overScrollMode = View.OVER_SCROLL_NEVER

      val cookieManager = CookieManager.getInstance()
      cookieManager.setAcceptCookie(true)
      cookieManager.setAcceptThirdPartyCookies(this, true)

      settings.apply {
        javaScriptEnabled = true
        domStorageEnabled = true
        setSupportMultipleWindows(true)
        javaScriptCanOpenWindowsAutomatically = true
        mediaPlaybackRequiresUserGesture = false
        allowFileAccess = false
        allowContentAccess = true
        mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
        loadWithOverviewMode = true
        useWideViewPort = true
        builtInZoomControls = false
        displayZoomControls = false
        // Strip Android WebView '; wv' marker so Google Sign-In OAuth and modern SPAs function seamlessly
        userAgentString = WebSettings.getDefaultUserAgent(context)
          .replace("; wv)", ")")
          .replace(" Version/4.0 ", " ")
      }

      setDownloadListener(
        DownloadListener { url, userAgent, contentDisposition, mimeType, _ ->
          if (url.startsWith("http://") || url.startsWith("https://")) {
            try {
              val request = DownloadManager.Request(Uri.parse(url)).apply {
                setMimeType(mimeType)
                if (!userAgent.isNullOrEmpty()) addRequestHeader("User-Agent", userAgent)
                val cookies = CookieManager.getInstance().getCookie(url)
                if (!cookies.isNullOrEmpty()) addRequestHeader("Cookie", cookies)
                setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                val fileName = URLUtil.guessFileName(url, contentDisposition, mimeType)
                setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName)
              }
              val dm = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
              dm.enqueue(request)
              Toast.makeText(context, "Downloading file...", Toast.LENGTH_SHORT).show()
            } catch (e: Exception) {
              Log.w(TAG, "Download failed: ${e.message}")
              Toast.makeText(context, "Unable to download file", Toast.LENGTH_SHORT).show()
            }
          }
        }
      )

      webViewClient = object : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
          return false
        }

        override fun onReceivedError(
          view: WebView?,
          request: WebResourceRequest?,
          error: WebResourceError?,
        ) {
          if (request?.isForMainFrame == true) {
            Log.w(TAG, "WebView main frame error: ${error?.errorCode} ${error?.description}")
          }
        }
      }

      webChromeClient = object : WebChromeClient() {
        override fun onConsoleMessage(consoleMessage: ConsoleMessage?): Boolean {
          if (consoleMessage != null) {
            Log.d(
              "VortexWebConsole",
              "[${consoleMessage.messageLevel()}] ${consoleMessage.message()} (${consoleMessage.sourceId()}:${consoleMessage.lineNumber()})"
            )
          }
          return true
        }

        override fun onCreateWindow(
          view: WebView?,
          isDialog: Boolean,
          isUserGesture: Boolean,
          resultMsg: Message?,
        ): Boolean {
          val transport = resultMsg?.obj as? WebView.WebViewTransport ?: return false
          val newPopup = createConfiguredWebView(context, isPopup = true)
          popupWebView = newPopup
          transport.webView = newPopup
          resultMsg.sendToTarget()
          return true
        }

        override fun onCloseWindow(window: WebView?) {
          if (isPopup || window == popupWebView) {
            closePopupWebView()
          }
        }

        override fun onShowCustomView(view: View?, callback: CustomViewCallback?) {
          if (view == null) return
          fullscreenCustomView = view
          fullscreenCallback = callback
        }

        override fun onHideCustomView() {
          fullscreenCustomView = null
          fullscreenCallback?.onCustomViewHidden()
          fullscreenCallback = null
        }

        override fun onShowFileChooser(
          webView: WebView?,
          filePathCallback: ValueCallback<Array<Uri>>?,
          fileChooserParams: FileChooserParams?,
        ): Boolean {
          this@MainActivity.filePathCallback?.onReceiveValue(null)
          this@MainActivity.filePathCallback = filePathCallback
          val acceptTypes = fileChooserParams?.acceptTypes?.filter { it.isNotBlank() }?.toTypedArray()
          return try {
            fileChooserLauncher.launch(if (!acceptTypes.isNullOrEmpty()) acceptTypes else arrayOf("*/*"))
            true
          } catch (_: Exception) {
            this@MainActivity.filePathCallback = null
            false
          }
        }

        override fun onJsAlert(view: WebView?, url: String?, message: String?, result: JsResult?): Boolean {
          AlertDialog.Builder(this@MainActivity)
            .setMessage(message ?: "")
            .setPositiveButton("OK") { _, _ -> result?.confirm() }
            .setOnCancelListener { result?.cancel() }
            .show()
          return true
        }

        override fun onJsConfirm(view: WebView?, url: String?, message: String?, result: JsResult?): Boolean {
          AlertDialog.Builder(this@MainActivity)
            .setMessage(message ?: "")
            .setPositiveButton("OK") { _, _ -> result?.confirm() }
            .setNegativeButton("Cancel") { _, _ -> result?.cancel() }
            .setOnCancelListener { result?.cancel() }
            .show()
          return true
        }

        override fun onJsPrompt(
          view: WebView?,
          url: String?,
          message: String?,
          defaultValue: String?,
          result: JsPromptResult?,
        ): Boolean {
          val input = EditText(this@MainActivity).apply { setText(defaultValue ?: "") }
          AlertDialog.Builder(this@MainActivity)
            .setMessage(message ?: "")
            .setView(input)
            .setPositiveButton("OK") { _, _ -> result?.confirm(input.text.toString()) }
            .setNegativeButton("Cancel") { _, _ -> result?.cancel() }
            .setOnCancelListener { result?.cancel() }
            .show()
          return true
        }
      }
    }
  }

  private fun closePopupWebView() {
    val popup = popupWebView
    popupWebView = null
    if (popup != null) {
      try {
        popup.stopLoading()
        popup.destroy()
      } catch (_: Exception) {}
    }
  }

  override fun onPause() {
    super.onPause()
    CookieManager.getInstance().flush()
  }

  override fun onDestroy() {
    closePopupWebView()
    mainWebView?.destroy()
    mainWebView = null
    super.onDestroy()
  }

  companion object {
    private const val TAG = "VortexMainActivity"
  }
}
