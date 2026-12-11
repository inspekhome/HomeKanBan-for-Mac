# AI Anode for Mac — 0.1.10-mac.2

This is an **Apple Silicon Mac application**, developed in an independent copy of HomeKanBan for Mac. It adds note-guided AI photo arrows while preserving report editing, photographs, the customized System Template, editable AI writing instructions, save/backup/restore, and PDF export.

The reference is [AI-Anode v0.1.10, commit 40a337b](https://github.com/inspekhome/AI-Anode/tree/40a337b01c19b9e64aeaafb61319bc6170b284f6). The Mac baseline is HomeKanBan commit `e2a39dd944179e9e31a91692bde2993c8bc8f028`. See the [Mac acceptance record](docs/MAC-ACCEPTANCE.md) for completed and pending checks.

## Download and installation

Download the **Developer ID-signed and Apple-notarized 0.1.10-mac.2 installer** from the [release page](https://github.com/inspekhome/HomeKanBan-for-Mac/releases/tag/v0.1.10-mac.2). Choose `AI-Anode-for-Mac-v0.1.10-mac.2-AppleSilicon-Notarized.zip` for the application, or `AI-Anode-for-Mac-v0.1.10-mac.2-Source.zip` for the complete source snapshot. The old mac.1 preview does not contain these repairs or notarization.

Requires an Apple Silicon Mac (M1 or later), macOS 13.5+, and Google Chrome or Microsoft Edge. Node.js 24.19.0 is included. Back up your workspace, quit the old app, extract the new ZIP and open the complete app bundle. See [Mac instructions](docs/MAC-README.md) and the [User Guide](docs/USER-GUIDE.md).

Apple accepted submission `83b1db0d-ce58-4620-96f5-1fc53dc0fe2c`. The ticket is stapled, and the final ZIP was extracted and accepted by Gatekeeper as **Notarized Developer ID**. The attached BUILD-INFO.json, NOTARIZATION-LOG.json and SHA256SUMS.txt identify the exact installer.

The frozen 160-file source asset matches commit [`ee6e191`](https://github.com/inspekhome/HomeKanBan-for-Mac/tree/ee6e1916aee4b921725682a604f51ccbc99eec95). The release tag adds publication documentation only; application code is identical. The original HomeKanBan main branch and earlier releases are preserved.

## AI photo arrows

In New Note or Edit Note, **AI Annotate** sends that note's complete narrative and all of its photos together to the configured vision-capable HTTPS service. Suggestions are matched by photo ID, remain editable, and require **Add note / Update note** to save. Uncertain targets remain unmarked. A functional issue may identify the clearly matched equipment, with a label explaining that its behavior was reported in the Note and not visually verified.

**AI annotate report** processes notes one at a time, skips completed passes even when no arrows were produced, and saves fully completed notes. Cancel leaves the current incomplete note unchanged. **Retry save** retries local saving without another AI request. **Clear AI arrows** removes the current AI batch while retaining manual marks; it enables a new annotation pass.

The original editor image, rendered image, editable shapes, rotation, AI batch, processed status and up to 50 undo steps per photo remain part of saved reports and backups. Per-photo AI explanations and arrow labels are retained and displayed beneath their photos in the Note, report review and PDF/web exports. A removed arrow no longer displays its label; clearing a pass removes its explanations. Older saved results whose explanations were not retained cannot reconstruct them automatically. AI arrows always require the inspector's review.

## Independent application and data

AI Anode uses its own application bundle, `AI_ANODE_*` configuration, port 38474, `ai-anode.sqlite`, Keychain service, session and browser profile. Its default data directory is `~/AIanode`. HomeKanBan and its data are not moved, overwritten or automatically imported. Use an explicitly selected exported backup to transfer reports. The compatible backup format name remains `soloinspect-backup`.

The current service/model choices and credentials in HomeKanBan are untouched. Configure the independent app in **AI & settings**; the model remains editable and no model is forced. API secrets are encrypted using a separate macOS Keychain key and are excluded from exported report backups.

## Development

Use the pinned Node.js 24.19.0 runtime. The application and release workflow passed **522/522 JavaScript tests with no skips**, **26/26 Python build tests**, and the extracted native-package and PDF checks. Tests use synthetic data, mocked AI responses and a mocked Keychain boundary; they do not establish real-provider recognition accuracy or real credential access. Manual native menu, Dock and recovery-dialog acceptance remains pending. See [Mac acceptance](docs/MAC-ACCEPTANCE.md) for the evidence and limits.

See [local development instructions](docs/DEVELOPMENT-MAC.md) and [publication status](docs/PUBLISHING.md). Source archives contain only manifest-approved files and exclude user data, runtime caches, dependencies and private test evidence.
