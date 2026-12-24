package com.jehre.app;

import android.graphics.Color;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.View;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.SystemBarStyle;
import androidx.core.graphics.Insets;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;

/**
 * Jehre's app: the dashboard and the editor of admin.jehre.com, full screen.
 * What the page cannot do by itself is here: the opening picture, the phone's bars and keyboard, the back button.
 */
public class MainActivity extends BridgeActivity {

    /** The opening picture stays until the first page is drawn, never longer than this. */
    private static final long SPLASH_MAX = 6000;

    private long lastEscape = 0;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen splash = SplashScreen.installSplashScreen(this);
        long opened = SystemClock.uptimeMillis();
        registerPlugin(JehreFiles.class);
        super.onCreate(savedInstanceState);
        // dark signs (hour, battery) on white, whatever the phone's own theme
        EdgeToEdge.enable(
            this,
            SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT),
            SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT)
        );
        if (bridge == null) return;      // no WebView on this phone: Capacitor's own message is shown

        JehreWebClient client = new JehreWebClient(bridge);
        bridge.setWebViewClient(client);
        splash.setKeepOnScreenCondition(() -> !client.isShown() && SystemClock.uptimeMillis() - opened < SPLASH_MAX);

        WebView web = bridge.getWebView();
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        // a file the server sends (a PDF, a picture): the phone's browser opens it
        web.setDownloadListener((url, agent, disposition, type, length) -> client.openOutside(url));

        // the page sits between the phone's bars, and above the keyboard
        View content = findViewById(android.R.id.content);
        content.setBackgroundColor(Color.WHITE);
        ViewCompat.setOnApplyWindowInsetsListener(content, (view, all) -> {
            Insets bars = all.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            Insets keys = all.getInsets(WindowInsetsCompat.Type.ime());
            view.setPadding(bars.left, bars.top, bars.right, Math.max(bars.bottom, keys.bottom));
            return WindowInsetsCompat.CONSUMED;
        });

        getOnBackPressedDispatcher()
            .addCallback(
                this,
                new OnBackPressedCallback(true) {
                    @Override
                    public void handleOnBackPressed() {
                        back(web);
                    }
                }
            );
    }

    /** Back: what is open on the page closes first (a sheet, a menu), then the previous page, then the app goes away. */
    private void back(WebView web) {
        boolean again = SystemClock.uptimeMillis() - lastEscape < 1500;
        if (again) {
            leavePage(web);
            return;
        }
        web.evaluateJavascript(
            "(function(){var l=document.querySelectorAll('[role=dialog],[role=menu]');for(var i=0;i<l.length;i++){var r=l[i].getBoundingClientRect();" +
                "if(r.width&&r.height&&getComputedStyle(l[i]).visibility!=='hidden'){(document.activeElement||document.body).dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));return true;}}return false;})()",
            (closed) -> {
                if ("true".equals(closed)) lastEscape = SystemClock.uptimeMillis();
                else leavePage(web);
            }
        );
    }

    private void leavePage(WebView web) {
        lastEscape = 0;
        if (web.canGoBack() && !JehreWebClient.isHome(web.getUrl())) web.goBack();
        else moveTaskToBack(true);
    }
}
