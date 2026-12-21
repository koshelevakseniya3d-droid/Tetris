#!/usr/bin/env bash
# Сборка APK без Gradle: aapt2 → javac → dalvik-exchange → zipalign → apksigner.
#
# Нужно: Java 11+, Node 18+, aapt2, android.jar (платформа 34), dalvik-exchange, zipalign, apksigner.
#   KV_AAPT2        путь к aapt2
#   KV_ANDROID_JAR  путь к android.jar
#   KV_KEYSTORE     файл ключа подписи (.jks) — в репозитории его нет и быть не должно
#   KV_KS_PASS      файл с паролем от ключа (одна строка)
#   KV_KS_ALIAS     имя ключа внутри файла (по умолчанию kvarts)
set -euo pipefail
cd "$(dirname "$0")"

: "${KV_AAPT2:?укажите KV_AAPT2}"
: "${KV_ANDROID_JAR:?укажите KV_ANDROID_JAR}"
: "${KV_KEYSTORE:?укажите KV_KEYSTORE}"
: "${KV_KS_PASS:?укажите KV_KS_PASS}"
ALIAS="${KV_KS_ALIAS:-kvarts}"

read -r VNAME VCODE < VERSION
B=build
rm -rf "$B"
mkdir -p "$B/gen" "$B/classes" "$B/dex" release

echo "== страница игры"
node web/build.js

echo "== ресурсы"
"$KV_AAPT2" compile --dir android/res -o "$B/res.zip"
"$KV_AAPT2" link -o "$B/base.apk" -I "$KV_ANDROID_JAR" \
  --manifest android/AndroidManifest.xml -A android/assets --java "$B/gen" \
  --min-sdk-version 26 --target-sdk-version 34 \
  --version-code "$VCODE" --version-name "$VNAME" "$B/res.zip"

echo "== код"
javac --release 8 -Xlint:-options -cp "$KV_ANDROID_JAR" -d "$B/classes" \
  $(find android/java "$B/gen" -name '*.java')
if find "$B/classes" -name '*.class' -print0 | xargs -0 javap -c -p | grep -q invokedynamic; then
  echo "в классах есть invokedynamic (лямбда или ссылка на метод) — dalvik-exchange их не соберёт" >&2
  exit 1
fi
dalvik-exchange --dex --min-sdk-version=26 --output="$B/dex/classes.dex" "$B/classes"

echo "== упаковка и подпись"
cp "$B/base.apk" "$B/unaligned.apk"
(cd "$B/dex" && zip -q -j ../unaligned.apk classes.dex)
zipalign -f -p 4 "$B/unaligned.apk" "$B/aligned.apk"
OUT="release/Kvarts_${VNAME}.apk"
apksigner sign --ks "$KV_KEYSTORE" --ks-key-alias "$ALIAS" \
  --ks-pass "file:$KV_KS_PASS" \
  --out "$OUT" "$B/aligned.apk"
rm -f "$OUT.idsig"

echo "== проверка"
apksigner verify --verbose "$OUT" | grep -E 'Verifies|Verified using v[123]' || true
"$KV_AAPT2" dump badging "$OUT" | grep -E "^package|^sdkVersion|^targetSdkVersion|^uses-permission|^application-label:|^launchable-activity"
ls -la "$OUT"
sha256sum "$OUT"
