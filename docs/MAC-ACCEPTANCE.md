# AI Anode for Mac acceptance record

Version: **0.1.10-mac.2**. Verified December 11, 2026. This is a local repair build based on published Mac preview commit `e0bf7711a449c199343d1757e20c502e3b63b17c`. No new GitHub publication or Apple submission was performed.

## Three delivery-review repairs

- **Quit recovery:** a window that never responds during a quit attempt can be removed only after explicit recovery confirmation. One-use recovery tokens expire after two minutes and are invalidated by reconnection. Live windows still complete saving and can block exit. A removed window that resumes locks editing and queued saves while retaining its in-memory contents. Native and browser recovery prompts explain the unsaved-edit risk.
- **AI annotation explanations:** photo-level status and explanations, and arrow-level labels, persist across single-note and batch annotation, saving, reopening, backup, restore and restart. They appear with the photograph in the editor and HTML/PDF exports. Removed arrows stop displaying their labels; Undo restores them. Clearing a pass removes its explanations, including unlocated results. Older versions did not retain these explanations, so already-lost text cannot be reconstructed automatically.
- **Mac documentation:** the bundled User Guide now describes the actual application, Keychain, recovery, photos, AI, backup/restore and Mac shortcuts. It distinguishes the normal `.app` from the optional portable `Start-AI-Anode.command` package. Nine relative documentation links were checked.

The build helper also preserves an unchanged cached runtime and atomically replaces a changed cache entry, avoiding truncation of an executable used by another process.

## Automated regression — passed

- **522 JavaScript tests passed; 0 failed, 0 cancelled, 0 skipped.** Pinned Node.js 24.19.0 ARM64; approximately 15.62 seconds. Evidence: `work/mac2-repair-verification/node-regression-verified.log`.
- **25 Python build tests passed.** Evidence: `work/mac2-repair-verification/python-build-final.log`.
- Added cases cover orphan-window recovery, live-window refusal, cancellation, expiration, reconnection, resumed-window locking, explanation persistence, unlocated results, removal/Undo, clear/rerun, escaping, invalid metadata and atomic runtime caching.

These tests use synthetic workspaces and mocked AI/Keychain boundaries. No real inspection data, API keys or provider requests were used. An earlier run exposed an incomplete AI Revise test fixture, which was corrected to load the real photo helper and use a realistic Note structure. A concurrent build initially interrupted tests by rewriting the shared runtime cache; the cache repair and the final complete test run supersede those interrupted results.

## Actual packaged application — passed

The new ZIP was independently extracted, its SHA-256 checked and its local signature verified with `codesign --verify --deep --strict`. Bundle short version: `0.1.10`; build: `2`. The complete source and the installer have separate checksums in the local delivery folder.

The extracted app's compiled native launcher and bundled runtime passed **10 checks**: startup, runtime, clean defaults, saving, draft-protected quit, duplicate launch, no-browser quit, restart persistence, backup, and explicit recovery from a synthetic lost browser registration followed by restart with saved data intact. Evidence: `work/mac2-repair-verification/native-package.log`.

These are native executable/API checks with synthetic data. They are not manual menu or Dock acceptance.

## Packaged PDF — passed

The extracted app generated two synthetic photographs. One retained its editable AI arrow, 90-degree rotation and two Undo checkpoints. The other remained unmarked with an unlocated explanation. The saved state and JSON backup retained both explanations and the arrow label. Exported HTML contained all three statements.

The **13-page PDF (914,034 bytes)** contains the exact saved annotated JPEG bytes. All three explanatory statements were also found in extracted PDF text. PDFKit rendering showed 11 pages pixel-identical to the earlier reviewed PDF; the changed photo pages 3 and 13 were visually reviewed. Their captions, explanations and labels are visible and legible without overlap or clipping.

Evidence: `work/package-smoke-atU5oe/PACKAGE-SMOKE-RESULT.json`, `work/mac2-repair-verification/package-pdf.log`, and `work/mac2-repair-verification/pdf-render/`.

## Remaining limits

- This local repair package is **ad-hoc signed, not Developer ID-signed or Apple-notarized**. Local signature integrity does not establish public-download Gatekeeper acceptance.
- Desktop control was unavailable in this run. Native menu/Dock/recovery-dialog interactions still need manual acceptance; the underlying protocol, compilation and native executable behavior were tested.
- Real AI recognition and real Keychain credential access remain unverified. No clean-machine or minimum macOS 13.5 acceptance is claimed; this package targets Apple Silicon.
- The original HomeKanBan repository, installed applications and real user workspaces were not modified. The new app was built in a separate temporary location and archived locally; it has not replaced the user's installed copy.
