package app.kitcheninventory.android;

import android.Manifest;
import android.app.Activity;
import android.app.NotificationManager;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Message;
import android.provider.MediaStore;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;

/**
 * The Kitchen web app, full screen. Its own pages stay here; any other site opens in
 * BrowserActivity, which has "Use this recipe". Share → Kitchen from another app opens
 * "Add a recipe" with what was shared.
 */
public class MainActivity extends Activity {
    private static final int FILES = 1;
    private static final int CAMERA = 2;
    private static final int SAVE = 3;
    private static final int ALERTS = 4;

    private FrameLayout root;
    private WebView web; // null once its render process died (see onRenderProcessGone)
    private ValueCallback<Uri[]> pendingFiles;
    private WebChromeClient.FileChooserParams pendingParams;
    private Uri pendingShot;
    private PermissionRequest pendingCamera;
    private String pendingSave; // Export data's text, until the user picks where to save it
    private final String pageKey = newKey(); // see onPageFinished: the clipboard and alerts need it

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        // Photos left by an earlier run (the app was closed by the phone).
        PhotoProvider.clear(this);

        root = new FrameLayout(this);
        web = new WebView(this);
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);
        Screens.fitBars(this, root);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false); // the barcode scanner's camera preview
        s.setAllowFileAccess(false);
        s.setSupportMultipleWindows(true); // links that open a new tab come to onCreateWindow
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);

        // The web app's own pages only (other sites never load here): Share for the shopping list.
        web.addJavascriptInterface(new Bridge(), "KitchenAndroid");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (!request.isForMainFrame()) return false;
                return leaveApp(request.getUrl());
            }

            /** No connection the first time (later the app's offline copy opens): a short page, not Android's error page. */
            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) showOffline(view, request.getUrl().toString());
            }

            /**
             * The WebView's render process died (memory, a crash). Unhandled, Android kills the whole app
             * with no Java exception. Instead: note it, drop the dead WebView and start the screen again,
             * unless it already happened a moment ago (then the screen closes: no loop).
             */
            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                boolean again = Crashes.rendererGone(MainActivity.this, detail.didCrash());
                if (view != web) return true;
                root.removeView(view);
                view.destroy();
                web = null;
                if (again) recreate();
                else finish();
                return true;
            }

            /** Hands the app's own page (never a frame inside it) the key for the clipboard and the alerts. */
            @Override
            public void onPageFinished(WebView view, String url) {
                if (Links.isApp(Uri.parse(url))) view.evaluateJavascript("window.KitchenAndroidKey='" + pageKey + "';window.dispatchEvent(new Event('kitchen-android-ready'))", null);
            }
        });
        web.setWebChromeClient(new Chrome());
        web.loadUrl(Links.screenFor(getIntent()));
    }

    private void showOffline(WebView view, String url) {
        String retry = Links.isApp(Uri.parse(url)) ? url : Links.APP;
        String html = "<!doctype html><html lang=" + getString(R.string.lang) + "><head><meta name=viewport content='width=device-width,initial-scale=1'>"
                + "<style>body{background:#0f0f0f;color:#f5f5f5;font-family:sans-serif;padding:32px 24px;line-height:1.5}"
                + "p{color:#a3a3a3}a{display:inline-block;margin-top:16px;padding:12px 20px;border-radius:12px;background:#ff7a00;"
                + "color:#0f0f0f;font-weight:bold;text-decoration:none}</style></head><body>"
                + "<h1>" + escape(getString(R.string.offline_title)) + "</h1>"
                + "<p>" + escape(getString(R.string.offline_body)) + "</p>"
                + "<a href=\"" + escape(retry) + "\">" + escape(getString(R.string.try_again)) + "</a></body></html>";
        view.loadDataWithBaseURL(null, html, "text/html", "utf-8", null);
    }

    private static String escape(String s) {
        return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;").replace("'", "&#39;");
    }

    /** A random key per app start: only the main page gets it, so a frame inside can't read the clipboard or set alerts. */
    private static String newKey() {
        byte[] bytes = new byte[16];
        new SecureRandom().nextBytes(bytes);
        StringBuilder hex = new StringBuilder();
        for (byte b : bytes) hex.append(String.format("%02x", b));
        return hex.toString();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (web == null) return;
        String screen = Links.screenFor(intent);
        // Opening the app from its icon again keeps the screen it was on.
        if (!screen.equals(Links.APP) || intent.getData() != null) web.loadUrl(screen);
    }

    /** True when the link is not one of the app's pages: it opens elsewhere. */
    private boolean leaveApp(Uri uri) {
        if (Links.isApp(uri)) return false;
        if (Links.isWeb(uri)) startActivity(new Intent(this, BrowserActivity.class).setData(uri));
        else if (!"about".equals(uri.getScheme()) && !"intent".equals(uri.getScheme())) Screens.openOutside(this, uri);
        return true;
    }

    private final class Chrome extends WebChromeClient {
        /** A link with target="_blank" or window.open, after a tap: catch where it goes. */
        @Override
        public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
            if (!isUserGesture) return false;
            WebView catcher = new WebView(MainActivity.this);
            catcher.setWebViewClient(new WebViewClient() {
                private boolean done;

                private void go(WebView v, Uri uri) {
                    if (done || uri == null || "about".equals(uri.getScheme())) return;
                    done = true;
                    if (Links.isApp(uri) && web != null) web.loadUrl(uri.toString());
                    else leaveApp(uri);
                    v.destroy();
                }

                @Override
                public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest request) {
                    go(v, request.getUrl());
                    return true;
                }

                @Override
                public void onPageStarted(WebView v, String url, android.graphics.Bitmap favicon) {
                    go(v, Uri.parse(url));
                }
            });
            WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
            transport.setWebView(catcher);
            resultMsg.sendToTarget();
            return true;
        }

        /** The barcode scanner asks for the camera: only the app's own pages get it. */
        @Override
        public void onPermissionRequest(PermissionRequest request) {
            boolean camera = false;
            for (String r : request.getResources()) camera |= PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r);
            if (!camera || !Links.isApp(request.getOrigin())) {
                request.deny();
                return;
            }
            if (hasCamera()) {
                request.grant(new String[] {PermissionRequest.RESOURCE_VIDEO_CAPTURE});
            } else {
                if (pendingCamera != null) pendingCamera.deny();
                pendingCamera = request;
                requestPermissions(new String[] {Manifest.permission.CAMERA}, CAMERA);
            }
        }

        /** Photo buttons: "Take a photo" opens the camera, the others the phone's photo picker. */
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (pendingFiles != null) pendingFiles.onReceiveValue(null);
            pendingFiles = callback;
            pendingParams = params;
            if (params.isCaptureEnabled()) {
                if (hasCamera()) takePhoto();
                else requestPermissions(new String[] {Manifest.permission.CAMERA}, CAMERA);
            } else {
                pickFiles(params);
            }
            return true;
        }
    }

    private boolean hasCamera() {
        return checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED;
    }

    private void takePhoto() {
        Uri shot = PhotoProvider.newShot(this);
        Intent capture = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
        capture.putExtra(MediaStore.EXTRA_OUTPUT, shot);
        capture.setClipData(ClipData.newRawUri("", shot));
        capture.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
        try {
            pendingShot = shot;
            startActivityForResult(capture, FILES);
        } catch (ActivityNotFoundException e) {
            pendingShot = null;
            Toast.makeText(this, R.string.no_camera, Toast.LENGTH_SHORT).show();
            pickFiles(pendingParams);
        }
    }

    private void pickFiles(WebChromeClient.FileChooserParams params) {
        Intent pick = params.createIntent();
        if (params.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE) pick.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        try {
            startActivityForResult(pick, FILES);
        } catch (ActivityNotFoundException e) {
            answerFiles(null);
        }
    }

    private void answerFiles(Uri[] files) {
        if (pendingFiles != null) pendingFiles.onReceiveValue(files);
        pendingFiles = null;
        pendingParams = null;
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == SAVE) {
            String text = pendingSave;
            pendingSave = null;
            if (resultCode == RESULT_OK && data != null && data.getData() != null && text != null) writeFile(data.getData(), text);
            return;
        }
        if (requestCode != FILES) {
            super.onActivityResult(requestCode, resultCode, data);
            return;
        }
        Uri[] files = null;
        if (pendingShot != null) {
            if (resultCode == RESULT_OK) files = new Uri[] {pendingShot};
            pendingShot = null;
        } else if (resultCode == RESULT_OK && data != null) {
            ClipData clip = data.getClipData();
            if (clip != null && clip.getItemCount() > 0) {
                files = new Uri[clip.getItemCount()];
                for (int i = 0; i < files.length; i++) files[i] = clip.getItemAt(i).getUri();
            } else if (data.getData() != null) {
                files = new Uri[] {data.getData()};
            }
        }
        answerFiles(files);
    }

    /**
     * A file kept by another app, as the system's "Save to" screen gives it. The app that answers
     * could name one of this app's own files instead: that one would be overwritten.
     */
    private boolean isOutside(Uri uri) {
        String authority = uri.getAuthority();
        return "content".equals(uri.getScheme()) && authority != null && !authority.contains(getPackageName());
    }

    /** Writes Export data's file where the user chose (the system's "Save to" screen). */
    private void writeFile(Uri uri, String text) {
        if (!isOutside(uri)) {
            Toast.makeText(this, R.string.save_failed, Toast.LENGTH_LONG).show();
            return;
        }
        try (OutputStream out = getContentResolver().openOutputStream(uri)) {
            if (out == null) throw new java.io.IOException("no stream");
            out.write(text.getBytes(StandardCharsets.UTF_8));
            Toast.makeText(this, R.string.saved, Toast.LENGTH_SHORT).show();
        } catch (Exception e) {
            Toast.makeText(this, R.string.save_failed, Toast.LENGTH_LONG).show();
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        if (requestCode == ALERTS) {
            alertsAnswered();
            return;
        }
        if (requestCode != CAMERA) return;
        boolean granted = results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED;
        if (pendingCamera != null) {
            if (granted) pendingCamera.grant(new String[] {PermissionRequest.RESOURCE_VIDEO_CAPTURE});
            else pendingCamera.deny();
            pendingCamera = null;
        }
        if (pendingFiles != null && pendingParams != null && pendingParams.isCaptureEnabled()) {
            if (granted) takePhoto();
            else pickFiles(pendingParams); // no camera allowed: choose a photo instead
        }
    }

    /** Tells the page the question about notifications was answered (lib/androidAlerts.ts). */
    private void alertsAnswered() {
        if (web != null) web.evaluateJavascript("window.dispatchEvent(new Event('kitchen-alerts-permission'))", null);
    }

    /** granted, denied (only the phone's settings can allow them now) or default (ask). */
    private String alertsPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            boolean asked = Alerts.prefs(this).getBoolean(Alerts.ASKED, false);
            // Android stops asking after the second "Don't allow".
            return asked && !shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS) ? "denied" : "default";
        }
        NotificationManager manager = getSystemService(NotificationManager.class);
        return manager != null && manager.areNotificationsEnabled() ? "granted" : "denied";
    }

    /** What the web app can ask of the phone (lib/share.ts, lib/install.ts, lib/exportData.ts). */
    private final class Bridge {
        @JavascriptInterface
        public void share(String title, String text) {
            runOnUiThread(() -> {
                Intent send = new Intent(Intent.ACTION_SEND).setType("text/plain");
                send.putExtra(Intent.EXTRA_SUBJECT, title);
                send.putExtra(Intent.EXTRA_TEXT, text);
                try {
                    startActivity(Intent.createChooser(send, getString(R.string.share_with)));
                } catch (ActivityNotFoundException e) {
                    Toast.makeText(MainActivity.this, R.string.no_app, Toast.LENGTH_SHORT).show();
                }
            });
        }

        /** Paste the copied link: a WebView can't read the clipboard, so the app reads it when the app's page asks. */
        @JavascriptInterface
        public String readClipboard(String key) {
            if (!pageKey.equals(key)) return "";
            ClipboardManager board = (ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
            if (board == null || !board.hasPrimaryClip()) return "";
            ClipData clip = board.getPrimaryClip();
            if (clip == null || clip.getItemCount() == 0) return "";
            CharSequence text = clip.getItemAt(0).coerceToText(MainActivity.this);
            return text == null ? "" : text.toString();
        }

        /** Cooking mode: the WebView has no Screen Wake Lock, so the app keeps its screen on. */
        @JavascriptInterface
        public void keepScreenOn(String key, boolean on) {
            if (!pageKey.equals(key)) return;
            runOnUiThread(() -> {
                if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            });
        }

        /** Expiry alerts (lib/androidAlerts.ts): may this app show notifications? */
        @JavascriptInterface
        public String alertsPermission(String key) {
            if (!pageKey.equals(key)) return "denied";
            return MainActivity.this.alertsPermission();
        }

        /** Asks the phone (Android 13 and later); the page hears the answer through an event. */
        @JavascriptInterface
        public void askAlerts(String key) {
            if (!pageKey.equals(key)) return;
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && "default".equals(MainActivity.this.alertsPermission())) {
                    Alerts.prefs(MainActivity.this).edit().putBoolean(Alerts.ASKED, true).apply();
                    requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, ALERTS);
                } else {
                    alertsAnswered();
                }
            });
        }

        /** The morning alerts of the next two weeks, replacing the previous plan ("[]": none). */
        @JavascriptInterface
        public void setAlerts(String key, String plan) {
            if (pageKey.equals(key)) Alerts.save(MainActivity.this, plan);
        }

        /** Send a test now. */
        @JavascriptInterface
        public void showAlert(String key, String title, String body, String url) {
            if (pageKey.equals(key)) Alerts.show(MainActivity.this, title, body, url, Alerts.TEST);
        }

        /** Crash capture (Crashes.java): the last native crash as JSON { code, detail, version, screen }, or "". */
        @JavascriptInterface
        public String lastCrash(String key) {
            if (!pageKey.equals(key)) return "";
            return Crashes.last(MainActivity.this);
        }

        /** The page calls this once the server has the crash. */
        @JavascriptInterface
        public void clearCrash(String key) {
            if (pageKey.equals(key)) Crashes.clear(MainActivity.this);
        }

        /** Export data: a WebView can't download, so the system's "Save to" screen saves the file. */
        @JavascriptInterface
        public void saveFile(String name, String mime, String text) {
            runOnUiThread(() -> {
                pendingSave = text;
                Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE);
                save.setType(mime);
                save.putExtra(Intent.EXTRA_TITLE, name);
                try {
                    startActivityForResult(save, SAVE);
                } catch (ActivityNotFoundException e) {
                    pendingSave = null;
                    Toast.makeText(MainActivity.this, R.string.no_app, Toast.LENGTH_SHORT).show();
                }
            });
        }
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
    }

    @Override
    protected void onPause() {
        if (web != null) web.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (isFinishing()) PhotoProvider.clear(this);
        if (web != null) web.destroy();
        super.onDestroy();
    }
}
