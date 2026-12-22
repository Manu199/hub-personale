package app.qg.screen;

import android.content.Context;
import android.graphics.Color;
import android.net.Uri;
import android.view.Gravity;
import android.view.View;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;

/** The QG page, full screen. It retries by itself when the network or the server is away. */
final class ScreenView extends FrameLayout {
    private static final long RETRY_MS = 15000;

    private WebView web;
    private boolean failed;
    private final Runnable retry =
            new Runnable() {
                @Override
                public void run() {
                    load();
                }
            };

    ScreenView(Context context) {
        super(context);
        setBackgroundColor(Color.BLACK);
        final String link = Link.read(context);
        if (!Link.isValid(link)) {
            TextView message = new TextView(context);
            message.setText(R.string.no_link);
            message.setTextColor(Color.LTGRAY);
            message.setTextSize(24);
            message.setGravity(Gravity.CENTER);
            addView(message);
            return;
        }

        web = new WebView(context);
        web.setBackgroundColor(Color.BLACK);
        web.setVerticalScrollBarEnabled(false);
        web.setHorizontalScrollBarEnabled(false);
        web.setFocusable(false);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        final String host = Uri.parse(link).getHost();
        web.setWebViewClient(
                new WebViewClient() {
                    @Override
                    public boolean shouldOverrideUrlLoading(WebView view, String url) {
                        Uri target = Uri.parse(url);
                        // Stay on QG, whatever the page asks for.
                        return !("https".equals(target.getScheme())
                                && host.equals(target.getHost()));
                    }

                    @Override
                    public void onReceivedError(
                            WebView view, WebResourceRequest request, WebResourceError error) {
                        if (request.isForMainFrame()) fail();
                    }

                    @Override
                    public void onReceivedHttpError(
                            WebView view, WebResourceRequest request, WebResourceResponse response) {
                        if (request.isForMainFrame()) fail();
                    }

                    @Override
                    public void onPageFinished(WebView view, String url) {
                        // The browser's own error page stays hidden behind black.
                        if (!failed) view.setVisibility(View.VISIBLE);
                    }
                });
        addView(web);
        load();
    }

    private void load() {
        if (web == null) return;
        failed = false;
        web.loadUrl(Link.read(getContext()));
    }

    private void fail() {
        if (web == null) return;
        failed = true;
        web.setVisibility(View.INVISIBLE);
        removeCallbacks(retry);
        postDelayed(retry, RETRY_MS);
    }

    void close() {
        removeCallbacks(retry);
        if (web == null) return;
        removeView(web);
        web.destroy();
        web = null;
    }
}
