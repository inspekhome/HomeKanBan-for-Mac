# Local Mac development

This independent checkout was developed locally. On December 11, 2026, the user authorized publishing the existing AI Anode for Mac 0.1.10-mac.1 source and preview installer to `inspekhome/HomeKanBan-for-Mac`. The final mac.2 release subsequently received separate authorization for Developer ID signing, Apple notarization and GitHub publication. Keep private test evidence and user data local.

The subsequent `0.1.10-mac.2` repair build addresses orphan-window quit recovery, saved AI annotation explanations and the Mac user guide. The user accepted this version and authorized Developer ID signing and Apple notarization on December 11, 2026. Keep the ad-hoc local test archive separate from the final verified release; use the external release receipt for signing and notarization results.

## Source and version

- Mac baseline: HomeKanBan commit `e2a39dd944179e9e31a91692bde2993c8bc8f028`.
- AI annotation reference: AI-Anode v0.1.10, commit `40a337b01c19b9e64aeaafb61319bc6170b284f6`.
- Product version: `0.1.10-mac.2`; bundle short version: `0.1.10`; bundle build: `2`; identifier: `org.inspekhome.aianode`.

Changes are integrated by file and function. Preserve the customized default AI instructions, System Template and Fast notes. Original HomeKanBan source, installed application, user data and notarization candidate are separate and must remain unchanged.

## Runtime and tests

Use Node.js **24.19.0 ARM64**, including `node:sqlite`. The local builder verifies the runtime archive against the SHA-256 pinned in `scripts/build-macos.py`. The app includes its runtime; end users do not install Node or npm.

Development tests also require the dependencies in `scripts/editor/package-lock.json`. In a fresh extracted source checkout, install these using npm running with Node.js 24.19.0:

```sh
npm ci --prefix scripts/editor --ignore-scripts
node --version
node --test --test-reporter=tap --test-concurrency=3 --test-timeout=60000 tests/*.test.js
```

Confirm that `node --version` prints `v24.19.0`. If using the verified runtime prepared by the local builder, invoke `.build-deps/node/bin/node` instead of `node`. A local dependency symlink may be used during development, but it must never enter a source archive.

Tests use synthetic workspaces under `work/`, temporary loopback ports and mocked provider responses. Do not point a test at the default user workspace or an existing inspection database. AI tests verify request construction, photo identity, validation, cancellation and persistence; they do not establish real-model visual recognition accuracy. Keychain tests exercise production encryption through a synthetic Keychain command boundary and do not access the user's real keys.

The completed suite and browser observations are recorded in [Mac acceptance](MAC-ACCEPTANCE.md). Keep native package and PDF checks separate from unit/API checks.

## Local app build

Build on an Apple Silicon Mac with the Swift compiler available through Xcode or Command Line Tools. The local builder creates a new app and archive and refuses to overwrite existing output:

```sh
python3 scripts/build-macos-local.py \
  --output dist/AI-Anode-for-Mac-v0.1.10-mac.2-local \
  --app-output '/private/tmp/AI-Anode-local/AI Anode for Mac.app'
```

Choose new paths for each build. This creates an ad-hoc signed local app, not a Developer ID-signed or notarized distribution. Verify the final packaged app and PDF output before declaring that build accepted. Preserve the earlier HomeKanBan candidate exactly; approval of that candidate cannot apply to changed application bytes.

## Source packaging

`scripts/public-files.json` is the explicit allowlist for source packaging. It includes application source, approved baseline assets, tests, lockfiles and documentation. Source packaging must copy only those regular files and reject symbolic links, missing entries and paths escaping the checkout.

Exclude runtime binaries/caches, `node_modules`, `.git`, `work`, `dist`, browser profiles, databases, backups, exports, credentials, private reports and logs. The two JSON files in `app/data/` are reviewed reusable defaults, not user workspaces. Runtime inclusion is appropriate only in the separately built application package.

Windows builders remain reference material. The Mac release helper performs Developer ID signing, signed native/PDF checks, notarization, stapling and extracted-ZIP verification. GitHub publication is a separate explicit action. See [publication status](PUBLISHING.md).
