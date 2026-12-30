package lab.wanatn.dimsumqueue;

import android.app.Activity;
import android.os.Bundle;
import android.view.*;
import android.webkit.*;

public class MainActivity extends Activity {
    // หน้าจอโหลดจากเว็บ อัปเดตได้โดยไม่ต้องลง APK ใหม่ (ไม่มีเน็ตใช้ชุดที่เก็บไว้ในเครื่อง)
    private static final String HOST = "dimsumque.wanat-n.workers.dev";
    private static final String HOME = "https://" + HOST + "/";

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        WebView web = new WebView(this);
        setContentView(web);
        web.setOnApplyWindowInsetsListener((view, insets) -> {
            view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                    insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets;
        });
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                return true;
            }
            @Override public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError error) {
                if (req.isForMainFrame()) fail(view, error.getDescription() + " (" + error.getErrorCode() + ")");
            }
            @Override public void onReceivedSslError(WebView view, SslErrorHandler handler, android.net.http.SslError error) {
                handler.cancel();
                if (error.getUrl().startsWith(HOME)) fail(view, "SSL " + error.getPrimaryError() + " (check date/time)");
            }
            private final Runnable retry = () -> web.loadUrl(HOME);
            private void fail(WebView view, String why) {
                String now = new java.text.SimpleDateFormat("dd/MM/yyyy HH:mm", java.util.Locale.US).format(new java.util.Date());
                view.loadDataWithBaseURL(null, "<body style='font:24px sans-serif;text-align:center;padding:12% 24px'>"
                        + "<p>เปิดหน้าเว็บไม่ได้ กำลังลองใหม่...</p><p>สาเหตุ: " + why + "</p>"
                        + "<p>วันเวลาเครื่อง: " + now + "</p><p>" + HOST + "</p></body>", "text/html", "UTF-8", null);
                view.removeCallbacks(retry);
                view.postDelayed(retry, 10000);
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            private View full;
            @Override public void onShowCustomView(View view, CustomViewCallback callback) {
                full = view;
                addContentView(view, new ViewGroup.LayoutParams(-1, -1));
                view.setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN |
                        View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
            }
            @Override public void onHideCustomView() {
                if (full != null) ((ViewGroup) full.getParent()).removeView(full);
                full = null;
                web.setSystemUiVisibility(View.SYSTEM_UI_FLAG_VISIBLE);
            }
        });
        web.loadUrl(HOME);
    }
}
