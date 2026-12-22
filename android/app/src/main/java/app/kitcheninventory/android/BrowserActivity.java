package app.kitcheninventory.android;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.ProgressBar;
import android.widget.TextView;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

/**
 * A web page opened from the app (a recipe site, a Google search), with "Use this recipe": it
 * reads the page's recipe on the phone (assets/recipe-reader.js) and opens "Add a recipe" with
 * it. The page itself is never sent to the app's server; only that text and the page's address.
 */
public class BrowserActivity extends Activity {
    private WebView web;
    private TextView site;
    private Button use;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        setContentView(R.layout.activity_browser);
        Screens.fitBars(this, findViewById(R.id.root));

        web = findViewById(R.id.web);
        site = findViewById(R.id.site);
        use = findViewById(R.id.use);
        ProgressBar progress = findViewById(R.id.progress);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true); // recipe sites need it
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (Links.isApp(uri)) {
                    // Back to the app's own pages: in the app. Only when the person follows a link
                    // (never a frame inside a page), and without the #part: a site must not be able
                    // to hand the app a sign-in.
                    if (!request.isForMainFrame()) return true;
                    startActivity(new Intent(BrowserActivity.this, MainActivity.class).setData(uri.buildUpon().fragment(null).build()));
                    finish();
                    return true;
                }
                if (Links.isWeb(uri)) return false;
                if (request.isForMainFrame() && !"intent".equals(uri.getScheme()) && !"about".equals(uri.getScheme()) && !"javascript".equals(uri.getScheme())) {
                    Screens.openOutside(BrowserActivity.this, uri);
                }
                return true;
            }

            /** The render process died: drop the dead WebView and close this screen (back to the app, no loop). */
            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                Crashes.saveRenderer(BrowserActivity.this, detail.didCrash());
                if (view == web) {
                    ((ViewGroup) view.getParent()).removeView(view);
                    view.destroy();
                    web = null;
                    finish();
                }
                return true;
            }

            @Override
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                showSite(url);
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                progress.setProgress(newProgress);
                progress.setVisibility(newProgress >= 100 ? View.INVISIBLE : View.VISIBLE);
            }
        });

        findViewById(R.id.close).setOnClickListener(v -> finish());
        findViewById(R.id.browser).setOnClickListener(v -> {
            String url = web == null ? null : web.getUrl();
            if (url != null) Screens.openOutside(this, Uri.parse(url));
        });
        use.setOnClickListener(v -> useRecipe());

        Uri page = getIntent().getData();
        if (Links.isWeb(page)) web.loadUrl(page.toString());
        else finish();
    }

    private void showSite(String url) {
        String host = url == null ? null : Uri.parse(url).getHost();
        site.setText(host == null ? "" : host.replaceFirst("^www\\.", ""));
    }

    private void useRecipe() {
        String reader = reader();
        String url = web == null ? null : web.getUrl();
        if (reader == null || url == null) return;
        use.setEnabled(false);
        web.evaluateJavascript(reader, value -> {
            String page = url;
            String text = null;
            try {
                JSONObject read = new JSONObject(value);
                page = read.optString("url", url);
                text = read.optString("text", null);
            } catch (JSONException e) {
                // The page didn't let the script run: the app reads the page from its address.
            }
            Intent open = new Intent(this, MainActivity.class);
            open.putExtra(Links.EXTRA_PAGE, page);
            if (text != null) open.putExtra(Links.EXTRA_TEXT, text);
            startActivity(open);
            finish();
        });
    }

    private String reader() {
        try (InputStream in = getAssets().open("recipe-reader.js")) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
            return out.toString(StandardCharsets.UTF_8.name());
        } catch (IOException e) {
            return null;
        }
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        if (web != null) web.destroy();
        super.onDestroy();
    }
}
