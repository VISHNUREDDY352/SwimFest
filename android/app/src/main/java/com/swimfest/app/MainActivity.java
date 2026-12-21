package com.swimfest.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebBackForwardList;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import java.net.URISyntaxException;

/**
 * SwimFest app: opens the live website full screen.
 * Site links stay in the app; UPI, phone, email, WhatsApp and
 * other websites open in their own apps.
 */
public class MainActivity extends Activity {

    private static final int FILE_PICK = 1001;
    private static final String OFFLINE_PAGE = "file:///android_asset/offline.html";

    private WebView web;
    private ValueCallback<Uri[]> pendingUpload;
    private String siteHost;
    private String lastUrl;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        siteHost = Uri.parse(BuildConfig.SITE_URL).getHost();

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.WHITE);
        web = new WebView(this);
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);
        keepClearOfSystemBars(root);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);          // sign-in session lives in local/session storage
        s.setDatabaseEnabled(true);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setSupportZoom(false);
        s.setMediaPlaybackRequiresUserGesture(true);
        s.setUserAgentString(s.getUserAgentString() + " SwimFestApp/" + BuildConfig.VERSION_NAME);

        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(web, true);   // Razorpay checkout

        web.setWebViewClient(new SiteClient());
        web.setWebChromeClient(new UploadClient());
        web.addJavascriptInterface(new RetryBridge(), "SwimFestApp");   // only retry(): used by the offline page
        // Files the site offers for download (e.g. heat sheets) open in the browser
        web.setDownloadListener((url, ua, cd, mime, len) -> openOutside(Uri.parse(url)));

        if (savedInstanceState != null) {
            web.restoreState(savedInstanceState);
        } else {
            Uri link = getIntent() != null ? getIntent().getData() : null;
            web.loadUrl(link != null && siteHost.equals(link.getHost()) ? link.toString() : BuildConfig.SITE_URL);
        }
    }

    /** Android 15+ draws apps edge to edge: keep the page below the status bar and above the keyboard. */
    private void keepClearOfSystemBars(View root) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            root.setOnApplyWindowInsetsListener((v, insets) -> {
                android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime());
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsets.CONSUMED;
            });
            WindowInsetsController c = getWindow().getInsetsController();
            if (c != null) {
                c.setSystemBarsAppearance(
                        WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS,
                        WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS);
            }
        } else {
            root.setFitsSystemWindows(true);
            getWindow().setStatusBarColor(Color.WHITE);
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
        }
    }

    private boolean isSite(Uri uri) {
        String scheme = uri.getScheme();
        return ("https".equals(scheme) || "http".equals(scheme)) && siteHost.equals(uri.getHost());
    }

    private boolean isWeb(Uri uri) {
        String scheme = uri.getScheme();
        return "https".equals(scheme) || "http".equals(scheme);
    }

    /** Hand a link to another app (UPI app, dialler, mail, WhatsApp, browser...). */
    private void openOutside(Uri uri) {
        try {
            Intent i;
            if ("intent".equals(uri.getScheme())) {
                i = Intent.parseUri(uri.toString(), Intent.URI_INTENT_SCHEME);
                i.addCategory(Intent.CATEGORY_BROWSABLE);
                i.setComponent(null);
                i.setSelector(null);
                try {
                    startActivity(i);
                } catch (ActivityNotFoundException e) {
                    String fallback = i.getStringExtra("browser_fallback_url");
                    if (fallback != null) web.loadUrl(fallback);
                    else Toast.makeText(this, "No app found to open this.", Toast.LENGTH_SHORT).show();
                }
                return;
            }
            i = new Intent(Intent.ACTION_VIEW, uri);
            if ("upi".equals(uri.getScheme())) {
                startActivity(Intent.createChooser(i, "Pay with"));
            } else {
                startActivity(i);
            }
        } catch (ActivityNotFoundException e) {
            String msg = "upi".equals(uri.getScheme()) ? "No UPI app found on this phone." : "No app found to open this.";
            Toast.makeText(this, msg, Toast.LENGTH_SHORT).show();
        } catch (URISyntaxException e) {
            Toast.makeText(this, "Couldn't open this link.", Toast.LENGTH_SHORT).show();
        }
    }

    private class SiteClient extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
            Uri uri = req.getUrl();
            if (isSite(uri)) return false;                 // our pages stay in the app
            if (isWeb(uri) && !req.isForMainFrame()) return false;
            // Payment pages Razorpay moves through stay in the app so the payment can finish
            if (isWeb(uri) && uri.getHost() != null && uri.getHost().endsWith("razorpay.com")) return false;
            if ("about".equals(uri.getScheme()) || "javascript".equals(uri.getScheme())) return false;
            openOutside(uri);
            return true;
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError error) {
            if (req.isForMainFrame()) {
                String failed = req.getUrl().toString();
                if (!failed.startsWith("file:")) lastUrl = failed;
                view.loadUrl(OFFLINE_PAGE);
            }
        }
    }

    /** Lets pages pick a photo or file (birth certificate, poster...). */
    private class UploadClient extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (pendingUpload != null) pendingUpload.onReceiveValue(null);
            pendingUpload = callback;
            try {
                Intent pick = params.createIntent();
                pick.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                startActivityForResult(Intent.createChooser(pick, "Choose a file"), FILE_PICK);
                return true;
            } catch (ActivityNotFoundException e) {
                pendingUpload = null;
                Toast.makeText(MainActivity.this, "No app found to choose a file.", Toast.LENGTH_SHORT).show();
                return false;
            }
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == FILE_PICK && pendingUpload != null) {
            pendingUpload.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data));
            pendingUpload = null;
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    /** The offline page's Retry button calls SwimFestApp.retry(). */
    private class RetryBridge {
        @JavascriptInterface
        public void retry() {
            runOnUiThread(() -> web.loadUrl(lastUrl != null ? lastUrl : BuildConfig.SITE_URL));
        }
    }

    /** A SwimFest link opened while the app is already running. */
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        Uri link = intent.getData();
        if (link != null && isSite(link)) web.loadUrl(link.toString());
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        // Go to the previous real page, skipping any "No internet" pages; none left: leave the app
        WebBackForwardList list = web.copyBackForwardList();
        int here = list.getCurrentIndex();
        int i = here - 1;
        while (i >= 0 && list.getItemAtIndex(i).getUrl().startsWith(OFFLINE_PAGE)) i--;
        if (i >= 0) {
            web.goBackOrForward(i - here);
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        web.saveState(outState);
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
    }

    @Override
    protected void onPause() {
        web.onPause();
        CookieManager.getInstance().flush();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }
}
