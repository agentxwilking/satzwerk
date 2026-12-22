#!/usr/bin/env bash
# Builds build/glas-widgets.apk without Gradle.
# Needs: ANDROID_HOME with platforms/android-34 and build-tools/35.0.0, JDK 17 or later.
# KEYSTORE: the signing key, made if missing. Keep it: Android takes an update only with the same key.
set -euo pipefail
cd "$(dirname "$0")"
tools="$ANDROID_HOME/build-tools/35.0.0"
jar="$ANDROID_HOME/platforms/android-34/android.jar"
key="${KEYSTORE:-build/debug.keystore}"
mkdir -p build
rm -rf build/work && mkdir -p build/work/{classes,gen,dex}
"$tools/aapt2" compile --dir res -o build/work/res.zip
"$tools/aapt2" link build/work/res.zip -I "$jar" --manifest AndroidManifest.xml --java build/work/gen -o build/work/app.apk
javac -nowarn --release 17 -classpath "$jar" -d build/work/classes $(find src build/work/gen -name '*.java')
"$tools/d8" --release --min-api 31 --lib "$jar" --output build/work/dex $(find build/work/classes -name '*.class')
(cd build/work/dex && zip -q ../app.apk classes.dex)
"$tools/zipalign" -f 4 build/work/app.apk build/work/aligned.apk
[ -f "$key" ] || keytool -genkeypair -keystore "$key" -storepass android -keypass android -alias key -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Glas-Widgets"
"$tools/apksigner" sign --ks "$key" --ks-pass pass:android --out build/glas-widgets.apk build/work/aligned.apk
"$tools/apksigner" verify --print-certs build/glas-widgets.apk
