package app.kerb.runmapper;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.ConsoleMessage;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Locale;
import java.util.Set;
import org.json.JSONException;
import org.json.JSONObject;

/** One full screen web view showing the pages packed inside the app. */
public class MainActivity extends Activity {
    // Never leaves the phone: requests for this host are answered from the app's own files.
    private static final String HOST = "appassets.androidplatform.net";
    private static final String START = "https://" + HOST + "/index.html";
    // The only sites Kerb ever opens in the browser.
    private static final Set<String> LINKS = Set.of("account.mapbox.com", "github.com");
    private static final int ASK_LOCATION = 1;

    private WebView web;
    private boolean again;
    private String insets = "";
    private GeolocationPermissions.Callback locationReply;
    private String locationOrigin;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        again = state != null;
        if (Build.VERSION.SDK_INT >= 30) getWindow().setDecorFitsSystemWindows(false);
        else getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        if (Build.VERSION.SDK_INT >= 29) getWindow().setNavigationBarContrastEnforced(false);

        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.ground));
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);
        // The map services ask every app to say plainly which app it is.
        s.setUserAgentString("KerbRunMapper/" + BuildConfig.VERSION_NAME + (BuildConfig.REPO.isEmpty() ? "" : " (+https://github.com/" + BuildConfig.REPO + ")"));
        web.addJavascriptInterface(new Bridge(), "KerbNative");
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new Chrome());
        web.setOnApplyWindowInsetsListener((v, in) -> { readInsets(in); return in; });
        setContentView(web);
        if (Build.VERSION.SDK_INT >= 33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(0, this::back);
        web.loadUrl(START);
    }

    @SuppressWarnings("deprecation")
    private void readInsets(WindowInsets in) {
        int top, bottom, ime = 0;
        if (Build.VERSION.SDK_INT >= 30) {
            Insets bars = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
            top = bars.top; bottom = bars.bottom; ime = in.getInsets(WindowInsets.Type.ime()).bottom;
        } else {
            top = in.getSystemWindowInsetTop(); bottom = in.getSystemWindowInsetBottom();
            if (bottom > in.getStableInsetBottom()) { ime = bottom; bottom = in.getStableInsetBottom(); }
        }
        float d = getResources().getDisplayMetrics().density;
        insets = String.format(Locale.US, "(e=>{if(!e)return;const s=e.style;s.setProperty('--st','%.1fpx');s.setProperty('--sb','%.1fpx');s.setProperty('--ime','%.1fpx')})(document.documentElement)", top / d, bottom / d, ime / d);
        web.evaluateJavascript(insets, null);
    }

    private void back() {
        if (web == null) { finish(); return; }
        web.evaluateJavascript("!!(window.kerbBack&&window.kerbBack())", r -> { if (!"true".equals(r)) moveTaskToBack(true); });
    }
    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() { back(); }
    @Override protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); out.putBoolean("open", true); }
    @Override protected void onPause() { super.onPause(); if (web != null) web.onPause(); }
    @Override protected void onResume() { super.onResume(); if (web != null) web.onResume(); }
    @Override protected void onDestroy() { if (web != null) { web.destroy(); web = null; } super.onDestroy(); }

    private void launch(Intent i) {
        try { startActivity(i); } catch (ActivityNotFoundException e) { Toast.makeText(this, "No app on this phone can open that.", Toast.LENGTH_LONG).show(); }
    }
    private void openOutside(Uri u) {
        if ("https".equals(u.getScheme()) && LINKS.contains(u.getHost())) launch(new Intent(Intent.ACTION_VIEW, u).addCategory(Intent.CATEGORY_BROWSABLE));
    }

    private class Pages extends WebViewClient {
        @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl();
            if (!HOST.equals(u.getHost())) return null;
            String p = String.valueOf(u.getPath()).replaceFirst("^/", "");
            try {
                if (!"https".equals(u.getScheme()) || p.contains("..")) throw new IOException("Refused");
                InputStream in = getAssets().open("www/" + p);
                return new WebResourceResponse(type(p), "utf-8", in);
            } catch (IOException e) {
                return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", null, new ByteArrayInputStream(new byte[0]));
            }
        }
        @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            if (START.equals(r.getUrl().toString())) return false;
            openOutside(r.getUrl());
            return true;
        }
        @Override public void onPageCommitVisible(WebView v, String url) { v.evaluateJavascript(insets, null); }
        @Override public void onPageFinished(WebView v, String url) { v.evaluateJavascript(insets, null); }
        // Android may stop the page to free memory. Start it again instead of closing the app.
        @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
            v.destroy(); web = null; recreate(); return true;
        }
        private String type(String p) {
            if (p.endsWith(".html")) return "text/html";
            if (p.endsWith(".js")) return "text/javascript";
            if (p.endsWith(".css")) return "text/css";
            if (p.endsWith(".woff2")) return "font/woff2";
            return "text/plain";
        }
    }

    private class Chrome extends WebChromeClient {
        // Page errors can include web addresses with the map key in them, so they stay out of the phone's log.
        @Override public boolean onConsoleMessage(ConsoleMessage m) { return true; }
        @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback cb) {
            if (!HOST.equals(Uri.parse(origin).getHost())) { cb.invoke(origin, false, false); return; }
            if (hasLocation()) { cb.invoke(origin, true, false); return; }
            locationOrigin = origin; locationReply = cb;
            requestPermissions(new String[] { Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION }, ASK_LOCATION);
        }
    }

    private boolean hasLocation() {
        return checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
            || checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }
    @Override public void onRequestPermissionsResult(int code, String[] names, int[] results) {
        if (code != ASK_LOCATION || locationReply == null) return;
        locationReply.invoke(locationOrigin, hasLocation(), false);
        locationReply = null;
    }

    /** What the pages can ask Android to do. Only the packed pages can reach this. */
    private class Bridge {
        @JavascriptInterface public String info() throws JSONException {
            return new JSONObject().put("version", BuildConfig.VERSION_NAME).put("repo", BuildConfig.REPO).put("again", again).toString();
        }
        @JavascriptInterface public void open(String url) { runOnUiThread(() -> openOutside(Uri.parse(url))); }
        @JavascriptInterface public void bars(boolean topDark, boolean bottomDark) { runOnUiThread(() -> paintBars(topDark, bottomDark)); }
    }

    @SuppressWarnings("deprecation")
    private void paintBars(boolean topDark, boolean bottomDark) {
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController c = getWindow().getInsetsController();
            int t = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS, b = WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            if (c != null) c.setSystemBarsAppearance((topDark ? t : 0) | (bottomDark ? b : 0), t | b);
        } else {
            View d = getWindow().getDecorView();
            int f = d.getSystemUiVisibility() & ~(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
            d.setSystemUiVisibility(f | (topDark ? View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR : 0) | (bottomDark ? View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR : 0));
        }
    }
}
