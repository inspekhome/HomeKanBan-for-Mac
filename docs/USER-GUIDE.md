# AI Anode for Mac User Guide

Version 0.1.10-mac.2 · Apple Silicon · English interface

AI Anode for Mac is a local report-writing workspace for home inspectors. It keeps your profile, templates, Fast notes, reports and photographs on this Mac. Report writing and PDF export do not require an AI or hosting account. Optional AI, voice transcription and web publishing use your own services and may incur charges.

This guide describes the Mac application. It does not use Windows EXE launchers, Windows data folders or Windows account encryption.

## 1. Install, open and quit

Use an Apple Silicon Mac (M1 or later), macOS 13.5 or newer, and Google Chrome or Microsoft Edge. The app includes its Node.js runtime; no separate Node.js or npm installation is needed.

For an application download:

1. Download the complete Mac application ZIP from the release assets. GitHub's **Code → Download ZIP** contains source code, not an installed application.
2. Extract the ZIP in Finder. Move **AI Anode for Mac.app** to a permanent location, such as your Applications folder, and open it.
3. Keep the application bundle intact. Do not move files out of **Show Package Contents**.

Check the external **BUILD-INFO.json** supplied with the archive for its signing and notarization result. Formal distributions use a Developer ID signature and an Apple notarization ticket. Local test builds may use an ad-hoc signature and can be blocked by macOS. This guide alone is not proof of notarization; do not disable Gatekeeper.

The workspace opens in a dedicated Chrome or Edge profile, separate from your normal browser profile and HomeKanBan's profile. Its default address is `http://127.0.0.1:38474/`, a service on your own Mac. It is not a public website. The native application stays in the Dock. Click its Dock icon or choose **Open Workspace** from the application's menu to reopen the workspace. Closing a browser window alone leaves the application running.

Use **Exit AI Anode for Mac** in the workspace, or activate the native application and choose **AI Anode for Mac → Quit AI Anode for Mac**. Finish or cancel open Note drafts and active operations when prompted. A failed save keeps the application open so you can resolve the problem. Do not use Force Quit as the normal way to finish work.

If a browser window crashed or closed without disconnecting correctly, a failed quit attempt offers **Recover and Quit** in the native application, or a recovery confirmation in the workspace. First return to any still-open AI Anode windows and save or close their drafts. Confirm recovery only when the unresponsive window has already closed or its unsaved work is no longer needed. Unsaved changes in that window may be lost. Other responsive windows must still finish their save checks. If the missing window reconnects, recovery is cancelled so its edits can be reviewed. If a recovered window later shows **Window disconnected · Reload before editing**, preserve any visible unsaved wording you still need, then reload to reconnect to the saved workspace.

An optional **portable package** is a different layout: only if your package actually includes **Start-AI-Anode.command**, open that file and keep its `app` and `runtime` folders beside it. The normal `.app` download does not contain or require a `.command` launcher. Source-code archives require the development build process.

## 2. Set up User info

Open **User info** in the left navigation. Enter your inspector name, business details, license information and contact details, add a report logo if needed, and save.

**System Themes** offers Blue Gray, Indigo, Sage, Peach, Lavender and Dark Mode. The selection changes the workspace immediately; report export colors, inspection-status colors and annotation colors remain separate.

Each new report captures your current inspector profile. Editing User info does not rewrite existing reports. Use **Update from current profile** inside a report when you want that report to use the new details. The circle at the top right opens User info and shows the report logo or your initials.

## 3. Prepare Templates

Open **Templates**. **System Template** includes the customized Report notice, inspection sections and components. Review every template for your own practice and inspection scope. Existing custom templates are retained during updates.

Choose **Duplicate** to make your own working copy, then **Edit template**:

- Edit the name, **Standard of Practice, Scope & limitations**, and **Report notice**. The scope editor supports bold, italic, underline and 10, 12 or 14 pt text; **Default** uses the normal report size.
- Use **Add Section** and **Add component** to build the checklist. Edit each section's name and notice.
- Drag a section's six-square handle or use its up/down controls to change the order.
- Use **Edit choices & colors** to maintain component choices: Material / description (green), Issue / concern (amber), Others (gray), and Note (red). These purpose colors do not set the component's inspection status.
- Drag a choice's handle, use its arrow buttons, or press **Option+Up / Option+Down** on a focused handle. Some tooltips call Option **Alt**. Choose **Save choices** to keep the dialog's changes.
- Select **Save template**.

New reports copy the selected template's wording, choices, order and scope formatting. Existing reports retain their snapshots. The scope field in Property details is read-only; edit the template before creating a new report if that wording needs to change.

## 4. Create and manage reports

