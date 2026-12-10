# Publishing HomeKanban

The source repository is intended to be public and MIT licensed. Publish the reviewed source files and a clean application package, never a copy of a working inspection workspace.

## Source

`scripts/public-files.json` lists the files approved for the public source archive. `scripts/prepare-public-source.ps1` copies only those files into a new folder and creates a ZIP. The original development folder also contains private working material that is deliberately excluded.

```powershell
powershell -NoProfile -File scripts/prepare-public-source.ps1
```

To upload through GitHub, extract the source ZIP, open the repository, choose **Add file > Upload files**, and upload the contents of the extracted folder. Keep the `app`, `scripts`, `tests` and `docs` directory structure. Commit the files to the repository. A source ZIP alone is less convenient for browsing and contributions.

## Windows download

Build with Node.js 24.19.0 for Windows x64 and Windows .NET Framework 4.x:

```powershell
$env:HOMEKANBAN_NODE = 'C:\path\to\node.exe'
powershell -NoProfile -File scripts/build.ps1 -Version 0.18.99 -OutputDirectory dist\HomeKanban-Windows-v0.18.99-Public
node scripts/smoke-package.js dist/HomeKanban-Windows-v0.18.99-Public
```

The build requires a new output directory and ZIP filename. It includes the application, launcher, Node runtime, user guide, MIT License and third-party notices. It does not copy inspection data. Use the entire ZIP for distribution; the EXE alone is not a standalone package.

In the GitHub repository, open **Releases > Draft a new release**. Choose a version tag, enter a title and release notes, and attach the Windows ZIP and its SHA-256 file. Mark this trial version as a pre-release. The normal repository **Code > Download ZIP** link downloads source code, not the ready-to-run Windows application.

Do not upload the installed data folder, old development ZIPs, `work`, screenshots of real reports, `.env`, credentials, databases, report HTML/PDF exports or backups. The release ZIP must have `LICENSE`, `THIRD_PARTY_NOTICES.md` and `runtime/LICENSE.txt`.

## Mac signed and notarized download

The published `v0.18.99-mac.1` preview has an ad-hoc local signature and is not
notarized. Its Apple verification warning cannot be fixed by changing a filename,
uploading the same ZIP again, or editing application JavaScript. Build and publish
a new Developer ID-signed, Apple-accepted package with the workflow below.

Prerequisites on an Apple Silicon Mac:

1. Apple Developer Program membership and a **Developer ID Application** signing
   identity, including its private key, in the local Keychain. In Xcode, use
   **Settings > Apple Accounts (or Accounts) > team > Manage Certificates > + >
   Developer ID Application**. Apple requires the Account Holder role to create
   a local Developer ID certificate. If the identity was created on another Mac,
   import the certificate with its private key, not just a downloaded `.cer`.
2. Xcode or current Command Line Tools providing `swiftc`, `notarytool` and `stapler`.
3. An authenticated notarytool profile in Keychain. Create it interactively with
   `xcrun notarytool store-credentials HomeKanBan-notary`, supplying the enrolled
   account, Team ID and app-specific password when prompted. Do not place secrets
   in source files, command history, chat or GitHub assets.

Find the identity's fingerprint with `security find-identity -v -p codesigning`,
then build from stable, reviewed source:

```sh
python3 scripts/build-macos-release.py \
  --identity 'DEVELOPER_ID_CERTIFICATE_SHA1' \
  --keychain-profile HomeKanBan-notary \
  --output dist/HomeKanBan-for-Mac-notarized
```

The script verifies the pinned Node archive, builds a fresh native app in local
temporary storage, replaces Node's upstream debug entitlements with only
`com.apple.security.cs.allow-jit`, and signs Node before the app using Developer ID,
hardened runtime and secure timestamps. It runs the native launcher smoke test
with synthetic data before submitting. The Swift launcher gets no JIT entitlement.

Only Apple's **Accepted** status and accepted log permit the workflow to continue.
It staples the app, validates the ticket and checks Gatekeeper. It then creates
the final ZIP and repeats signature, ticket and Gatekeeper checks on an extracted
copy. `BUILD-INFO.json` and `SHA256SUMS.txt` accompany that verified ZIP. There is
no release output on a rejected submission; an intermediate local ZIP is never a
release artifact. No quarantine attributes or system security settings are changed.

