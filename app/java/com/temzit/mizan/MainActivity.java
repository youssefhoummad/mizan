package com.temzit.mizan;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.res.Configuration;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.media.AudioManager;
import android.media.ToneGenerator;
import android.os.Build;
import android.os.VibratorManager;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.view.Display;
import android.view.Surface;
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
    // one immutable sample published to the page: no torn reads across threads
    private volatile float[] g = { 0f, 0f, 9.81f };
    private volatile String sampleStr = "0.0,0.0,9.81";
    private long lastTs = 0;
    private int rotation = Surface.ROTATION_0;
    private Vibrator vib;
    private ToneGenerator tone;
    private volatile String currentPage = "main";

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
        }
        readRotation();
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

    private void readRotation() {
        try {
            Display d = getWindowManager().getDefaultDisplay();
            rotation = d.getRotation();
        } catch (Throwable t) { rotation = Surface.ROTATION_0; }
    }

    @Override
    public void onConfigurationChanged(Configuration cfg) {
        super.onConfigurationChanged(cfg);
        readRotation();
    }

    @Override
    protected void onResume() {
        super.onResume();
        readRotation();
        if (sm != null) {
            if (rotv != null) sm.registerListener(this, rotv, SensorManager.SENSOR_DELAY_GAME);
            else if (grav != null) sm.registerListener(this, grav, SensorManager.SENSOR_DELAY_GAME);
            else if (accel != null) sm.registerListener(this, accel, SensorManager.SENSOR_DELAY_GAME);
        }
        if (web != null) web.onResume();
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (sm != null) sm.unregisterListener(this);
        if (web != null) web.onPause();
    }

    // the reading is always in the frame the user sees: a forced landscape or a
    // multi-window layout turns the screen, and the axes have to turn with it
    private float[] displayFrame(float x, float y, float z) {
        switch (rotation) {
            case Surface.ROTATION_90:  return new float[] { y, -x, z };
            case Surface.ROTATION_180: return new float[] { -x, -y, z };
            case Surface.ROTATION_270: return new float[] { -y, x, z };
            default:                   return new float[] { x, y, z };
        }
    }

    private void publish(float[] v) {
        g = v;
        sampleStr = v[0] + "," + v[1] + "," + v[2];
    }

    @Override
    public void onSensorChanged(SensorEvent e) {
        float x = e.values[0], y = e.values[1], z = e.values[2];
        int type = e.sensor.getType();
        if (type == Sensor.TYPE_GAME_ROTATION_VECTOR || type == Sensor.TYPE_ROTATION_VECTOR) {
            // fused, low-latency orientation: gravity vector in device frame = 3rd row of R
            SensorManager.getRotationMatrixFromVector(rmat, e.values);
            // gravity in device frame = R^T * (0,0,9.81) = third ROW of R (was wrongly the third column)
            publish(displayFrame(rmat[6] * 9.81f, rmat[7] * 9.81f, rmat[8] * 9.81f));
        } else if (type == Sensor.TYPE_GRAVITY) {
            publish(displayFrame(x, y, z));
        } else {
            // low-pass filter the accelerometer: time-based smoothing, no drift while still
            long ts = e.timestamp;
            float dt = lastTs == 0 ? 0.02f : Math.min(0.2f, (ts - lastTs) / 1e9f);
            lastTs = ts;
            float a = dt / (dt + 0.05f);
            if (a > 0.9f) a = 0.9f;
            float[] cur = g;
            publish(displayFrame(cur[0] + (x - cur[0]) * a,
                                 cur[1] + (y - cur[1]) * a,
                                 cur[2] + (z - cur[2]) * a));
        }
    }

    @Override
    public void onBackPressed() {
        if ("settings".equals(currentPage)) {
            web.evaluateJavascript("window.MizanBack && MizanBack()", null);
            return;
        }
        super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        if (tone != null) { tone.release(); tone = null; }
        if (web != null) { web.destroy(); web = null; }
        super.onDestroy();
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) { }

    private class Bridge {
        @JavascriptInterface
        public String sample() {
            return sampleStr;
        }

        @JavascriptInterface
        public boolean hasSensor() {
            return rotv != null || grav != null || accel != null;
        }

        @JavascriptInterface
        public String version() {
            try {
                PackageInfo pi = getPackageManager().getPackageInfo(getPackageName(), 0);
                return pi.versionName == null ? "" : pi.versionName;
            } catch (Throwable t) { return ""; }
        }

        @JavascriptInterface
        public void vibrate(int ms) {
            try {
                if (vib == null) vib = getVib();
                if (vib == null || !vib.hasVibrator()) return;
                if (Build.VERSION.SDK_INT >= 26) {
                    vib.vibrate(VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE));
                } else {
                    vib.vibrate(ms);
                }
            } catch (Throwable t) { }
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
        public void setPage(String p) { currentPage = p; }

        @JavascriptInterface
        public void beep() {
            try {
                if (tone == null) tone = new ToneGenerator(AudioManager.STREAM_MUSIC, 90);
                if (!tone.startTone(ToneGenerator.TONE_PROP_BEEP, 120)) {
                    // the generator can go stale after the stream changes; rebuild once
                    try { tone.release(); } catch (Throwable ignored) { }
                    tone = new ToneGenerator(AudioManager.STREAM_MUSIC, 90);
                    tone.startTone(ToneGenerator.TONE_PROP_BEEP, 120);
                }
            } catch (Throwable t) { }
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
