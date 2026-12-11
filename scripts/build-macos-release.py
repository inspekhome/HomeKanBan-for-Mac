#!/usr/bin/env python3
"""Build, Developer ID sign, notarize and verify an Apple Silicon release.

Credentials stay in a preconfigured notarytool Keychain profile. Intermediate
files remain in local temporary storage for inspection/resume after a failure.
Only verified, stapled archives are copied to the requested output directory.
"""
import argparse
import hashlib
import json
import platform
import plistlib
import re
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

SOURCE = Path(__file__).resolve().parent.parent
APP_NAME = "AI Anode for Mac.app"
BUNDLE_ID = "org.inspekhome.aianode"


def run(*args, capture=False, **kwargs):
    return subprocess.run([str(arg) for arg in args], check=True, text=True,
                          capture_output=capture, **kwargs)


def write_json(path, value):
    path.write_text(json.dumps(value, indent=2) + "\n", encoding="utf-8")


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def code_hash(app):
    details = run("/usr/bin/codesign", "-d", "--verbose=4", app, capture=True).stderr
    match = re.search(r"^CDHash=([0-9a-fA-F]{40})$", details, re.M)
    if not match:
        raise ValueError("Unable to identify the sealed app's code hash.")
    return match.group(1).lower()


def select_identity(selector, listing):
    identities = re.findall(r'\b([0-9A-Fa-f]{40})\s+"(Developer ID Application: [^"\n]+ \(([A-Z0-9]{10})\))"', listing)
    matches = [entry for entry in identities
               if selector.lower() == entry[0].lower() or selector == entry[1]]
    if len(matches) != 1:
        raise ValueError("Choose one valid Developer ID Application certificate with its private key. "
                         "Use its exact name or SHA-1 fingerprint from security find-identity -v -p codesigning.")
    fingerprint, _, team = matches[0]
    return fingerprint, team


def source_digest():
    manifest = json.loads((SOURCE / "scripts/public-files.json").read_text(encoding="utf-8-sig"))
    result = hashlib.sha256()
    for name in sorted(manifest["files"]):
        result.update(name.encode() + b"\0" + (SOURCE / name).read_bytes() + b"\0")
    return manifest.get("macRelease", manifest["version"]), result.hexdigest()


def verify_signed(app, team):
    # A leading '=' tells codesign to parse an inline requirement, not a file.
    requirement = f'=anchor apple generic and certificate leaf[subject.OU] = "{team}"'
    for target in (app / "Contents/MacOS/node", app):
        run("/usr/bin/codesign", "--verify", "--strict", "--deep", "-R", requirement, target)
        details = run("/usr/bin/codesign", "-d", "--verbose=4", target, capture=True).stderr
        if ("Authority=Developer ID Application:" not in details or
                f"TeamIdentifier={team}\n" not in details or
                "runtime" not in details or not re.search(r"^Timestamp=.+", details, re.M)):
            raise ValueError("Release signature must use Developer ID, the expected team, hardened runtime and a secure timestamp.")
    result = run("/usr/bin/codesign", "-d", "--entitlements", "-", "--xml",
                 app / "Contents/MacOS/node", capture=True)
    entitlements = plistlib.loads(result.stdout.encode())
    if entitlements != {"com.apple.security.cs.allow-jit": True}:
        raise ValueError("Unexpected Node release entitlements; debug permissions must not be preserved.")


def sign_app(app, identity, team):
    # Node's upstream signature includes debug entitlements. Replace it explicitly;
    # do not use --deep to sign or preserve its upstream entitlements.
    common = ["/usr/bin/codesign", "--force", "--sign", identity, "--options", "runtime", "--timestamp"]
    run(*common, "--entitlements", SOURCE / "scripts/macos/node-release.entitlements.plist",
        app / "Contents/MacOS/node")
    run(*common, "--identifier", BUNDLE_ID, app)
    verify_signed(app, team)


def notary(profile, command, *args):
    try:
        result = run("/usr/bin/xcrun", "notarytool", command, *args,
                     "--keychain-profile", profile, "--output-format", "json", capture=True)
    except subprocess.CalledProcessError as error:
        raise ValueError(f"Apple notarization {command} failed: {error.stderr or error.stdout or 'no diagnostic returned'}") from error
    return json.loads(result.stdout)


