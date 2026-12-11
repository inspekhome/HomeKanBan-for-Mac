"""Release safety checks without certificates, Apple requests or real app changes."""
import contextlib
import importlib.util
import io
import json
import plistlib
import subprocess
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch


SCRIPT = Path(__file__).resolve().parents[1] / "scripts/build-macos-release.py"
SPEC = importlib.util.spec_from_file_location("macos_release", SCRIPT)
release = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(release)

IDENTITY = "A" * 40
OTHER_IDENTITY = "B" * 40
TEAM = "ABCDEFGHIJ"
CERT_NAME = f"Developer ID Application: Example Inspection ({TEAM})"
SUBMISSION = "01234567-89ab-cdef-0123-456789abcdef"
APP_CDHASH = "d" * 40
LISTING = f'  1) {IDENTITY} "{CERT_NAME}"\n     1 valid identities found\n'


class ReleaseTests(unittest.TestCase):
    def test_release_version_uses_mac_build_identity_with_base_version_fallback(self):
        with tempfile.TemporaryDirectory() as folder:
            source = Path(folder)
            (source / "scripts").mkdir()
            (source / "app.txt").write_text("approved application")
            manifest = {"version": "0.1.10", "macRelease": "0.1.10-mac.2", "files": ["app.txt"]}
            (source / "scripts/public-files.json").write_text(json.dumps(manifest))
            with patch.object(release, "SOURCE", source):
                version, fingerprint = release.source_digest()
                self.assertEqual(version, "0.1.10-mac.2")
                manifest.pop("macRelease")
                (source / "scripts/public-files.json").write_text(json.dumps(manifest))
                self.assertEqual(release.source_digest(), ("0.1.10", fingerprint))

    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix="homekanban-release-test-")
        self.addCleanup(self.temporary.cleanup)
        self.stage = Path(self.temporary.name) / "stage"
        self.stage.mkdir()
        self.output = Path(self.temporary.name) / "public-release"
        self.app = self.stage / "native" / release.APP_NAME
        self.app.mkdir(parents=True)
        (self.stage / "submission.zip").write_bytes(b"signed candidate archive")
        self.state = {
            "version": "0.18.99", "teamId": TEAM, "sourceSHA256": "c" * 64,
            "submissionSHA256": release.digest(self.stage / "submission.zip"),
            "appCDHash": APP_CDHASH,
        }
        code_hash_patch = patch.object(release, "code_hash", return_value=APP_CDHASH, create=True)
        self.code_hash = code_hash_patch.start()
        self.addCleanup(code_hash_patch.stop)
        self.output_capture = io.StringIO()
        contexts = contextlib.ExitStack()
        self.addCleanup(contexts.close)
        contexts.enter_context(contextlib.redirect_stdout(self.output_capture))
        contexts.enter_context(contextlib.redirect_stderr(self.output_capture))

    def test_identity_accepts_exact_name_and_case_insensitive_fingerprint(self):
        self.assertEqual(release.select_identity(CERT_NAME, LISTING), (IDENTITY, TEAM))
        self.assertEqual(release.select_identity(IDENTITY.lower(), LISTING), (IDENTITY, TEAM))

    def test_identity_never_falls_back_to_other_certificate_types_or_partial_names(self):
        listing = LISTING + f'  2) {OTHER_IDENTITY} "Apple Development: Example ({TEAM})"\n'
        for selector in ("-", "Example Inspection", "Developer ID Application", OTHER_IDENTITY, "missing"):
            with self.subTest(selector=selector), self.assertRaises(ValueError):
                release.select_identity(selector, listing)
        installer = LISTING.replace("Developer ID Application:", "Developer ID Installer:")
        with self.assertRaises(ValueError):
            release.select_identity(IDENTITY, installer)

    def test_ambiguous_certificate_name_requires_fingerprint(self):
        listing = LISTING + f'  2) {OTHER_IDENTITY} "{CERT_NAME}"\n'
        with self.assertRaises(ValueError):
            release.select_identity(CERT_NAME, listing)
        self.assertEqual(release.select_identity(OTHER_IDENTITY, listing), (OTHER_IDENTITY, TEAM))

    def test_missing_identity_stops_before_authentication_build_or_output(self):
        arguments = [str(SCRIPT), "--identity", IDENTITY, "--keychain-profile", "private-profile",
                     "--output", str(self.output)]
        with patch.object(release.sys, "argv", arguments), patch.object(release.sys, "platform", "darwin"), \
                patch.object(release.platform, "machine", return_value="arm64"), \
                patch.object(release, "run", return_value=SimpleNamespace(stdout="0 valid identities found")), \
                patch.object(release, "notary") as notary, \
                patch.object(release.tempfile, "mkdtemp") as make_stage:
            self.assertEqual(release.main(), 1)
            notary.assert_not_called()
            make_stage.assert_not_called()
        self.assertFalse(self.output.exists())

    def test_invalid_notary_credentials_stop_before_build_or_output(self):
        arguments = [str(SCRIPT), "--identity", IDENTITY, "--keychain-profile", "private-profile",
                     "--output", str(self.output)]
        with patch.object(release.sys, "argv", arguments), patch.object(release.sys, "platform", "darwin"), \
                patch.object(release.platform, "machine", return_value="arm64"), \
                patch.object(release, "run", return_value=SimpleNamespace(stdout=LISTING)), \
                patch.object(release, "notary", side_effect=subprocess.CalledProcessError(1, "notarytool")), \
                patch.object(release.tempfile, "mkdtemp") as make_stage:
            self.assertEqual(release.main(), 1)
            make_stage.assert_not_called()
        self.assertFalse(self.output.exists())

    def test_acceptance_is_recorded_only_after_status_and_log_agree(self):
        responses = [{"id": SUBMISSION}, {"status": "Accepted"},
                     {"status": "Accepted", "sha256": self.state["submissionSHA256"],
                      "issues": [{"severity": "warning", "message": "Review this warning"}]}]
        with patch.object(release, "notary", side_effect=responses) as notary:
            release.await_acceptance(self.stage, self.state, "private-profile", 60)
        self.assertEqual([call.args[1] for call in notary.call_args_list], ["submit", "info", "log"])
        saved = json.loads((self.stage / "release-state.json").read_text())
        self.assertEqual(saved["submissionId"], SUBMISSION)
        self.assertNotIn("private-profile", (self.stage / "release-state.json").read_text())
        self.assertEqual(json.loads((self.stage / "notary-log.json").read_text())["status"], "Accepted")
        self.assertIn("Review this warning", self.output_capture.getvalue())

    def test_rejection_preserves_submission_and_log_and_never_publishes(self):
        for status in ("Invalid", "Rejected"):
            with self.subTest(status=status):
                state = dict(self.state)
                state.pop("submissionId", None)
                responses = [{"id": SUBMISSION}, {"status": status}, {"status": status, "issues": []}]
                with patch.object(release, "notary", side_effect=responses), \
                        patch.object(release, "verify_signed"), patch.object(release, "run") as run:
                    with self.assertRaises(ValueError):
                        release.finish_release(self.stage, state, "profile", 60, self.output)
                    run.assert_not_called()
                self.assertFalse(self.output.exists())
                self.assertEqual(json.loads((self.stage / "notary-log.json").read_text())["status"], status)
                self.assertEqual(json.loads((self.stage / "release-state.json").read_text())["submissionId"], SUBMISSION)

    def test_timeout_preserves_submission_and_resume_does_not_resubmit(self):
        with patch.object(release, "notary", side_effect=[{"id": SUBMISSION}, {"status": "In Progress"}]), \
                patch.object(release.time, "monotonic", side_effect=[0, 2]), \
                patch.object(release.time, "sleep") as sleep:
            with self.assertRaises(TimeoutError):
                release.await_acceptance(self.stage, self.state, "profile", 1)
            sleep.assert_not_called()
        restored = json.loads((self.stage / "release-state.json").read_text())
        self.assertEqual(restored["submissionId"], SUBMISSION)
        with patch.object(release, "notary", side_effect=[{"status": "Accepted"},
                {"status": "Accepted", "sha256": self.state["submissionSHA256"], "issues": None}]) as notary:
            release.await_acceptance(self.stage, restored, "profile", 60)
        self.assertEqual([call.args[1] for call in notary.call_args_list], ["info", "log"])
        self.assertFalse(self.output.exists())

    def test_upload_success_with_missing_submission_id_is_not_acceptance(self):
        with patch.object(release, "notary", return_value={"status": "Accepted"}) as notary:
            with self.assertRaises(ValueError):
                release.await_acceptance(self.stage, self.state, "profile", 60)
        self.assertEqual(notary.call_count, 1)
        self.assertNotIn("submissionId", self.state)
        saved = json.loads((self.stage / "release-state.json").read_text())
        self.assertTrue(saved["submissionAttempted"])
        self.assertNotIn("submissionId", saved)

    def test_interrupted_submit_never_resubmits_without_explicit_recovery(self):
        with patch.object(release, "notary", side_effect=subprocess.CalledProcessError(1, "notarytool")):
            with self.assertRaises(subprocess.CalledProcessError):
                release.await_acceptance(self.stage, self.state, "profile", 60)
        saved = json.loads((self.stage / "release-state.json").read_text())
        self.assertTrue(saved["submissionAttempted"])
        self.assertNotIn("submissionId", saved)
        with patch.object(release, "notary") as notary:
            with self.assertRaises(ValueError):
                release.await_acceptance(self.stage, saved, "profile", 60)
            notary.assert_not_called()
        self.assertFalse(self.output.exists())

    def test_explicit_recovery_restores_id_without_rebuilding_or_resubmitting(self):
        self.state["submissionAttempted"] = True
        release.write_json(self.stage / "release-state.json", self.state)
        arguments = [str(SCRIPT), "--resume", str(self.stage), "--recover-submission-id", SUBMISSION,
                     "--keychain-profile", "profile", "--output", str(self.output)]
        with patch.object(release.sys, "argv", arguments), patch.object(release.sys, "platform", "darwin"), \
                patch.object(release.platform, "machine", return_value="arm64"), \
                patch.object(release, "run"), patch.object(release, "notary") as notary, \
                patch.object(release, "finish_release") as finish, \
                patch.object(release.tempfile, "mkdtemp") as make_stage:
            self.assertEqual(release.main(), 0)
            notary.assert_not_called()
            make_stage.assert_not_called()
        saved = json.loads((self.stage / "release-state.json").read_text())
        self.assertEqual(saved["submissionId"], SUBMISSION)
        self.assertEqual(finish.call_args.args[1]["submissionId"], SUBMISSION)

    def test_recovery_cannot_replace_a_known_submission_or_adopt_an_unattempted_build(self):
        for attempted, submission_id in ((True, SUBMISSION), (False, None)):
            with self.subTest(attempted=attempted, submission_id=submission_id):
                state = dict(self.state, submissionAttempted=attempted)
                if submission_id:
                    state["submissionId"] = submission_id
                release.write_json(self.stage / "release-state.json", state)
                saved_before = (self.stage / "release-state.json").read_bytes()
                arguments = [str(SCRIPT), "--resume", str(self.stage), "--recover-submission-id", SUBMISSION,
                             "--keychain-profile", "profile", "--output", str(self.output)]
                with patch.object(release.sys, "argv", arguments), patch.object(release.sys, "platform", "darwin"), \
                        patch.object(release.platform, "machine", return_value="arm64"), \
                        patch.object(release, "run"), patch.object(release, "finish_release") as finish:
                    self.assertEqual(release.main(), 1)
                    finish.assert_not_called()
                self.assertEqual((self.stage / "release-state.json").read_bytes(), saved_before)
                self.assertFalse(self.output.exists())

    def test_unknown_status_and_inconsistent_or_error_logs_fail_closed(self):
        responses = [
            [{"status": "Uploaded"}],
            [{"status": "Accepted"}, {"status": "Invalid", "issues": []}],
            [{"status": "Accepted"}, {"status": "Accepted", "sha256": self.state["submissionSHA256"],
                                      "issues": [{"severity": "error", "message": "bad signature"}]}],
        ]
        for sequence in responses:
            with self.subTest(sequence=sequence):
                self.state["submissionId"] = SUBMISSION
                with patch.object(release, "notary", side_effect=sequence), self.assertRaises(ValueError):
                    release.await_acceptance(self.stage, self.state, "profile", 60)
                self.assertFalse(self.output.exists())

    def test_accepted_log_for_different_archive_does_not_authorize_release(self):
        self.state["submissionId"] = SUBMISSION
        for checksum in (None, "f" * 64):
            with self.subTest(checksum=checksum):
                responses = [{"status": "Accepted"}, {"status": "Accepted", "sha256": checksum, "issues": None}]
                with patch.object(release, "notary", side_effect=responses), self.assertRaises(ValueError):
                    release.await_acceptance(self.stage, self.state, "profile", 60)
                self.assertFalse(self.output.exists())

    def test_changed_signed_app_is_rejected_even_if_submission_archive_is_unchanged(self):
        self.code_hash.return_value = "e" * 40
        with patch.object(release, "verify_signed"), patch.object(release, "notary") as notary:
            with self.assertRaises(ValueError):
                release.finish_release(self.stage, self.state, "profile", 60, self.output)
            notary.assert_not_called()
        self.assertFalse(self.output.exists())

    def test_changed_submission_is_rejected_before_contacting_apple(self):
        (self.stage / "submission.zip").write_bytes(b"changed archive")
        with patch.object(release, "verify_signed"), patch.object(release, "notary") as notary:
            with self.assertRaises(ValueError):
                release.finish_release(self.stage, self.state, "profile", 60, self.output)
            notary.assert_not_called()
        self.assertFalse(self.output.exists())

    def test_gatekeeper_failure_does_not_leave_distributable_artifacts(self):
        self.state["submissionId"] = SUBMISSION
        with patch.object(release, "verify_signed"), patch.object(release, "await_acceptance"), \
                patch.object(release, "run"), \
                patch.object(release, "verify_gatekeeper", side_effect=subprocess.CalledProcessError(3, "spctl")):
            with self.assertRaises(subprocess.CalledProcessError):
                release.finish_release(self.stage, self.state, "profile", 60, self.output)
        self.assertFalse(self.output.exists())

    def mocked_packaging(self, events):
        def fake_run(*args, **kwargs):
            if "staple" in args:
                events.append("stapled")
            elif "-c" in args:
                self.assertIn("stapled", events)
                events.append("archived")
                Path(args[-1]).write_bytes(b"archive of stapled application")
            elif "-x" in args:
                events.append("extracted")
                (Path(args[-1]) / release.APP_NAME).mkdir(parents=True)
            return SimpleNamespace(stdout="", stderr="")
        return fake_run

    def test_output_receipt_is_created_only_after_extracted_archive_passes(self):
        self.state["submissionId"] = SUBMISSION
        events = []
        def verify(app, team):
            self.assertFalse(self.output.exists())
            self.assertEqual(team, TEAM)
            events.append("verified extracted" if app != self.app else "verified original")
        with patch.object(release, "verify_signed"), patch.object(release, "await_acceptance"), \
                patch.object(release, "run", side_effect=self.mocked_packaging(events)), \
                patch.object(release, "verify_gatekeeper", side_effect=verify):
            release.finish_release(self.stage, self.state, "private-profile", 60, self.output)
        self.assertEqual(events, ["stapled", "verified original", "archived", "extracted", "verified extracted"])
        receipt = json.loads((self.output / "BUILD-INFO.json").read_text())
        self.assertTrue(receipt["notarized"])
        self.assertTrue(receipt["stapled"])
        self.assertEqual(receipt["submissionId"], SUBMISSION)
        self.assertEqual(receipt["sha256"], release.digest(self.output / receipt["archive"]))
        self.assertEqual((self.output / "SHA256SUMS.txt").read_text(), f"{receipt['sha256']}  {receipt['archive']}\n")
        self.assertNotIn("private-profile", json.dumps(receipt))
        self.assertNotIn(str(self.stage), json.dumps(receipt))
        self.assertEqual(len(list(self.output.iterdir())), 3)

    def test_failure_when_validating_extracted_archive_prevents_public_output(self):
        self.state["submissionId"] = SUBMISSION
        with patch.object(release, "verify_signed"), patch.object(release, "await_acceptance"), \
                patch.object(release, "run", side_effect=self.mocked_packaging([])), \
                patch.object(release, "verify_gatekeeper", side_effect=[None, ValueError("lost staple")]):
            with self.assertRaises(ValueError):
                release.finish_release(self.stage, self.state, "profile", 60, self.output)
        self.assertFalse(self.output.exists())

    def test_copy_failure_removes_new_output_but_keeps_staging_for_retry(self):
        self.state["submissionId"] = SUBMISSION
        with patch.object(release, "verify_signed"), patch.object(release, "await_acceptance"), \
                patch.object(release, "run", side_effect=self.mocked_packaging([])), \
                patch.object(release, "verify_gatekeeper"), \
                patch.object(release.shutil, "copyfile", side_effect=OSError("disk full")):
            with self.assertRaises(OSError):
                release.finish_release(self.stage, self.state, "profile", 60, self.output)
        self.assertFalse(self.output.exists())
        self.assertTrue((self.stage / "submission.zip").exists())

    def test_release_rejects_debug_entitlements_even_when_signatures_verify(self):
        details = f"Authority=Developer ID Application: Example\nTeamIdentifier={TEAM}\nCodeDirectory flags=0x10000(runtime)\nTimestamp=Dec 9, 2026\n"
        debug_entitlements = {"com.apple.security.cs.allow-jit": True, "com.apple.security.get-task-allow": True}
        def fake_run(*args, **kwargs):
            if "--entitlements" in args:
                return SimpleNamespace(stdout=plistlib.dumps(debug_entitlements).decode(), stderr="")
            return SimpleNamespace(stdout="", stderr=details)
        with patch.object(release, "run", side_effect=fake_run), self.assertRaises(ValueError):
            release.verify_signed(self.app, TEAM)

    def test_unsigned_or_wrong_team_metadata_cannot_pass_release_verification(self):
        good = f"Authority=Developer ID Application: Example\nTeamIdentifier={TEAM}\nCodeDirectory flags=0x10000(runtime)\nTimestamp=Dec 9, 2026\n"
        cases = [good.replace("Developer ID Application", "Apple Development"),
                 good.replace(TEAM, "ZZZZZZZZZZ"),
                 good.replace("Timestamp=Dec 9, 2026\n", ""),
                 good.replace("flags=0x10000(runtime)", "flags=0x0")]
        for details in cases:
            with self.subTest(details=details), \
                    patch.object(release, "run", return_value=SimpleNamespace(stdout="", stderr=details)), \
                    self.assertRaises(ValueError):
                release.verify_signed(self.app, TEAM)


if __name__ == "__main__":
    unittest.main()