If Apple takes longer than the default 30-minute wait or a check fails, the script
prints a preserved local staging folder. Once `release-state.json` exists, resume
the same submission, without uploading it again:

```sh
python3 scripts/build-macos-release.py \
  --resume '/path/printed/by/the/script' \
  --keychain-profile HomeKanBan-notary \
  --output dist/HomeKanBan-for-Mac-notarized
```

The staging folder contains diagnostics and intermediate builds; keep it private
and do not attach it to GitHub. Fix rejected code in source and start a fresh build.
If upload was attempted but its response was lost, the script stops rather than
uploading again. Find the matching upload using
`xcrun notarytool history --keychain-profile HomeKanBan-notary`, then add
`--recover-submission-id 'SUBMISSION_UUID'` to the resume command. The accepted
Apple log must identify the exact submitted ZIP checksum. Resume also verifies
the sealed app's code hash, which remains stable when its ticket is stapled.
Run `python3 -m unittest discover -s tests -p 'test_macos_release.py'` to verify
release failure handling without credentials. Actual Developer ID and Apple
notarization still require a real release run; mocked tests cannot establish them.

Publish the final ZIP, receipt and checksum as a **new** release in
[inspekhome/HomeKanBan-for-Mac](https://github.com/inspekhome/HomeKanBan-for-Mac),
along with the manifest-approved source archive. Preserve the old preview's honest
signing status. Verify a browser download on a separate Mac before calling the
release fully tested. A normal Internet download confirmation can still appear;
notarization avoids the unidentified/unverified developer block, not every prompt.

Apple references: [Developer ID certificates](https://developer.apple.com/help/account/certificates/create-developer-id-certificates),
[notarization requirements](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution),
[custom workflow](https://developer.apple.com/documentation/security/customizing-the-notarization-workflow).

## Release verification

1. Run the tests from a fresh extracted source archive. Use synthetic report data.
2. Run the packaged application test, including PDF generation with an installed browser.
3. Verify the seed contains only the approved System Template and 11 Fast notes, with a blank profile and no reports, photos, credentials or inspection results. Compare both baseline files to their approved fingerprints; do not package a working database.
4. Recheck licensing whenever dependencies or assets change. Match the Node license to the actual runtime version.
5. Inspect the archive contents and publish its SHA-256. Hashes identify a file; they do not establish that it is safe.

The current release has not completed a clean-machine Windows 10/11 matrix and is not code-signed. State these limits in release notes. Keep personal support logs and customer reports out of public issues.

## Maintained System Template

`app/data/system-template.json` is the owner-approved reusable baseline. On December 6, 2026, the owner requested importing Report notice, sections and components from a supplied inspection report. The baseline retains all 18 sections in report order, adds the report's components and choices, and includes its eight section disclaimers. Three useful checks absent from that individual report remain available: Crawlspace / Floor, Plumbing / Fixtures & drainage, and Electrical / Visible wiring. The blank Exterior placeholder becomes Gas Meter. Only reusable template content is included; no property or client identifiers, photos, selected results, manufacture years, findings or property-specific limitations are imported.

The report notice no longer has the `SAMPLE NOTICE:` prefix. Its list numbering is corrected without changing its meaning. The existing generic scope remains unchanged: `YOUR OWN DISCLAIMER HERE:`, both `(YOUR STATE SoPs)` placeholders and the corresponding bold/italic `scopeRuns` formatting are preserved. Section disclaimers are owner-supplied report wording, not an independent legal or technical review.

`app/data/fast-notes.json` still contains the 11 previously approved Fast notes, including their wording, order and formatting. On October 29, 2026, the owner requested excluding examples with substantial overlap with previously imported InterNACHI Narratives. The four removed examples must not be reimported from a personal workspace or older release. This is a distribution precaution, not an independent copyright clearance.

`app/seed.js` assigns fresh IDs and empty inspection results for new workspaces. The default-template migration upgrades only an exact, untouched previous System Template. It preserves its identity and existing section/component IDs where applicable, makes a recovery backup through the normal workspace migration path, and leaves customized templates, Fast notes and existing report snapshots unchanged. Template edits continue to apply only to future reports. Keep these defaults unless the owner explicitly requests a change; never rebuild them from a working database during routine packaging.
