package com.revisstl.biochimie;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Bundle;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

public class MainActivity extends Activity {
    private WebView web;
    private ValueCallback<Uri[]> filePathCallback;
    private static final int REQ_FILE = 1001;
    private static final String PREFS = "revisstl_prefs";
    private static final String KEY_BUNDLE = "revis_bundle_v1";
    private static final String KEY_AI_CONFIG = "revis_ai_config_v1";

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        web = new WebView(this);
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        s.setAllowFileAccessFromFileURLs(true);
        s.setAllowUniversalAccessFromFileURLs(true);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setUserAgentString(s.getUserAgentString() + " RevisSTL-Android/1.0");

        web.addJavascriptInterface(new Bridge(), "RevisBridge");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                if (url.startsWith("file:///android_asset/") || url.startsWith("data:")) return false;
                if (url.startsWith("http://") || url.startsWith("https://")) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); } catch (Exception ignored) {}
                    return true;
                }
                return false;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (filePathCallback != null) filePathCallback.onReceiveValue(null);
                filePathCallback = cb;
                try {
                    Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                    intent.setType("*/*");
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    startActivityForResult(Intent.createChooser(intent, "Choisir un paquet de mise à jour .json"), REQ_FILE);
                    return true;
                } catch (Exception e) {
                    filePathCallback = null;
                    return false;
                }
            }
        });
        web.loadUrl("file:///android_asset/public/index.html");
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != REQ_FILE) return;
        ValueCallback<Uri[]> cb = filePathCallback;
        filePathCallback = null;
        if (resultCode != RESULT_OK || data == null || data.getData() == null) {
            if (cb != null) cb.onReceiveValue(null);
            return;
        }
        Uri uri = data.getData();
        if (cb != null) cb.onReceiveValue(new Uri[]{uri});
        new Thread(() -> {
            try {
                InputStream in = getContentResolver().openInputStream(uri);
                if (in == null) return;
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buf = new byte[16384];
                int n;
                long total = 0;
                while ((n = in.read(buf)) > 0) {
                    total += n;
                    if (total > 25_000_000) throw new SecurityException("Fichier trop volumineux (25 Mo max)");
                    out.write(buf, 0, n);
                }
                in.close();
                String b64 = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
                runOnUiThread(() -> web.evaluateJavascript(
                    "window.onRevisBundleImportedBase64 && window.onRevisBundleImportedBase64('" + b64 + "')", null));
            } catch (Exception e) {
                runOnUiThread(() -> Toast.makeText(this, "Lecture impossible : " + e.getMessage(), Toast.LENGTH_LONG).show());
            }
        }).start();
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    public class Bridge {
        @JavascriptInterface
        public String getConfig() {
            try {
                InputStream in = getAssets().open("public/app-config.json");
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buf = new byte[4096];
                int n;
                while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                in.close();
                return new String(out.toByteArray(), StandardCharsets.UTF_8);
            } catch (Exception e) {
                return "{}";
            }
        }

        @JavascriptInterface
        public String getBundle() {
            SharedPreferences p = getSharedPreferences(PREFS, MODE_PRIVATE);
            return p.getString(KEY_BUNDLE, "");
        }

        @JavascriptInterface
        public boolean saveBundle(String json) {
            try {
                if (json.length() > 25_000_000) return false;
                getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString(KEY_BUNDLE, json).apply();
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public void clearBundle() {
            getSharedPreferences(PREFS, MODE_PRIVATE).edit().remove(KEY_BUNDLE).apply();
        }

        // P3 : configuration IA conservée dans le stockage privé de l'application,
        // hors du DOM WebView, de l'export JSON et du paquet de mise à jour.
        @JavascriptInterface
        public String getAiConfig() {
            SharedPreferences p = getSharedPreferences(PREFS, MODE_PRIVATE);
            return p.getString(KEY_AI_CONFIG, "");
        }

        @JavascriptInterface
        public boolean saveAiConfig(String json) {
            try {
                if (json == null || json.length() > 8192) return false;
                SharedPreferences.Editor e = getSharedPreferences(PREFS, MODE_PRIVATE).edit();
                if (json.isEmpty()) e.remove(KEY_AI_CONFIG); else e.putString(KEY_AI_CONFIG, json);
                return e.commit();
            } catch (Exception ex) {
                return false;
            }
        }

        @JavascriptInterface
        public void pickBundleFile() {
            runOnUiThread(() -> {
                if (filePathCallback != null) filePathCallback.onReceiveValue(null);
                filePathCallback = null;
                try {
                    Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                    intent.setType("*/*");
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    startActivityForResult(Intent.createChooser(intent, "Importer un paquet .json"), REQ_FILE);
                } catch (Exception ignored) {}
            });
        }

        @JavascriptInterface
        public void toast(String message) {
            runOnUiThread(() -> Toast.makeText(MainActivity.this, String.valueOf(message), Toast.LENGTH_SHORT).show());
        }
    }
}
