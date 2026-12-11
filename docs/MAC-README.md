# AI Anode for Mac 0.1.10-mac.2 — Mac distribution

## Requirements and opening

Use an Apple Silicon Mac (M1 or later) with macOS 13.5 or newer. Install Google Chrome or Microsoft Edge. AI Anode opens its workspace in a separate browser profile; it does not reuse your normal browser profile or HomeKanBan's profile.

Extract the complete application ZIP in Finder, move **AI Anode for Mac.app** to a permanent location such as Applications, and open it. Keep the bundle intact; the normal application ZIP does not need a `.command` file. GitHub **Code → Download ZIP** contains source code, not the built application.

If you deliberately use a separate portable package that contains **Start-AI-Anode.command**, open that file and keep its `app` and `runtime` folders beside it.

The native app stays in the Dock while the workspace is running. Click its Dock icon or choose **Open Workspace** from its menu to reopen the workspace. Closing the browser window leaves the app running, as is common for Mac applications.

Use **Exit AI Anode for Mac** in the workspace or **AI Anode for Mac → Quit AI Anode for Mac** to quit. The native Quit menu first asks every registered workspace window to finish its save checks. Unsaved Note drafts and active operations can prevent quitting; finish or cancel them, then try again. If a browser window crashed or closed without disconnecting, a failed attempt offers **Recover and Quit** in the native app or a recovery confirmation in the workspace. Save drafts in any still-open windows first. Confirm only when the unresponsive window is already closed or its unsaved edits are no longer needed; those edits may be lost. Responsive windows still complete their save checks. Accepted saves drain before the database closes. Force Quit is not a normal exit method.

The bundled Node runtime needs no separate installation. Check the external BUILD-INFO.json supplied with the archive for its signing and notarization result. A formal distribution must be Developer ID-signed, accepted by Apple, and include a stapled ticket. Local test builds may instead be ad-hoc signed and blocked by Gatekeeper. Do not disable Gatekeeper. The earlier HomeKanBan notarization is separate from this application.

## AI and voice configuration

Open **AI & settings** and enter the HTTPS Chat Completions endpoint, your chosen vision-capable model, and its API key. Keep using the service/model you intend to use; the app does not force a model name. The independent app does not import HomeKanBan's keys or hosting configuration. Windows DPAPI-encrypted keys cannot be reused on this Mac; re-enter the key if needed.

Secrets are protected with a separate macOS Keychain entry and authenticated encryption. Keys are not written into source files, frontend responses, logs or report backups. If Keychain access is denied or the key is missing, the app asks for correction instead of silently saving plaintext.

**AI Revise** sends the current Note text; **AI Annotate** sends that text and its photos. Voice Input sends the recording to OpenAI. These optional requests may incur provider charges. No such real-provider call is part of the automated acceptance tests.

## Single-note annotation

1. Add the full inspection narrative and all relevant photographs to New Note or Edit Note.
2. Click **AI Annotate**. The complete note and all photos are submitted in one request; order is not used to match findings.
3. Review the arrows, labels and explanations beneath each photo. A **Component reference** identifies equipment; it does not mean the photograph proves a functional defect described in the Note. Clear or unclear views may correctly contain no arrows.
4. Expand the photo editor in place to select and move an arrow or adjust its ends. Rotate and Undo use the same per-photo history.
5. Use **Add note / Update note** to save the draft. The per-photo explanations and arrow labels are retained when reopening, backing up and exporting the report, alongside your own caption. Removed arrows no longer display their labels; Undo can restore them. **Clear AI arrows** also removes explanations for that pass, including results with no located target. Explanations absent from older saved versions cannot be reconstructed automatically.

Changing text, photos, order or edit session while AI runs invalidates its stale result. Invalid, incomplete or cancelled responses do not apply a partial note. The completion marker is retained even when every photo is unlocated. To request another pass, explicitly use **Clear AI arrows** first.

Limits: 30 photos per note, 32 MiB total encoded image content, 34 MiB request body, and approximately 180 seconds per provider call. Limits are checked before submission; the app does not silently split requests or automatically retry a charged AI call.

## Whole-report annotation

Choose **AI annotate report** on the report toolbar. Notes run sequentially, each as its own complete request. Completed notes are skipped. The running control cancels the batch; completed notes can be saved, while the incomplete current note is unchanged. If saving fails, **Retry save** saves the prepared results without calling AI again.

In the Note editor, the square control cancels an active run and clears AI arrows after a completed run. Clearing removes only the recognized AI batch and its associated history, preserving manual annotations. Older flattened pictures whose marks cannot be safely separated remain protected.

## Storage, transfer and rollback

- Application: **AI Anode for Mac.app**, separate from **HomeKanBan for Mac.app**.
- Default data: `~/AIanode/ai-anode.sqlite`.
- Browser profile: `browser-profile` inside the selected AI Anode data folder.
- Logs: `~/Library/Logs/AIAnode/launcher.log`.
- Optional configuration: `AI_ANODE_DATA`, `AI_ANODE_PORT`, `AI_ANODE_BROWSER`, `AI_ANODE_LOG_DIRECTORY`.

Use the app's backup/export and restore controls for report transfer. Restore replaces the destination AI Anode workspace, so keep a backup first. Select a backup explicitly; the app never takes over the original HomeKanBan database. The backup's existing `soloinspect-backup` format identifier remains compatible. Original editor images, current rendered images, editable marks, rotation, AI metadata and up to 50 photo undo steps are included. Imported photographs are resized and compressed; keep the camera originals separately.

To return to the earlier software, quit AI Anode and open the unchanged **HomeKanBan for Mac.app**. Its original reports and settings remain in their original location. Keep the previous application and an exported workspace backup until you have checked the upgrade.

## Complete instructions

See [User Guide](USER-GUIDE.md) for templates, report writing, Mac shortcuts, voice input, backups, recovery and troubleshooting, and [Web Hosting Setup](WEB-HOSTING.md) for optional publishing. The app bundle includes these documents in its Resources folder.