def await_acceptance(stage, state, profile, timeout):
    if not state.get("submissionId"):
        if state.get("submissionAttempted"):
            raise ValueError("A submission was attempted but no ID was saved. Check notarytool history, then "
                             "resume with --recover-submission-id. It will not be submitted twice automatically.")
        state["submissionAttempted"] = True
        write_json(stage / "release-state.json", state)
        submission = notary(profile, "submit", stage / "submission.zip")
        submission_id = submission.get("id", "")
        if not re.fullmatch(r"[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}", submission_id):
            raise ValueError("Apple did not return a valid submission ID; inspect the submission before retrying.")
        state["submissionId"] = submission_id
        write_json(stage / "release-state.json", state)
    deadline = time.monotonic() + timeout
    while True:
        info = notary(profile, "info", state["submissionId"])
        write_json(stage / "notary-status.json", info)
        status = info.get("status")
        print(f"Apple notarization: {status} ({state['submissionId']})", flush=True)
        if status in ("Accepted", "Invalid", "Rejected"):
            # Inspect Apple's log even after acceptance; upload success is not approval.
            log = notary(profile, "log", state["submissionId"])
            write_json(stage / "notary-log.json", log)
            if status != "Accepted" or log.get("status") != "Accepted":
                raise ValueError("Apple did not accept this build. See notary-log.json in the staging folder.")
            accepted_hash = log.get("sha256")
            if not isinstance(accepted_hash, str) or accepted_hash.lower() != state["submissionSHA256"]:
                raise ValueError("Apple's accepted submission does not match this build's archive.")
            for issue in log.get("issues") or []:
                print(f"Notary issue: {issue.get('severity')}: {issue.get('message')}", flush=True)
                if issue.get("severity") == "error":
                    raise ValueError("Apple's notarization log contains an error.")
            return
        if status != "In Progress":
            raise ValueError(f"Unexpected notarization status: {status!r}; no release was produced.")
        if time.monotonic() >= deadline:
            raise TimeoutError("Apple is still processing. Resume this staging folder to check the same submission.")
        time.sleep(min(15, max(0, deadline - time.monotonic())))


def verify_gatekeeper(app, team):
    verify_signed(app, team)
    run("/usr/bin/xcrun", "stapler", "validate", app)
    run("/usr/sbin/spctl", "--assess", "--type", "execute", "--verbose=2", app)


