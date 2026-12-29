package lab.wanatn.dimsumqueue;

import android.app.Activity;
import android.os.Bundle;
import android.view.*;
import android.webkit.*;
import java.io.IOException;

public class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";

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
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                if (!HOST.equals(req.getUrl().getHost())) return null;
                String path = req.getUrl().getPath().substring(1);
                String mime = path.endsWith(".js") ? "text/javascript" :
                        path.endsWith(".css") ? "text/css" : "text/html";
                try {
                    return new WebResourceResponse(mime, "UTF-8", getAssets().open(path));
                } catch (IOException e) {
                    return new WebResourceResponse(mime, "UTF-8", null);
                }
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
        web.loadUrl("https://" + HOST + "/index.html");
    }
}
