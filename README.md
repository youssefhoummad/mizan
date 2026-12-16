# ميزان · Mizan

An offline bubble level for Android. Everything is computed from the phone's
motion sensors on the device; the app has no `INTERNET` permission and no
tracking of any kind.

Four instruments:

| Mode | Arabic | What it measures |
| --- | --- | --- |
| Level | ميزان المستوى | a glass tube vial; a button turns it a quarter turn to read the other axis |
| Surface | ميزان السطح | a bullseye, both axes at once |
| Dual | ميزان ثنائي | both axes as two numbers plus the combined tilt |
| Angle | زاوية | the angle of the phone from the surface or from an edge, on a dial |

The interface is Arabic (MSA), right to left, portrait, with Western digits.
Settings: instrument style, theme (system / light / dark), units (°, %, mm/m),
decimal precision, tolerance band, and a sound / vibration alert that fires
when the reading enters the tolerance band.

## Building

Requirements:

- JDK 17 (`javac`, `keytool`)
- Android SDK: build-tools **35.0.1** and platform **35** (`android.jar`)

There is no Gradle project here: the app has no third-party dependencies, so
`build.sh` drives `aapt2`, `javac`, `d8`, `zipalign` and `apksigner` directly.

```sh
export ANDROID_BUILD_TOOLS=/path/to/sdk/build-tools/35.0.1
export ANDROID_JAR=/path/to/sdk/platforms/android-35/android.jar
./build.sh
```

The output is `build/mizan-<versionName>.apk`. Without a keystore the script
builds an **unsigned** APK, which is enough to compile and inspect but will not
install on a device until you sign it.

`ANDROID_BUILD_TOOLS` and `ANDROID_JAR` fall back to `$HOME/Android/Sdk/...`;
`MIN_SDK` (24) and `TARGET_SDK` (35) can also be overridden.

### Signing a release

No key material is kept in this repository. To sign, export:

| Variable | Meaning |
| --- | --- |
| `MIZAN_KEYSTORE` | path to your keystore (`.jks`) |
| `MIZAN_STORE_PASS` | keystore password |
| `MIZAN_KEY_PASS` | key password |
| `MIZAN_KEY_ALIAS` | key alias (default `mizan`) |

`apksigner` reads the passwords from the environment (`--ks-pass env:...`), so
they never appear in the script, on the command line or in git.

If you ship updates to an app that is already installed, sign every release
with the **same** keystore: Android only accepts an update signed with the key
the installed copy was signed with.

## Layout

```
app/AndroidManifest.xml          activity, portrait, VIBRATE permission
app/java/com/temzit/mizan/       MainActivity: WebView host + sensor bridge
app/assets/index.html            the whole UI
app/assets/style.css             palette, light and dark themes
app/assets/app.js                sensor read, calibration, alert, settings
app/assets/render.js             the canvas instruments (tube, bullseye, dial)
app/assets/fonts/                subset of Noto Sans Arabic
app/res/                         launcher icon and theme
build.sh                         the build
```

## How it works

`MainActivity` registers the fused rotation vector sensor (gravity sensor and
accelerometer as fallbacks) and exposes the gravity vector to the page through
a small JavaScript bridge. `app.js` eases that direction toward the sensor with
a fixed time constant and derives every reading from that one vector, so the
numbers, the units and the bubble can never disagree. The tube's position is a
fraction of its own length, which keeps the gain identical in both orientations:
full scale is ±5° of real tilt.

## Fonts

`app/assets/fonts/*.ttf` are subsets of Noto Sans Arabic (Copyright 2022 The
Noto Project Authors), licensed under the SIL Open Font License 1.1. The full
licence text is in `LICENSE-OFL.txt`.

## Licence

The application source is released under the MIT licence; see `LICENSE`.