def finish_release(stage, state, profile, timeout, output):
    app = stage / "native" / APP_NAME
    verify_signed(app, state["teamId"])
    if code_hash(app) != state["appCDHash"]:
        raise ValueError("The signed application changed since submission; start a new release.")
    if digest(stage / "submission.zip") != state["submissionSHA256"]:
        raise ValueError("The notarization submission archive changed; no release was produced.")
    await_acceptance(stage, state, profile, timeout)
    run("/usr/bin/xcrun", "stapler", "staple", app)
    verify_gatekeeper(app, state["teamId"])
    # ZIP cannot be stapled. Re-create it from the now-stapled app, then check
    # an extracted copy of exactly the archive that will be distributed.
    with tempfile.TemporaryDirectory(prefix="verified-", dir=stage) as temporary:
        final = Path(temporary)
        archive = final / f"AI-Anode-for-Mac-v{state['version']}-AppleSilicon-Notarized.zip"
        run("/usr/bin/ditto", "-c", "-k", "--keepParent", app, archive)
        extracted = final / "extracted"
        run("/usr/bin/ditto", "-x", "-k", archive, extracted)
        verify_gatekeeper(extracted / APP_NAME, state["teamId"])
        receipt = {"product": "AI Anode for Mac", "version": state["version"],
                   "arch": "arm64", "minimumMacOS": "13.5", "archive": archive.name,
                   "sha256": digest(archive), "signing": "Developer ID Application",
                   "teamId": state["teamId"], "notarized": True, "stapled": True,
                   "submissionId": state["submissionId"], "sourceSHA256": state["sourceSHA256"]}
        write_json(final / "BUILD-INFO.json", receipt)
        (final / "SHA256SUMS.txt").write_text(f"{receipt['sha256']}  {archive.name}\n", encoding="ascii")
        # There is never a success receipt in the output on a rejected submission.
        output.mkdir(parents=True, exist_ok=False)
        try:
            for name in (archive.name, "BUILD-INFO.json", "SHA256SUMS.txt"):
                shutil.copyfile(final / name, output / name)
        except BaseException:
            shutil.rmtree(output)
            raise
    print(json.dumps(receipt, indent=2))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--identity", help="Exact Developer ID Application name or certificate SHA-1 fingerprint")
    parser.add_argument("--keychain-profile", required=True, help="Existing notarytool Keychain profile (never a password)")
    parser.add_argument("--output", required=True, type=Path, help="New folder for verified release artifacts")
    parser.add_argument("--resume", type=Path, help="Resume preserved local staging folder without submitting again")
    parser.add_argument("--recover-submission-id", help="With --resume only: recover an upload ID from notarytool history")
    parser.add_argument("--timeout", type=int, default=1800, help="Seconds to poll Apple before preserving work for resume")
    args = parser.parse_args()
    stage = None
    try:
        if sys.platform != "darwin" or platform.machine() != "arm64":
            raise ValueError("Build this release on an Apple Silicon Mac.")
        if args.timeout < 1:
            raise ValueError("--timeout must be positive.")
        if args.recover_submission_id and (not args.resume or not re.fullmatch(
                r"[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}", args.recover_submission_id)):
            raise ValueError("Recovery requires --resume and a valid submission UUID.")
        output = args.output.expanduser().absolute()
        if output.exists() or output.is_symlink():
            raise ValueError("Output already exists. Choose a new --output folder.")
        for tool in ("swiftc", "notarytool", "stapler"):
            run("/usr/bin/xcrun", "--find", tool, capture=True)
        if args.resume:
            stage = args.resume.expanduser().resolve()
            state = json.loads((stage / "release-state.json").read_text())
            if args.recover_submission_id:
                if state.get("submissionId") or not state.get("submissionAttempted"):
                    raise ValueError("Only a previously attempted submission with no saved ID needs recovery.")
                state["submissionId"] = args.recover_submission_id
                write_json(stage / "release-state.json", state)
        else:
            if not args.identity:
                raise ValueError("--identity is required for a new release.")
            listing = run("/usr/bin/security", "find-identity", "-v", "-p", "codesigning", capture=True).stdout
            identity, team = select_identity(args.identity, listing)
            # Authenticate before downloading/building; secret values stay in Keychain.
            notary(args.keychain_profile, "history")
            version, source_hash = source_digest()
            stage = Path(tempfile.mkdtemp(prefix="ai-anode-notarize-"))
            print(f"Preserved local staging folder: {stage}", flush=True)
            app = stage / "native" / APP_NAME
            run(sys.executable, SOURCE / "scripts/build-macos-local.py",
                "--output", stage / "local-build", "--app-output", app)
            if source_digest() != (version, source_hash):
                raise ValueError("Source changed during the build. Start a new release from stable source.")
            # Complete metadata BEFORE signing. Notarization is recorded outside
            # the bundle after acceptance so sealed resources are never edited.
            metadata = {"product": "AI Anode for Mac", "version": version,
                        "platform": "darwin", "arch": "arm64", "minimumMacOS": "13.5",
                        "distribution": "developer-id-candidate", "sourceSHA256": source_hash,
                        "notarizationReceipt": "See the external release BUILD-INFO.json"}
            write_json(app / "Contents/Resources/BUILD-INFO.json", metadata)
            sign_app(app, identity, team)
            run(app / "Contents/MacOS/node", SOURCE / "scripts/smoke-macos-native.js", app, cwd=stage)
            run(app / "Contents/MacOS/node", SOURCE / "scripts/smoke-macos-package.js", app, version, cwd=stage)
            run("/usr/bin/ditto", "-c", "-k", "--keepParent", app, stage / "submission.zip")
            state = {"version": version, "teamId": team, "sourceSHA256": source_hash,
                     "submissionSHA256": digest(stage / "submission.zip"), "appCDHash": code_hash(app)}
            write_json(stage / "release-state.json", state)
        finish_release(stage, state, args.keychain_profile, args.timeout, output)
    except (ValueError, OSError, subprocess.CalledProcessError) as error:
        print(f"Release stopped: {error}", file=sys.stderr)
        if stage:
            print(f"Work preserved at: {stage}\nNo new public download has been published.", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
