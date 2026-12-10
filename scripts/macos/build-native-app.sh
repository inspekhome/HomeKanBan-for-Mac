#!/bin/sh
set -eu

# Run this optional build on an Apple Silicon Mac with Apple's developer tools
# already installed. It does not download tools or change security settings.
fail() { printf '%s\n' "$*" >&2; exit 1; }

[ "$#" -eq 2 ] || fail 'Usage: build-native-app.sh PORTABLE_PACKAGE_DIRECTORY NEW_OUTPUT_DIRECTORY'
[ "$(/usr/bin/uname -s)" = Darwin ] || fail 'Build the native application on macOS.'
[ "$(/usr/bin/uname -m)" = arm64 ] || fail 'Use an Apple Silicon Mac and a native arm64 Terminal session.'

mac_version=$(/usr/bin/sw_vers -productVersion)
mac_major=${mac_version%%.*}
mac_minor_tail=${mac_version#*.}
mac_minor=${mac_minor_tail%%.*}
case "$mac_major:$mac_minor" in *[!0-9:]*|'') fail 'Unable to determine the macOS version.' ;; esac
if [ "$mac_major" -lt 13 ] || { [ "$mac_major" -eq 13 ] && [ "$mac_minor" -lt 5 ]; }; then
    fail 'macOS 13.5 or later is required.'
fi

/usr/bin/xcode-select -p >/dev/null 2>&1 || fail 'Apple developer tools are not installed. Install Xcode or its Command Line Tools, then run this script again.'
swift_compiler=$(/usr/bin/xcrun --find swiftc 2>/dev/null) || fail 'The installed developer tools do not provide swiftc.'
[ -x "$swift_compiler" ] || fail 'The Swift compiler is not executable.'
[ -x /usr/bin/codesign ] || fail 'The macOS codesign tool is unavailable.'

source_directory=$(CDPATH= cd -- "$1" && pwd -P) || fail 'The portable package directory could not be opened.'
case "$2" in /*) output_directory=$2 ;; *) output_directory=$(pwd -P)/$2 ;; esac
[ ! -e "$output_directory" ] && [ ! -L "$output_directory" ] || fail 'The output directory already exists. Choose a new directory; existing builds are never overwritten.'
script_directory=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P)

for required in app/server.js runtime/node icons/AIAnode.icns LICENSE THIRD_PARTY_NOTICES.md; do
    [ -f "$source_directory/$required" ] || fail "The portable package is incomplete: $required"
done
[ -x "$source_directory/runtime/node" ] || fail 'The bundled Node runtime is not executable. Extract the complete Mac ZIP while preserving Unix permissions.'
[ -f "$script_directory/Launcher.swift" ] || fail 'Keep Launcher.swift beside this build script.'
runtime_description=$("$source_directory/runtime/node" -p 'process.platform + ":" + process.arch + ":" + process.version') || fail 'The bundled Node runtime could not run on this Mac.'
[ "$runtime_description" = 'darwin:arm64:v24.19.0' ] || fail 'Use the approved Node.js 24.19.0 Darwin arm64 runtime supplied in the portable package.'

mkdir -p -- "$output_directory"
output_directory=$(CDPATH= cd -- "$output_directory" && pwd -P)
bundle="$output_directory/AI Anode for Mac.app"
macos_directory=$bundle/Contents/MacOS
resources=$bundle/Contents/Resources
mkdir -p -- "$macos_directory" "$resources"

# Build resources contain file contents, not Finder/resource-fork metadata.
/usr/bin/ditto --norsrc --noextattr --noacl "$source_directory/app" "$resources/app"
/usr/bin/ditto --norsrc --noextattr --noacl "$source_directory/runtime" "$resources/runtime"
# Mach-O binaries belong in MacOS; keep runtime licenses in Resources.
/bin/mv "$resources/runtime/node" "$macos_directory/node"
/bin/chmod 755 "$macos_directory/node"
/usr/bin/ditto --norsrc --noextattr --noacl "$source_directory/icons/AIAnode.icns" "$resources/AIAnode.icns"
for document in LICENSE THIRD_PARTY_NOTICES.md READ-ME-FIRST.md BUILD-INFO.json README-MAC.md README-MAC.txt USER-GUIDE.md WEB-HOSTING.md; do
    if [ -f "$source_directory/$document" ]; then
        /usr/bin/ditto --norsrc --noextattr --noacl "$source_directory/$document" "$resources/$document"
    fi
done

"$swift_compiler" -target arm64-apple-macos13.5 -O -framework AppKit -framework Security \
    "$script_directory/Launcher.swift" -o "$macos_directory/AIAnode"
/bin/chmod 755 "$macos_directory/AIAnode"

cat > "$bundle/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
  <key>CFBundleIdentifier</key><string>org.inspekhome.aianode</string>
  <key>CFBundleName</key><string>AI Anode for Mac</string>
  <key>CFBundleDisplayName</key><string>AI Anode for Mac</string>
  <key>CFBundleExecutable</key><string>AIAnode</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>0.1.10</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>CFBundleGetInfoString</key><string>AI Anode for Mac 0.1.10-mac.1 — local preview</string>
  <key>CFBundleIconFile</key><string>AIAnode.icns</string>
  <key>LSMinimumSystemVersion</key><string>13.5.0</string>
  <key>LSUIElement</key><false/>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
</dict>
</plist>
PLIST
/usr/bin/plutil -lint "$bundle/Contents/Info.plist"
# iCloud Documents can attach FinderInfo to a newly created .app directory.
# Apple QA1940 forbids that metadata during signing. Remove only FinderInfo
# from this new build, never quarantine or attributes on the source download.
if /usr/bin/xattr -p com.apple.FinderInfo "$bundle" >/dev/null 2>&1; then
    /usr/bin/xattr -d com.apple.FinderInfo "$bundle"
fi
/usr/bin/codesign --force --sign - --identifier org.inspekhome.aianode "$bundle"
/usr/bin/codesign --verify --deep --strict --verbose=2 "$bundle"

printf '\nCreated: %s\n' "$bundle"
printf '%s\n' \
    'This is a local ad-hoc build, not a Developer ID-signed or notarized release.' \
    'Verify Finder startup, Keychain access, saving, Undo and PDF export on this Mac.' \
    'AI Anode for Mac opens in the browser. The native app stays in the Dock. Use its Quit menu or Exit in the workspace to finish saving before exit.'
