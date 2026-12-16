#!/usr/bin/env bash
# ميزان (Mizan) - an offline bubble level for Android.
# Build: aapt2 -> javac -> d8 -> zipalign -> apksigner (signing optional).
# There is no Gradle in this project; it has no third-party dependencies.
set -euo pipefail
cd "$(dirname "$0")"

# ---- toolchain (override with env vars) -----------------------------------
BT="${ANDROID_BUILD_TOOLS:-$HOME/Android/Sdk/build-tools/35.0.1}"
ANDROID_JAR="${ANDROID_JAR:-$HOME/Android/Sdk/platforms/android-35/android.jar}"
MIN_SDK="${MIN_SDK:-24}"
TARGET_SDK="${TARGET_SDK:-35}"

[ -x "$BT/aapt2" ] || { echo "aapt2 not found in $BT (set ANDROID_BUILD_TOOLS)" >&2; exit 1; }
[ -f "$ANDROID_JAR" ] || { echo "android.jar not found at $ANDROID_JAR (set ANDROID_JAR)" >&2; exit 1; }
command -v zip >/dev/null || { echo "zip is required (apt install zip)" >&2; exit 1; }

OUT=build
rm -rf "$OUT"
mkdir -p "$OUT/res" "$OUT/gen" "$OUT/classes" "$OUT/dex"

VERSION="$(sed -n 's/.*android:versionName="\([^"]*\)".*/\1/p' app/AndroidManifest.xml | head -1)"
APK="$OUT/mizan-${VERSION:-dev}.apk"

"$BT/aapt2" compile --dir app/res -o "$OUT/res/res.zip"
"$BT/aapt2" link -o "$OUT/base.apk" -I "$ANDROID_JAR" \
  --manifest app/AndroidManifest.xml -R "$OUT/res/res.zip" --java "$OUT/gen" \
  --min-sdk-version "$MIN_SDK" --target-sdk-version "$TARGET_SDK" \
  -A app/assets --auto-add-overlay

javac -encoding UTF-8 -source 8 -target 8 -nowarn -classpath "$ANDROID_JAR" -d "$OUT/classes" \
  $(find app/java "$OUT/gen" -name '*.java')

"$BT/d8" --lib "$ANDROID_JAR" --min-api "$MIN_SDK" --output "$OUT/dex" \
  $(find "$OUT/classes" -name '*.class')
(cd "$OUT/dex" && zip -q -X ../base.apk classes.dex)

"$BT/zipalign" -f -p 4 "$OUT/base.apk" "$OUT/aligned.apk"

# ---- signing (optional) ---------------------------------------------------
# No key material lives in this repository. To sign, export these first:
#   MIZAN_KEYSTORE    path to your keystore (.jks)
#   MIZAN_STORE_PASS  keystore password
#   MIZAN_KEY_PASS    key password
#   MIZAN_KEY_ALIAS   key alias (default: mizan)
# apksigner reads the passwords from the environment, so they never appear on
# the command line or in this script.
if [ -n "${MIZAN_KEYSTORE:-}" ]; then
  : "${MIZAN_STORE_PASS:?set MIZAN_STORE_PASS to sign}"
  : "${MIZAN_KEY_PASS:?set MIZAN_KEY_PASS to sign}"
  "$BT/apksigner" sign --ks "$MIZAN_KEYSTORE" \
    --ks-key-alias "${MIZAN_KEY_ALIAS:-mizan}" \
    --ks-pass env:MIZAN_STORE_PASS --key-pass env:MIZAN_KEY_PASS \
    --out "$APK" "$OUT/aligned.apk"
  echo "signed: $APK"
  "$BT/apksigner" verify --print-certs "$APK" | head -4
else
  cp "$OUT/aligned.apk" "$APK"
  echo "MIZAN_KEYSTORE not set - built UNSIGNED: $APK"
  echo "An unsigned APK will not install until you sign it with apksigner."
fi