Open **Reports**, choose **Create report**, and select a template. Enter the property address, client, inspection date and other details. Review the inspector profile, scope and notice. Client email and phone are omitted from PDF and web exports unless you select the option to include them; information typed into narratives or photographs remains part of the report.

Report Library sorts by creation time, newest first. Editing an older report does not move it to the top. The Date column shows the inspection date. Search property or client within the current filter. **Unfinished reports**, **Unpaid inspections** and **Web-hosted reports** filter the library; select the same filter again or choose **Show all reports** to clear it. The library displays ten reports per page.

Property address, Client name and Client email have copy controls. If automatic copying is unavailable, the app selects the text in a dialog for **Command+C**. Empty fields do not replace your clipboard.

## 5. Complete System Checks

Each component has four status choices:

| Status | Meaning | Color when selected |
| --- | --- | --- |
| I | Inspected | Green |
| NI | Not Inspected | Orange-yellow |
| NP | Not Present | Gray |
| D | Deficient | Red |

Choose one status per component. For **NI**, record the actual reason in **Limitation**. Selecting a material choice such as Not visible does not itself record a status or explain why inspection was limited. A blank status means no status was recorded.

The status controls at the top of a section apply to its components. Selecting the same status again when it applies across the section clears it. Review exceptions after bulk selection. The section directory's orange dots turn green when every component has a status; this does not establish that other required fields or inspection conclusions are complete.

Select applicable material or condition choices and add component notes or limitations. Multiple choices are allowed. Unchecked choices may appear for reference in the editor and exports; only checked choices apply.

Drag a section's handle or use **Option+Up / Option+Down** on a focused handle to reorder it in the current report. Templates and other reports keep their own order. Notes and photographs stay linked to their components.

The **×** beside a component removes it from the current report, leaving the template unchanged. Linked notes and photos move to **Other observations**. **Undo removal** restores the most recent removal while that report window remains open.

## 6. Write Notes and maintain Fast notes

Choose the **Add note** icon after a component's D status control. New Note and Edit Note show Photos above the narrative and keep the component association automatically. Choose the appropriate finding category and use **Add to summary** when a checklist note should appear in both summaries. Notes created directly in **Summary and pictures** remain included in the summaries.

Select text to apply bold, italic, underline or a text color. **Clear formatting** removes selected formatting or resets the typing style at the cursor. On Mac, use **Command+B** for bold, **Command+Z** to undo text edits, and **Command+Shift+Z** to redo. Pasted wording becomes plain text; pasted images can become note photographs. The editor remembers the Note typing color and bold setting in this browser profile without changing existing note content.

Select a Fast note to append reusable wording, then tailor it to the actual inspection. Drag the Note title bar to move the window or its bottom-right corner to resize it. Choose **Add note** or **Update note** to keep changes. Cancel discards the unsaved editing session; an open Note draft is not saved merely because the main report displays an autosave status.

**Summary** contains narrative text; **Summary and pictures** includes photographs. Their entries link to the same underlying notes. The Summary copy icon copies text only.

Open **Fast notes** to add, edit, delete, format, color and reorder your shared library. The limit is 50 entries and 350 words per entry. Bundled examples are editable; verify each statement before using it. Updating the app does not replace your customized library or restore deleted entries.

## 7. Add and edit photographs

Use **Add photos**, click the empty photo area, drop files, or paste a copied image. Use JPG, PNG or WebP files smaller than 25 MB each, with up to 30 photographs per Note. Drag photos to reorder them; use the corner X to remove one.

The photo edit control expands the editor in place. Tools include rotate left/right, arrow, straight line, row of arrows, rectangle, circle, text, Undo and Save photo. New marks are red. Drag to draw a mark or place its endpoints. Select a mark to move it or adjust its handles. Press **Escape** to return to selection. **Command+Z** acts as photo Undo when the photo canvas has focus.

Choose **Save photo**, then **Add note / Update note** when editing inside a Note. When editing a photograph directly on the report page, **Save photo** finishes that inline edit.

Saved photos retain the original image used by the editor, the rendered result, editable shapes, rotation and up to 50 Undo steps per photo. These survive reopening and backup/restore. Older flattened marks cannot be separated into editable shapes. The app resizes and compresses imported images; keep the camera originals separately.

## 8. Configure AI and revise wording

In **AI & settings**, enter a full HTTPS Chat Completions endpoint, model ID and your API key, then choose **Save API settings**. Use a vision-capable model for photo annotation. This separate application does not import HomeKanBan's credentials. Leave a saved key's field blank to retain it; enter a new key when changing providers.

**Key encrypted & saved** confirms local storage, not an online connection, model availability or API credit. API and voice keys use Keychain-backed encryption for your Mac account. They are excluded from report exports and workspace JSON backups. A Keychain access failure is reported instead of saving plaintext. When moving to another Mac, configure credentials there; copying a report backup does not transfer them.

