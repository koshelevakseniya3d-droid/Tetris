package app.kvarts.game;

import android.app.Activity;
import android.content.Context;
import android.graphics.Rect;
import android.os.Build;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.view.DisplayCutout;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.util.ArrayList;
import java.util.List;

/**
 * Оболочка игры: полноэкранный WebView, в котором работает assets/index.html.
 * Вся игра внутри страницы; здесь только экран, вибрация, кнопка «назад» и пауза при сворачивании.
 */
public class MainActivity extends Activity {

    private WebView web;
    private boolean pageReady = false;
    private float density = 1f;
    private int insetTop = 0;
    private int insetBottom = 0;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        Window w = getWindow();
        w.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= 28) {
            WindowManager.LayoutParams lp = w.getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            w.setAttributes(lp);
        }
        density = getResources().getDisplayMetrics().density;

        web = new WebView(this);
        web.setBackgroundColor(0xFF070914);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setVerticalScrollBarEnabled(false);
        web.setHorizontalScrollBarEnabled(false);
        web.setHapticFeedbackEnabled(false);
        web.setLongClickable(false);
        web.setOnLongClickListener(new View.OnLongClickListener() {
            @Override
            public boolean onLongClick(View v) {
                return true;
            }
        });

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setTextZoom(100);

        web.addJavascriptInterface(new Bridge(), "KVNative");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                pageReady = true;
                pushInsets();
            }
        });
        web.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override
            public WindowInsets onApplyWindowInsets(View v, WindowInsets in) {
                int top = 0;
                int bottom = 0;
                if (Build.VERSION.SDK_INT >= 28) {
                    DisplayCutout c = in.getDisplayCutout();
                    if (c != null) {
                        top = c.getSafeInsetTop();
                        bottom = c.getSafeInsetBottom();
                    }
                }
                insetTop = top;
                insetBottom = bottom;
                pushInsets();
                return v.onApplyWindowInsets(in);
            }
        });
        web.addOnLayoutChangeListener(new View.OnLayoutChangeListener() {
            @Override
            public void onLayoutChange(View v, int l, int t, int r, int b, int ol, int ot, int or, int ob) {
                excludeEdgeGestures(r - l, b - t);
            }
        });

        setContentView(web);
        hideSystemUi();
        web.loadUrl("file:///android_asset/index.html");
    }

    /** У краёв экрана в нижней части жест «назад» не должен перехватывать ведение камня. */
    private void excludeEdgeGestures(int width, int height) {
        if (Build.VERSION.SDK_INT < 29 || width <= 0 || height <= 0) {
            return;
        }
        int edge = Math.round(40 * density);
        int band = Math.round(200 * density);
        int bottom = height - Math.round(70 * density);
        int top = Math.max(0, bottom - band);
        List<Rect> rects = new ArrayList<Rect>();
        rects.add(new Rect(0, top, edge, bottom));
        rects.add(new Rect(width - edge, top, width, bottom));
        web.setSystemGestureExclusionRects(rects);
    }

    private void pushInsets() {
        if (!pageReady || web == null) {
            return;
        }
        float t = insetTop / density;
        float b = insetBottom / density;
        web.evaluateJavascript("window.KV&&KV.setInsets(" + t + "," + b + ")", null);
    }

    @SuppressWarnings("deprecation")
    private void hideSystemUi() {
        Window w = getWindow();
        if (Build.VERSION.SDK_INT >= 30) {
            w.setDecorFitsSystemWindows(false);
            WindowInsetsController c = w.getInsetsController();
            if (c != null) {
                c.hide(WindowInsets.Type.systemBars());
                c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            w.getDecorView().setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                            | View.SYSTEM_UI_FLAG_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                            | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            hideSystemUi();
        }
    }

    @Override
    protected void onPause() {
        if (pageReady) {
            web.evaluateJavascript("window.KV&&KV.onPause()", null);
        }
        web.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        hideSystemUi();
        if (pageReady) {
            web.evaluateJavascript("window.KV&&KV.onResume()", null);
        }
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            web.removeJavascriptInterface("KVNative");
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (!pageReady) {
            finish();
            return;
        }
        // Страница решает сама: пауза, закрыть окно, вернуться в меню. Из меню — выход.
        web.evaluateJavascript(
                "(function(){try{return (window.KV&&KV.onBack())?1:0}catch(e){return 0}})()",
                new ValueCallback<String>() {
                    @Override
                    public void onReceiveValue(String value) {
                        if (!"1".equals(value)) {
                            finish();
                        }
                    }
                });
    }

    private final class Bridge {
        @JavascriptInterface
        public void vibrate(int ms) {
            try {
                Vibrator v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
                if (v == null || !v.hasVibrator()) {
                    return;
                }
                int dur = Math.max(12, Math.min(ms, 400));
                int amp = VibrationEffect.DEFAULT_AMPLITUDE;
                if (v.hasAmplitudeControl()) {
                    amp = ms < 14 ? 70 : ms < 40 ? 130 : ms < 90 ? 190 : 255;
                }
                v.vibrate(VibrationEffect.createOneShot(dur, amp));
            } catch (Exception ignored) {
                // вибрация — необязательная мелочь, игру не роняем
            }
        }
    }
}
