# AI Anode for Mac acceptance record

Version: **0.1.10-mac.1**. Scope: independent local Mac preview, based on AI-Anode v0.1.10 reference commit `40a337b01c19b9e64aeaafb61319bc6170b284f6` and HomeKanBan Mac baseline `e2a39dd944179e9e31a91692bde2993c8bc8f028`.

This record distinguishes automated, browser, packaged-application and manual-check evidence. Nothing in this record establishes Apple notarization or public-release approval.

## Automated regression — passed

**508 tests passed; 0 failed, 0 cancelled, 0 skipped.** Run duration: approximately 26.25 seconds. Runtime: Node.js 24.19.0 on the development Mac. Evidence retained locally: `work/mac-final-regression.log`.

```sh
node --test --test-reporter=tap --test-concurrency=3 --test-timeout=60000 tests/*.test.js
```

The run used the pinned runtime, synthetic workspaces, local loopback servers and mocked providers. It covered:

- Complete multi-photo Note requests, preservation of the configured endpoint/model, reversed response ordering, photo-ID matching, invalid/duplicate/missing-result rejection, confidence abstention, cancellation and timeout without automatic provider retries.
- Whole-report processing, completed-pass tracking, stale-result protection, atomic Note updates and failed-save retries without another AI request.
- Original images, editable manual/AI marks, rotation, compact per-photo Undo history up to 50 steps, save/reopen, backup/restore and report export data.
- Mac drawing performance, deferred image encoding, preservation of other photo editors, and recovery when image encoding fails.
- Customized System Template, Fast notes, editable default AI instructions, rich text, report workflows, backup capacity and save efficiency.
- Independent application/session/database/browser identity; rejection of original HomeKanBan locations and symbolic/hard-linked database aliases without modifying their targets.
- Native browser registration, draft/AI quit blocking, save-before-ready, cancellation unlock, browser-cache re-registration, stale poll protection and legacy-quit bypass rejection.
- Actual CLI `SIGTERM` during an accepted partial save: the request drained, the process exited cleanly, and reopening verified the saved revision/data.

The separate Python build/release helper suite also passed: **22/22 tests** (`python3 -m unittest discover -s tests -p 'test_*.py'`).

Keychain tests used production authenticated encryption with a mocked Keychain command boundary. They did not read or alter the user's real Keychain. AI image tests used deterministic provider fixtures; they verify application behavior, not real-model recognition quality.

## Chrome interaction — passed

The main task performed these checks in actual Chrome using a synthetic workspace and a mock AI response:

1. A response returned in reversed photo order produced the arrow on the correct first photograph and left the second photograph unlocated/unmarked.
2. In the Note editor, rotation and Undo worked; Save photo followed by Update note persisted the changes.
3. In a saved report, an inline arrow could be selected, its tip dragged, and the edited photo saved. The resulting change was verified.
4. Exit AI Anode displayed **Safely closed** and the synthetic server stopped normally.

The mock-call evidence and synthetic images remain under `work/ui-acceptance/`. These browser checks do not represent a live-provider vision test or a complete browser/OS compatibility matrix.

## Native package — functional checks passed

The compiled Apple Silicon bundle and its bundled Node.js 24.19.0 passed strict local code-signature verification. The actual native launcher was tested with isolated synthetic data for startup, defaults, saving, native-quit draft blocking, duplicate launch without creating a second workspace, safe quit with no browser clients, restart persistence and backup. Evidence: `work/native-final-smoke.log`, `work/native-final-extracted-smoke.log` and the final delivery's `NATIVE-SMOKE.json`. The final ZIP was extracted separately, verified byte-for-byte against the installed app, and subjected to the native smoke checks again.

A normal graphical launch also started the separate Chrome profile and the local service. Its save-aware quit API returned 200, and the resident native process exited. The computer-control tool timed out when inspecting the native application's menu and independent Chrome window. Consequently, direct **Mac menu Quit**, Dock reopen and browser-window-close interaction are **not manually certified** by this run; their supporting native/browser protocol has automated coverage. No forced termination was used to close this test.

The final installer archive, SHA-256 checksums and build receipt are stored with the delivery. The original HomeKanBan files and notarization candidate were not rebuilt or replaced.

## Packaged PDF — passed

Using the final application code and its bundled Node runtime, the package test generated two synthetic photographs with the packaged photo editor. The first retained an editable AI-tagged arrow, a 90-degree rotation and two Undo checkpoints; the second remained unmarked. State and backup comparisons matched. Report HTML used the saved image, and the exported PDF contained the **exact saved annotated JPEG bytes**.

Evidence: `work/package-smoke-u05wP0/PACKAGE-SMOKE-RESULT.json`, `package-annotated-report.pdf` (910,379 bytes), and `synthetic-annotated-rotated.jpg`. All 13 exported PDF pages were rendered and visually inspected, including annotated photos in both summary and system-check views. The arrow, orientation and second unmarked image matched the saved output.

## Limits and publication status

- Real AI provider recognition/localization and real Keychain credential access were not tested.
- Direct native menu/Dock/window-close interactions remain unverified because the computer-control tool timed out, as described above.
- No clean-machine, Intel Mac or broad macOS/browser matrix is claimed.
- This preview is locally ad-hoc signed, not notarized for distribution. The initial acceptance run was local-only. The user authorized GitHub publication of this existing preview on December 11, 2026; no new Apple submission is part of that upload.
- The original HomeKanBan application, workspace and notarization candidate remain separate.