In **AI Instructions**, edit the instructions in English or Chinese and choose **Save**. Leaving the field blank and saving restores the default. The default asks for professional English that preserves inspection facts, uncertainty, information sources and limitations. It uses description, condition, implication, action and limitation only when supported. Its format is a lowercase opening, periods between sentences, a semicolon at the end of each paragraph, and more than 20 words without invented details. The complete default remains visible and editable in the app.

Saved instructions apply to future **AI Revise** requests across reports; they do not rewrite existing notes and are not included in workspace JSON backups. Keep a separate copy of customized instructions when moving computers.

**AI Revise** sends the entire current Note narrative, including all paragraphs and inserted Fast notes, to the configured provider. It does not send photographs, other notes or separate contact fields. Review the replacement text, then save the Note. **Undo AI revision** restores the wording and formatting from before the last revision, with confirmation if you have edited it since. Errors leave the original wording unchanged; late results do not overwrite an edited or closed Note.

## 9. Use AI photo annotation

In New Note or Edit Note, enter the complete inspection narrative and attach all relevant photographs, then choose **AI Annotate**. It sends that Note's complete text and all its photos together to the configured provider. Suggestions are matched to photos by identity, not by their order.

Review every arrow and the explanation beneath each photograph. A photo may correctly receive no arrows if the target cannot be located. A **Component reference** label identifies equipment associated with the narrative; it does not establish that the photo verifies a functional defect. For example, a photograph may identify a toilet while looseness remains an observation reported in the Note.

Edit or remove arrows as needed, then choose **Add note / Update note**. Per-photo explanations and arrow labels are retained when saving, reopening, exporting and backing up the report. They appear beneath the corresponding photos in the Note, report review and PDF/web output. Your own photo caption remains separate.

Arrow labels follow their editable arrows through movement, rotation and Undo. Removing an arrow removes its displayed label; removing all AI arrows from a located result hides that result's explanation. Undo can restore the associated marks and explanation. **Clear AI arrows** removes that pass's AI explanations and marks, including no-location results, while preserving manual annotations and your own captions. This enables a new pass. Explanations missing from an older saved version cannot be recovered automatically; clear and rerun AI if new explanations are needed.

Changing the Note text, photos, order or editing session while AI runs invalidates the stale result. Invalid, incomplete or cancelled responses do not partially apply a Note. A completed pass remains marked completed even when it produced no arrows. The square control cancels an active run; after a completed run it clears the AI arrows.

For a whole report, choose **AI annotate report** on the report toolbar. Notes run sequentially; completed passes are skipped. Cancelling leaves the current incomplete Note unchanged while completed Notes can be saved. **Retry save** saves already prepared results without making another AI request.

Limits are 30 photos per Note, 32 MiB of total encoded image content, a 34 MiB request body and approximately 180 seconds per provider call. The app does not silently split a Note or automatically retry a charged request. Internet access and provider charges apply; a request may incur a charge even if its result is discarded or times out. Review all AI wording and marks before delivery.

## 10. Use voice input

Open **AI & settings → Voice Input · OpenAI**, enter your OpenAI API key and select **Save voice key**. This is managed separately from AI Revise, although the same key may be entered for both services. It also uses Keychain-backed encryption and is excluded from report backups.

Choose **Voice input** in a Note. The app asks for permission to send recordings to OpenAI on the first use in each report visit; the browser may also request microphone permission. Cancel leaves the microphone off. Leaving or reopening the report requires confirmation again.

Speak, then choose **Stop** to transcribe and append the result. Transcription preserves the spoken language; use AI Revise afterward if translation is wanted. Review the transcript before saving.

Recording stops and transcribes after three minutes, with a 20 MB recording limit. **Cancel voice** discards pending audio. A failed transcription leaves the existing Note unchanged and offers **Retry** while the recording remains in the open Note's memory; another request may incur a charge. Closing the Note or hiding the app stops capture and discards pending audio. Audio files are not saved to disk or included in backups. Saving waits for transcription to finish and does not silently proceed after a failure.

## 11. Save, finalize and export

Report changes autosave. **Save now** requests an immediate save; confirm completion before exiting, refreshing or upgrading. Finish open Note and Fast note drafts separately. If another window saved a newer revision, the app refuses to overwrite it. Use the offered **Back up data** option to preserve that window's work before refreshing, and avoid editing the same workspace in multiple windows.

**Mark finalized** checks required information and links to missing items. Correct them and run the check again. Later report edits return the report to draft. These checks do not validate inspection conclusions or legal coverage.

In Report Library:

