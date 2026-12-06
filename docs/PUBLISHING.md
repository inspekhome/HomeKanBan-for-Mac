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
