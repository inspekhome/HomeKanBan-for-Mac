# Preview publication status

AI Anode for Mac `0.1.10-mac.1` is an **Apple Silicon preview**. On December 11, 2026, the user authorized publishing its source and existing installer to `inspekhome/HomeKanBan-for-Mac`. Publish it as a prerelease with an explicit unnotarized status. This authorization does not submit a new Apple notarization. Preserve the earlier HomeKanBan release and its history.

On December 11, 2026, the user accepted the final `0.1.10-mac.2` repair build and explicitly authorized Developer ID signing and Apple notarization. The final result is recorded in the external release BUILD-INFO.json after Apple acceptance and ticket/Gatekeeper checks. No GitHub upload is part of this signing task. The existing public link still describes `mac.1`.

## Separate from the HomeKanBan candidate

The earlier HomeKanBan for Mac application and its Apple notarization candidate belong to the original project. Do not replace their files, change their submission, attach this new build to their release, or treat any approval of that candidate as approval of AI Anode. An accepted signature or notarization result must correspond to the exact application being distributed.

The local test archive remains ad-hoc signed. The separate release workflow uses Developer ID signing and Apple notarization. There is no automatic GitHub publishing step.

## Publication artifacts

Use the local build instructions in [DEVELOPMENT-MAC.md](DEVELOPMENT-MAC.md), choosing new output paths. Keep these artifacts distinct:

- **Source archive:** only the files explicitly listed in `scripts/public-files.json`; no runtime or dependency installation.
- **Application archive:** the independently built `AI Anode for Mac.app`, its bundled verified Node runtime, required notices and local build receipt/checksum.
- **Acceptance evidence:** synthetic test logs and browser/native/PDF checks, retained locally under `work/` and summarized in [MAC-ACCEPTANCE.md](MAC-ACCEPTANCE.md).

An archive hash identifies the exact file. It does not establish Apple approval or replace a launch check. Do not describe pending checks as passed.

## Approved reusable defaults

`app/data/system-template.json` contains the approved Report notice, sections, components, choices and section disclaimers. It retains the generic scope and its formatting. `app/data/fast-notes.json` contains the approved 11 Fast notes. Neither file is generated from a current user database during packaging.

New workspaces receive fresh identifiers, a blank inspector profile and no reports or inspection results. Existing reports and customized templates remain intact; the template migration applies only to an exact untouched previous default. Default AI writing instructions remain editable by the user.

Do not include property/client identifiers, photographs, selected inspection results, API keys, Keychain exports, `.env` files, databases, backups, browser profiles or private PDF/HTML exports in source or app packages.

## Later notarized release

A later Developer ID-signed, notarized AI Anode package must be independently verified and submitted after the user authorizes that work. Do not describe this preview as Apple-approved. Public release assets must omit local absolute paths, private test outputs, credentials and real inspection data. The published `mac.1` installer remains the earlier tested preview. The local `mac.2` installer contains new application code and needs its own future release verification.