| Action | Purpose |
| --- | --- |
| Open | Continue editing. |
| PDF Preview | Review the printable report; the browser's Print dialog can save a PDF. |
| Export PDF | Generate a PDF using installed Chrome or Edge. |
| Export to Web Hosting | Publish through your configured Cloudflare Worker and private R2 storage. |
| Paid / Unpaid | Record payment manually and update an existing hosted report's reminder. |
| Delete | Remove the local report after confirmation. |

Review the exported PDF, including photos and AI explanations, before sending it. Existing downloads do not update when the report changes. If PDF export fails, try PDF Preview and **Print → Save as PDF**, check the browser installation and disk space, and preserve a backup before troubleshooting.

Web hosting is optional. Drag **Export to Web Hosting** fully right to publish; drag **Terminate Web Hosting** fully left to take it offline. There is no second confirmation after a complete drag. Use **Check status** after an interrupted operation. Anyone with the link can read or forward it. Deleting a local report or restoring a backup does not terminate an online publication. See [Web Hosting Setup](WEB-HOSTING.md) before using these controls.

Paid / Unpaid is a manual record, not a payment processor. The hosted report's payment reminder changes at the same URL after confirmation; local PDFs do not change. If cloud synchronization fails, use **Retry payment update**.

## 12. Back up, restore and upgrade

Use **Back up data** from Reports or **AI & settings → Local data & backups → Export backup** regularly. Store a copy outside this Mac. Backups contain the profile, templates, Fast notes, reports and photos, including editable marks and saved AI explanations. They do not include API keys, AI instructions or hosting connection credentials.

**Restore backup** replaces the destination workspace after confirmation; it does not merge reports. Save or close open drafts first and preserve the current workspace in a separate backup. Existing local API settings are retained. Choose the backup explicitly: AI Anode does not automatically take over HomeKanBan data. The compatible backup identifier remains `soloinspect-backup`.

The default database is `~/AIanode/ai-anode.sqlite`. **Local data & backups** shows the folder actually in use. The dedicated browser profile is inside that data folder, and native-launcher diagnostics are in `~/Library/Logs/AIAnode/launcher.log`. HomeKanBan keeps its separate application, database, credentials and browser profile. Do not copy a running SQLite database by itself; export a backup or exit first.

Recovery snapshots are taken before the first save of a session, at ten-minute intervals when saving, and before destructive edits, restore or migration. They are retained locally and are not automatically removed. Snapshots do not replace an external backup. Workspace data, including original editor images and Undo history, must fit the 100 MiB saved-state limit. Backup imports accept up to 200 MiB to read older indented files, but restored content must still fit the 100 MiB limit.

Before updating: export a backup, finish and save drafts, quit the old application, then open the new complete app bundle. Keep the previous application and backup until you have checked your reports. Confirm the version in **About AI Anode for Mac**; an old Dock item may reopen an older copy. To return to HomeKanBan, quit AI Anode and open **HomeKanBan for Mac.app**; its original data remains separate.

## 13. Troubleshooting and shortcuts

- **The download is blocked by macOS:** check the release's signing status. Use the final Developer ID-signed and notarized archive; do not treat the presence of an app icon as proof of approval.
- **The browser cannot connect:** open AI Anode for Mac so its local service is running. Use **Open Workspace** to return to the correct dedicated profile.
- **Quit is blocked:** finish or cancel live drafts and active operations. For a window that crashed or has already closed, use the explicit recovery flow described in section 1 after considering any unsaved work.
- **A key cannot be read:** resolve the Keychain prompt or enter the key again in AI & settings. A report backup does not include credentials.
- **An update looks unchanged:** quit the old app, launch the new bundle, and check About. Do not delete your workspace to refresh the application.
- **Need support:** provide the version, steps and error text. Use synthetic examples; do not attach client reports, photos, API keys or backups to a public issue.

| Mac shortcut | Context |
| --- | --- |
| Command+O | Open Workspace while the native AI Anode application is active. |
| Command+Q | Quit while the native AI Anode application is active; save checks still apply. |
| Command+C / Command+V | Copy/paste in text fields; images can be pasted into a Note. |
| Command+B | Toggle bold in the Note text editor. |
| Command+Z / Command+Shift+Z | Undo/redo text edits in the text editor. |
| Command+Z | Undo a photo edit when the photo canvas is focused. |
| Option+Up / Option+Down | Reorder a focused section or choice handle; Option is labeled Alt in some tooltips. |
| Escape | Return a focused photo editor to selection. |

When the browser is the active app, macOS menu shortcuts belong to that browser. Use the workspace's **Exit AI Anode for Mac** control for an unambiguous application exit.

## License

The application code and documentation are MIT licensed. Preserve the required notices when modifying or redistributing them. See LICENSE and THIRD_PARTY_NOTICES.md in the package. AI providers, hosting services and imported content have their own terms.
