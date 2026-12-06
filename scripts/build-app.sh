#!/usr/bin/env bash
# Builds Chalchitra.app with only the Command Line Tools (no Xcode needed).
# Output: build/Chalchitra.app (ad-hoc signed, runs on this Mac).
# With Xcode installed you can use scripts/bootstrap.sh + Chalchitra.xcodeproj instead.
set -euo pipefail
cd "$(dirname "$0")/.."

CONFIG="${1:-release}"
VERSION="$(awk -F'"' '/MARKETING_VERSION/ {print $2}' project.yml)"
BUILD_NUM="$(awk -F'"' '/CURRENT_PROJECT_VERSION/ {print $2}' project.yml)"

swift build -c "$CONFIG"
BIN="$(swift build -c "$CONFIG" --show-bin-path)/Chalchitra"

APP=build/Chalchitra.app
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp "$BIN" "$APP/Contents/MacOS/Chalchitra"

cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>CFBundleDevelopmentRegion</key><string>en</string>
	<key>CFBundleDisplayName</key><string>Chalchitra Studio</string>
	<key>CFBundleName</key><string>Chalchitra</string>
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
echo "Built $APP (version $VERSION). Open it with: open $APP"
