#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
: "${VITE_CONVEX_URL:?Set VITE_CONVEX_URL for the target backend}"
sdk="${ANDROID_HOME:-}"
bt="${BUILD_TOOLS:-$sdk/build-tools/35.0.0}"
jar="${ANDROID_JAR:-$sdk/platforms/android-35/android.jar}"
tmp=$(mktemp -d)
mkdir "$tmp/classes"
npm run build
if [[ -n "${ECJ_JAR:-}" ]]; then
  java -jar "$ECJ_JAR" -8 -proc:none -classpath "$jar" -d "$tmp/classes" android/MainActivity.java
else
  javac --release 8 -classpath "$jar" -d "$tmp/classes" android/MainActivity.java
fi
"$bt/d8" --min-api 26 --lib "$jar" --output "$tmp" "$tmp"/classes/lab/wanatn/dimsumqueue/*.class
"$bt/aapt" package -M android/AndroidManifest.xml -S android/res -A dist -I "$jar" -F "$tmp/base.apk"
(cd "$tmp" && zip -q base.apk classes.dex)
"$bt/zipalign" -f 4 "$tmp/base.apk" "$tmp/aligned.apk"
key="${TEST_KEYSTORE:-$tmp/test.p12}"
if [[ ! -f "$key" ]]; then
  export TEST_PASSWORD=$(openssl rand -hex 24)
  keytool -genkeypair -keystore "$key" -storepass:env TEST_PASSWORD -alias test -keyalg RSA -keysize 2048 -validity 3650 -dname "CN=DimSum Test"
fi
"$bt/apksigner" sign --ks "$key" --ks-pass env:TEST_PASSWORD --out ../DimSum-Queue-test.apk "$tmp/aligned.apk"
"$bt/apksigner" verify --verbose ../DimSum-Queue-test.apk
