#!/usr/bin/env bash
# Builds the signed release APK (arm64-v8a) and puts it with release.json into server/release/
# for the Ougi site image (Ougi 02, T06). Used by CI and by the local stand.
# Needs OUGI_KEYSTORE_PATH, OUGI_KEYSTORE_PASSWORD, OUGI_KEY_ALIAS, OUGI_KEY_PASSWORD;
# OUGI_VERSION_CODE overrides the commit count (the local stand builds N and N+1).
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
: "${OUGI_KEYSTORE_PATH:?}" "${OUGI_KEYSTORE_PASSWORD:?}" "${OUGI_KEY_ALIAS:?}" "${OUGI_KEY_PASSWORD:?}"
export OUGI_VERSION_CODE="${OUGI_VERSION_CODE:-$(git rev-list --count HEAD)}"
version=$(node -p "require('./app.json').expo.version")

CI=1 npx expo prebuild --platform android --no-install >/dev/null
(cd android && ./gradlew --quiet assembleRelease -PreactNativeArchitectures=arm64-v8a)

apk=android/app/build/outputs/apk/release/app-release.apk
[[ -s "$apk" ]] || { echo "release APK missing" >&2; exit 1; }
mkdir -p server/release
cp "$apk" server/release/ougi.apk
node scripts/release-manifest.mjs server/release/ougi.apk "$OUGI_VERSION_CODE" "$version" > server/release/release.json
cat server/release/release.json
