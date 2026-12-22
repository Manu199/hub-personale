#!/bin/bash
# Compiles and signs /state/qg-schermo.apk. The signing key is made once and stays in /state
# (gitignored): with another key the Fire TV would refuse an update.
set -euo pipefail
PLATFORM=$(find /usr/lib/android-sdk/platforms -name android.jar | head -1)
OUT=$(mktemp -d)
mkdir -p "$OUT/gen" "$OUT/classes"
aapt package -f -m -J "$OUT/gen" -M AndroidManifest.xml -S res -I "$PLATFORM"
javac -nowarn -source 7 -target 7 -encoding UTF-8 -bootclasspath "$PLATFORM" \
  -d "$OUT/classes" $(find src "$OUT/gen" -name '*.java') 2> "$OUT/javac.log" \
  || { cat "$OUT/javac.log"; exit 1; }
dalvik-exchange --dex --output="$OUT/classes.dex" "$OUT/classes"
aapt package -f -M AndroidManifest.xml -S res -I "$PLATFORM" -F "$OUT/app.apk"
(cd "$OUT" && aapt add app.apk classes.dex > /dev/null)
zipalign -f 4 "$OUT/app.apk" "$OUT/aligned.apk"
if [ ! -f /state/firma.keystore ]; then
  # Not a secret worth a password: whoever has this folder already controls the PC.
  keytool -genkeypair -keystore /state/firma.keystore -storepass qgscreen -alias qg \
    -keyalg RSA -keysize 2048 -validity 20000 -dname 'CN=QG' 2> /dev/null
fi
apksigner sign --ks /state/firma.keystore --ks-pass pass:qgscreen \
  --out /state/qg-schermo.apk "$OUT/aligned.apk"
apksigner verify /state/qg-schermo.apk
echo 'App pronta.'
