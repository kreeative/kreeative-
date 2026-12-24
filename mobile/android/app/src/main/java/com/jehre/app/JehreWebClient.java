package com.jehre.app;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import androidx.browser.customtabs.CustomTabsIntent;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebViewClient;
import java.util.Arrays;
import java.util.List;

/**
 * Where each link goes: Jehre's own pages (dashboard, account, editor, referrals) stay in the app; WhatsApp, phone
 * numbers and e-mails open their own app; every other site opens above Jehre, with a cross to come back.
 */
class JehreWebClient extends BridgeWebViewClient {

    static final String HOST = "admin.jehre.com";
    private static final List<String> OURS = Arrays.asList(HOST, "jehre.com", "www.jehre.com");
    private static final List<String> PAGES = Arrays.asList("admin", "compte", "studio", "parrain");
    private static final List<String> APPS = Arrays.asList("wa.me", "api.whatsapp.com", "chat.whatsapp.com");
    private static final List<String> SCHEMES = Arrays.asList("tel", "mailto", "sms", "whatsapp", "geo");

    private final Bridge bridge;
    private boolean shown = false;

    JehreWebClient(Bridge bridge) {
        super(bridge);
        this.bridge = bridge;
    }

    /** Has a page been drawn yet? (the opening picture leaves then) */
    boolean isShown() {
        return shown;
    }

    /** The dashboard's first page, the login or « Pas de connexion »: back leaves the app from there. */
    static boolean isHome(String url) {
        if (url == null) return true;
        Uri u = Uri.parse(url);
        String path = u.getPath() == null ? "/" : u.getPath();
        return "localhost".equals(u.getHost()) || (HOST.equals(u.getHost()) && path.matches("/(admin|compte)/?"));
    }

    private static boolean isOurs(Uri url) {
        List<String> parts = url.getPathSegments();
        return "https".equals(url.getScheme()) && OURS.contains(url.getHost()) && !parts.isEmpty() && PAGES.contains(parts.get(0));
    }

    @Override
    public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        Uri url = request.getUrl();
        String scheme = url.getScheme() == null ? "" : url.getScheme();
        boolean web = scheme.equals("https") || scheme.equals("http");
        // a frame of the page (her site in the editor) goes where it wants; only its phone and e-mail links go out
        if (!request.isForMainFrame() && web) return false;
        if (web && "localhost".equals(url.getHost())) return false;
        if (isOurs(url)) {
            if (HOST.equals(url.getHost())) return false;
            view.loadUrl(url.buildUpon().authority(HOST).build().toString());      // same page, where she is logged in
            return true;
        }
        if (web || SCHEMES.contains(scheme)) openOutside(url.toString());
        return true;
    }

    /** Outside the app: WhatsApp, the phone, the mail… or a tab of the browser above Jehre. */
    void openOutside(String address) {
        Uri url = Uri.parse(address);
        String scheme = url.getScheme() == null ? "" : url.getScheme();
        boolean web = scheme.equals("https") || scheme.equals("http");
        if (!web && !SCHEMES.contains(scheme)) return;
        try {
            if (web && !APPS.contains(url.getHost())) {
                new CustomTabsIntent.Builder().setShowTitle(true).build().launchUrl(bridge.getActivity(), url);
            } else {
                bridge.getActivity().startActivity(new Intent(Intent.ACTION_VIEW, url));
            }
        } catch (ActivityNotFoundException e) {
            JehreFiles.say(bridge.getContext(), "Aucune application ne peut ouvrir ce lien.");
        }
    }

    @Override
    public void onPageCommitVisible(WebView view, String url) {
        super.onPageCommitVisible(view, url);
        shown = true;
    }

    /** « Pas de connexion » only when Jehre itself is down: any other answer is a page of its own. */
    @Override
    public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse answer) {
        if (request.isForMainFrame() && answer.getStatusCode() >= 500) super.onReceivedHttpError(view, request, answer);
    }
}
