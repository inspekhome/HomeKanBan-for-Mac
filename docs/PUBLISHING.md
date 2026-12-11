# AI Anode for Mac publication

Version **0.1.10-mac.2** is the Developer ID-signed and Apple-notarized Apple Silicon release authorized for publication to `inspekhome/HomeKanBan-for-Mac` on December 11, 2026. [Download the installer and source](https://github.com/inspekhome/HomeKanBan-for-Mac/releases/tag/v0.1.10-mac.2).

## Exact artifacts

- Installer: `AI-Anode-for-Mac-v0.1.10-mac.2-AppleSilicon-Notarized.zip`.
- Installer SHA-256: `541e474458c520c849024054a001de9b3dd7742cc294534a305030ae5e66568e`.
- Frozen source: `AI-Anode-for-Mac-v0.1.10-mac.2-Source.zip`, all 160 allowlisted source, asset, test and documentation files.
- Source ZIP SHA-256: `892b57eaef2f97c80f84a8eb33216d5e076f62a7926421fabc5c6d35ad34e5ca`.
- Signing-time source commit: `ee6e1916aee4b921725682a604f51ccbc99eec95`. Release-tag differences are publication documentation only.
- Apple submission: `83b1db0d-ce58-4620-96f5-1fc53dc0fe2c`, Accepted. Stapling and Gatekeeper validation passed for the extracted final archive.

The external BUILD-INFO.json and NOTARIZATION-LOG.json bind the original Apple submission, signed application and final stapled ZIP. Repacking produces a different ZIP hash; changing executable code requires a fresh signing and notarization cycle. Do not modify the sealed application or replace the verified asset during documentation updates.

## Source and data boundaries

Application source lives on `codex/ai-anode-mac` and release tags. The original HomeKanBan `main` branch and earlier release assets remain preserved. Use the current release tag or the attached source ZIP when developing this version.

Source archives use `scripts/public-files.json`. Exclude runtime caches, dependency installations, databases, reports, photos, credentials, browser profiles and private test evidence. The reusable defaults in `app/data/` are approved templates and Fast notes, not a user database. Existing customized templates, AI instructions and real reports must not be imported during building.

The separate local ad-hoc archive remains development evidence; it is not the public installer. Future releases must be tested, signed, notarized, stapled and verified independently. There is no automatic publisher. See [acceptance evidence](MAC-ACCEPTANCE.md) and [development instructions](DEVELOPMENT-MAC.md).
