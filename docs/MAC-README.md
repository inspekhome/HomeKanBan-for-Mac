# HomeKanBan for Mac 0.18.99 — Apple Silicon

Mac development and future releases use [inspekhome/HomeKanBan-for-Mac](https://github.com/inspekhome/HomeKanBan-for-Mac). The [original Windows repository and releases](https://github.com/inspekhome/HomeKanban) remain available for the Windows version.

## Locally built Mac application

The Mac project now builds a self-contained `HomeKanBan for Mac.app` on the Mac itself.
Run `python3 scripts/build-macos-local.py` from the project folder with Xcode or
Command Line Tools installed. The output is
`~/Applications/HomeKanBan for Mac.app`; double-click that application.
No Terminal window or separately installed Node.js is required when using the app.
The interface opens in installed Chrome/Edge, or the default browser as a fallback.

The builder downloads and verifies the pinned official Node.js runtime, compiles
the Swift launcher and creates an ad-hoc local signature. It also writes
`HomeKanBan for Mac.app.zip`, a SHA-256 file and a build receipt under
`dist/HomeKanBan-for-Mac-v0.18.99/` in the source project. This local signature
is for development on this Mac. Distribution to other Macs requires Developer ID
signing and Apple notarization to avoid the unverified-developer block; those are
not performed by this local builder. A normal first-open Internet download
confirmation may still appear for notarized apps. Do not turn off Gatekeeper or
system security settings.

For a verified public download, use the separate `scripts/build-macos-release.py`
workflow documented in [Publishing](PUBLISHING.md#mac-signed-and-notarized-download).
It requires a Developer ID Application certificate with its private key and a
notarytool Keychain profile. It re-signs the embedded runtime, checks the native
launcher, waits for Apple's acceptance, staples the ticket and assesses an
extracted copy of the final ZIP. It never silently falls back to a local signature.
The existing `v0.18.99-mac.1` preview remains unnotarized; adding the release script
does not change a previously downloaded app.

An existing output folder is never overwritten. After changing the source, use
`python3 scripts/build-macos-local.py --output "dist/HomeKanBan-for-Mac-next" --app-output "$HOME/Applications/HomeKanBan for Mac-next.app"`
to build a separate copy. Changing source files does not change an already built app.
Keep the executable application outside iCloud or other synced folders: Finder
metadata can otherwise be reattached during signing. Source and ZIP archives
can remain in the project folder.

Reports still use `~/HomeKanban/homekanban.sqlite`, or the previously configured
workspace. The native app and Windows-compatible source share the same data
schema and backup format. The app does not bundle customer data or API keys.
Windows-protected keys must be entered again on Mac; they cannot be decrypted
by macOS Keychain.

Startup errors appear in a dialog; the detailed log is
`~/Library/Logs/HomeKanban/launcher.log`. Use **Exit HomeKanban** inside the app to
finish saving and stop the local service. Opening the app again reopens the
existing instance. A port occupied by an unrelated application is reported
without creating an empty workspace.

For an isolated native acceptance run, use
`.build-deps/node/bin/node scripts/smoke-macos-native.js "$HOME/Applications/HomeKanBan for Mac.app"`.
It verifies startup, saving, reopening, backup and exit with synthetic data under
`work/`, and does not use the inspector's real workspace or credentials.

## Original portable preview

This separate preview is for M1 and later Apple Silicon Macs running macOS 13.5 or newer. It includes the Mac ARM64 Node.js runtime; you do not need to install Node.js, npm or Windows. This package is not for Intel Macs, iPhone or iPad.

## Start

1. Extract the complete ZIP into a folder you control, such as Documents. Keep all its files and folders together.
2. Double-click Start-HomeKanban.command. A Terminal window opens and HomeKanban opens in your browser. Keep that Terminal window open while working.
3. Finish saving your note, then use HomeKanban's Exit button when finished.

Google Chrome or Microsoft Edge installed in Applications provides the app-style window and automatic PDF export. If neither is installed, HomeKanban opens the default browser; use PDF Preview and the browser's Print / Save as PDF option. The browser is not bundled. Voice input depends on the browser's microphone permission and supported audio format.

The preview is not Developer ID signed or notarized. If macOS blocks first launch, verify that this is the expected download and follow Apple's single-app approval instructions: https://support.apple.com/en-us/102445 . Do not disable system-wide security. A managed Mac may require its administrator's approval.

## Your data and keys

New Mac data is saved under your home folder in HomeKanban (~/HomeKanban/homekanban.sqlite). Backups and exports are beside that database. Existing configured workspace locations remain honored. Keep a backup before migrating an existing workspace.

The public package starts with one approved System Template, 11 Fast notes, a blank inspector profile and no customer reports, photos, API keys or hosting passwords. It does not contain or change the owner's installed Windows workspace.

AI Revise, Voice and Web Hosting require your own provider credentials. This Mac adaptation uses your login Keychain to protect an encryption key; individual credentials remain encrypted in the local database. Approve only the expected HomeKanban Keychain request. Cancelling access prevents the operation; credentials are not saved as plain text. Credentials protected by Windows cannot be decrypted on Mac; re-enter them on the Mac instead of copying a Windows credentials database.

Use HomeKanban's backup/export and restore features for moving supported report data between computers. Restore can replace the destination workspace, so keep its backup first.

## Preview verification limits

The Mac runtime is the unmodified official Node.js 24.19.0 ARM64 binary and is checked against the official SHA-256. The ZIP explicitly preserves executable Unix permissions. Shared application tests, platform-adapter tests and package structure can be checked on the Windows build host.

This preview has not yet passed Apple Silicon hardware acceptance. Finder/Terminal first launch, actual Keychain access and cancellation, microphone permission, browser PDF export, Gatekeeper and update/data preservation must be checked on a Mac before treating it as a production release.

The public source also includes scripts/macos/Launcher.swift and build-native-app.sh for producing a native HomeKanBan for Mac.app on a Mac with Xcode command-line tools. That is a separate build step; this portable preview does not disguise a shell script as a native app.
