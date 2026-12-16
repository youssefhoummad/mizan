package com.temzit.mizan;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.hardware.SensorManager;
import android.media.AudioManager;
import android.media.ToneGenerator;
import android.os.Build;
import android.os.VibratorManager;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.util.Log;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.Toast;

public class MainActivity extends Activity implements SensorEventListener {

    private WebView web;
    private SensorManager sm;
    private Sensor grav, accel, rotv;
    private final float[] rmat = new float[9];
    private volatile float gx = 0f, gy = 0f, gz = 9.81f;
    private volatile boolean hasGravity = false;
    private long lastTs = 0;
    private Vibrator vib;
    private ToneGenerator tone;
    private volatile String page = "main";

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON,
                WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().setStatusBarColor(0xFFF2B01E);
        getWindow().setNavigationBarColor(0xFFF2B01E);
        if (Build.VERSION.SDK_INT >= 23) {
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
        }

        web = new WebView(this);
        web.setBackgroundColor(0xFFF2B01E);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setTextZoom(100);
        s.setMediaPlaybackRequiresUserGesture(true);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setVerticalScrollBarEnabled(false);
        web.setHorizontalScrollBarEnabled(false);
        web.setLongClickable(false);
        web.setHapticFeedbackEnabled(false);
        web.addJavascriptInterface(new Bridge(), "Android");
        setContentView(web);
        web.loadUrl("file:///android_asset/index.html");

        sm = (SensorManager) getSystemService(Context.SENSOR_SERVICE);
        if (sm != null) {
            rotv = sm.getDefaultSensor(Sensor.TYPE_GAME_ROTATION_VECTOR);
            if (rotv == null) rotv = sm.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR);
            grav = sm.getDefaultSensor(Sensor.TYPE_GRAVITY);
            accel = sm.getDefaultSensor(Sensor.TYPE_ACCELEROMETER);
            hasGravity = grav != null;
        }
        vib = getVib();
        try { tone = new ToneGenerator(AudioManager.STREAM_MUSIC, 90); } catch (Throwable ignored) { }
    }

    private Vibrator getVib() {
        try {
            if (Build.VERSION.SDK_INT >= 31) {
                VibratorManager vm = (VibratorManager) getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                if (vm != null) return vm.getDefaultVibrator();
            }
            return (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
        } catch (Throwable t) { return null; }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (sm != null) {
            if (rotv != null) sm.registerListener(this, rotv, SensorManager.SENSOR_DELAY_GAME);
            else if (hasGravity) sm.registerListener(this, grav, SensorManager.SENSOR_DELAY_GAME);
            else if (accel != null) sm.registerListener(this, accel, SensorManager.SENSOR_DELAY_GAME);
        }
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (sm != null) sm.unregisterListener(this);
    }

    @Override
    public void onSensorChanged(SensorEvent e) {
        float x = e.values[0], y = e.values[1], z = e.values[2];
        int type = e.sensor.getType();
        if (type == Sensor.TYPE_GAME_ROTATION_VECTOR || type == Sensor.TYPE_ROTATION_VECTOR) {
            // fused, low-latency orientation: gravity vector in device frame = 3rd row of R
            SensorManager.getRotationMatrixFromVector(rmat, e.values);
            // gravity in device frame = R^T * (0,0,9.81) = third ROW of R (was wrongly the third column)
            float ax = rmat[6] * 9.81f, ay = rmat[7] * 9.81f, az = rmat[8] * 9.81f;
            gx = ax; gy = ay; gz = az;
        } else if (type == Sensor.TYPE_GRAVITY) {
            gx = x; gy = y; gz = z;
        } else {
            // low-pass filter the accelerometer: time-based smoothing, no drift while still
            long ts = e.timestamp;
            float dt = lastTs == 0 ? 0.02f : Math.min(0.2f, (ts - lastTs) / 1e9f);
            lastTs = ts;
            float a = dt / (dt + 0.05f);
            if (a > 0.9f) a = 0.9f;
            gx += (x - gx) * a;
            gy += (y - gy) * a;
            gz += (z - gz) * a;
        }
    }

    @Override
    public void onBackPressed() {
        if ("settings".equals(page)) {
            web.evaluateJavascript("window.MizanBack && MizanBack()", null);
            return;
        }
        super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        if (tone != null) { tone.release(); tone = null; }
        super.onDestroy();
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) { }

    private class Bridge {
        @JavascriptInterface
        public String sample() {
            return gx + "," + gy + "," + gz;
        }

        @JavascriptInterface
        public void vibrate(int ms) {
            try {
                if (vib == null) vib = getVib();
                if (vib == null || !vib.hasVibrator()) { Log.d("mizan", "vibrate: no vibrator"); return; }
                if (Build.VERSION.SDK_INT >= 26) {
                    vib.vibrate(VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE));
                } else {
                    vib.vibrate(ms);
                }
                Log.d("mizan", "vibrate " + ms + "ms");
            } catch (Throwable t) { Log.d("mizan", "vibrate failed: " + t); }
        }

        @JavascriptInterface
        public boolean night() {
            int m = getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
            return m == Configuration.UI_MODE_NIGHT_YES;
        }

        @JavascriptInterface
        public void setBars(final String color, final boolean lightIcons) {
            runOnUiThread(new Runnable() {
                public void run() {
                    int c = 0xFFF2B01E;
                    try { c = (int) Long.parseLong(color.replace("#", ""), 16) | 0xFF000000; } catch (Throwable ignored) { }
                    getWindow().setStatusBarColor(c);
                    getWindow().setNavigationBarColor(c);
                    if (Build.VERSION.SDK_INT >= 23) {
                        int flags = getWindow().getDecorView().getSystemUiVisibility();
                        if (lightIcons) flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                        else flags &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                        getWindow().getDecorView().setSystemUiVisibility(flags);
                    }
                }
            });
        }

        @JavascriptInterface
        public void setPage(String p) { page = p; }

        @JavascriptInterface
        public void beep() {
            try {
                if (tone == null) tone = new ToneGenerator(AudioManager.STREAM_MUSIC, 90);
                boolean ok = tone.startTone(ToneGenerator.TONE_PROP_BEEP, 120);
                if (!ok) {
                    // the generator can go stale after the stream changes; rebuild once
                    try { tone.release(); } catch (Throwable ignored) { }
                    tone = new ToneGenerator(AudioManager.STREAM_MUSIC, 90);
                    ok = tone.startTone(ToneGenerator.TONE_PROP_BEEP, 120);
                }
                Log.d("mizan", "beep " + (ok ? "ok" : "refused"));
            } catch (Throwable t) { Log.d("mizan", "beep failed: " + t); }
        }

        @JavascriptInterface
        public void toast(final String msg) {
            runOnUiThread(new Runnable() {
                public void run() { Toast.makeText(MainActivity.this, msg, Toast.LENGTH_SHORT).show(); }
            });
        }

        @JavascriptInterface
        public boolean introSeen() {
            SharedPreferences p = getSharedPreferences("mizan", MODE_PRIVATE);
            return p.getBoolean("intro", false);
        }

        @JavascriptInterface
        public void setIntroSeen() {
            SharedPreferences p = getSharedPreferences("mizan", MODE_PRIVATE);
            p.edit().putBoolean("intro", true).apply();
        }
    }
}
