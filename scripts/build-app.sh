#!/usr/bin/env bash
# Builds Chalchitra Studio with only the Command Line Tools (no Xcode needed).
#
#   ./scripts/build-app.sh            -> build/Chalchitra.app (ad-hoc signed, runs on this Mac)
#   ./scripts/build-app.sh --install  -> also installs "/Applications/Chalchitra Studio.app"
#                                        (or ~/Applications if /Applications is not writable),
#                                        so it shows up in Spotlight, Launchpad and the Dock.
#   Re-run with --install any time to update the installed copy.
#
# With Xcode installed you can use scripts/bootstrap.sh + Chalchitra.xcodeproj instead.
set -euo pipefail
cd "$(dirname "$0")/.."

CONFIG=release
INSTALL=0
for arg in "$@"; do
  case "$arg" in
    --install) INSTALL=1 ;;
    debug|release) CONFIG="$arg" ;;
    *) echo "Unknown option: $arg (use --install, debug or release)"; exit 1 ;;
  esac
done
VERSION="$(awk -F'"' '/MARKETING_VERSION/ {print $2}' project.yml)"
BUILD_NUM="$(awk -F'"' '/CURRENT_PROJECT_VERSION/ {print $2}' project.yml)"

swift build -c "$CONFIG"
BIN="$(swift build -c "$CONFIG" --show-bin-path)/Chalchitra"

APP=build/Chalchitra.app
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp "$BIN" "$APP/Contents/MacOS/Chalchitra"
cp Assets/AppIcon.icns "$APP/Contents/Resources/AppIcon.icns"
cp -R shared/assets/fonts "$APP/Contents/Resources/Fonts"
cp -R shared/assets/licenses "$APP/Contents/Resources/Licenses"
cp THIRD_PARTY_NOTICES.md "$APP/Contents/Resources/" 2>/dev/null || true

cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>CFBundleDevelopmentRegion</key><string>en</string>
	<key>CFBundleDisplayName</key><string>Chalchitra Studio</string>
	<key>CFBundleName</key><string>Chalchitra Studio</string>
	<key>CFBundleIconFile</key><string>AppIcon</string>
	<key>CFBundleIconName</key><string>AppIcon</string>
	<key>CFBundleExecutable</key><string>Chalchitra</string>
	<key>CFBundleIdentifier</key><string>studio.chalchitra.app</string>
	<key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
	<key>CFBundleLocalizations</key><array><string>en</string><string>bn</string></array>
	<key>CFBundlePackageType</key><string>APPL</string>
	<key>CFBundleShortVersionString</key><string>${VERSION}</string>
	<key>CFBundleVersion</key><string>${BUILD_NUM}</string>
	<key>LSMinimumSystemVersion</key><string>14.0</string>
	<key>LSApplicationCategoryType</key><string>public.app-category.video</string>
	<key>NSHighResolutionCapable</key><true/>
	<key>NSPrincipalClass</key><string>NSApplication</string>
	<key>NSMicrophoneUsageDescription</key><string>Chalchitra records your voice for tutorials and voice-overs.</string>
	<key>NSScreenCaptureUsageDescription</key><string>Chalchitra records your screen for tutorials.</string>
	<key>NSSpeechRecognitionUsageDescription</key><string>Chalchitra transcribes audio to create captions.</string>
</dict>
</plist>
PLIST

cat > build/Chalchitra.entitlements <<ENT
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>com.apple.security.app-sandbox</key><false/>
	<key>com.apple.security.device.audio-input</key><true/>
	<key>com.apple.security.files.user-selected.read-write</key><true/>
	<key>com.apple.security.network.client</key><true/>
</dict>
</plist>
ENT

codesign --force --sign - --options runtime --entitlements build/Chalchitra.entitlements "$APP"
codesign --verify --strict "$APP"
echo "Built $APP (version $VERSION)."

if [[ $INSTALL == 0 ]]; then
  echo "Open it with: open $APP    (or install it with: ./scripts/build-app.sh --install)"
  exit 0
fi

DEST_DIR=/Applications
[[ -w "$DEST_DIR" ]] || { DEST_DIR="$HOME/Applications"; mkdir -p "$DEST_DIR"; }
DEST="$DEST_DIR/Chalchitra Studio.app"

# Quit a running copy so it can be replaced.
if pgrep -x Chalchitra >/dev/null; then
  osascript -e 'tell application id "studio.chalchitra.app" to quit' >/dev/null 2>&1 || true
  for _ in 1 2 3 4 5 6 7 8 9 10; do pgrep -x Chalchitra >/dev/null || break; sleep 0.5; done
fi

rm -rf "$DEST"
ditto "$APP" "$DEST"
codesign --force --sign - --options runtime --entitlements build/Chalchitra.entitlements "$DEST"
xattr -dr com.apple.quarantine "$DEST" 2>/dev/null || true
LSREGISTER=/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister
"$LSREGISTER" -f "$DEST"
mdimport "$DEST" 2>/dev/null || true
touch "$DEST"
# Remove the staging copy so Spotlight only lists the installed app.
"$LSREGISTER" -u "$APP" >/dev/null 2>&1 || true
rm -rf "$APP"
echo "Installed $DEST"
echo "Find it with Spotlight (Cmd-Space, type \"Chalchitra\") or in Launchpad. Update later by re-running: ./scripts/build-app.sh --install"
