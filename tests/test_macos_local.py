"""Local runtime cache updates must not invalidate already running processes."""
import importlib.util
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

SCRIPT = Path(__file__).resolve().parents[1] / "scripts/build-macos-local.py"
SPEC = importlib.util.spec_from_file_location("macos_local", SCRIPT)
local = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(local)


class RuntimeCacheTests(unittest.TestCase):
    def test_unchanged_runtime_preserves_file_identity(self):
        with tempfile.TemporaryDirectory() as folder:
            target = Path(folder) / "node"
            local.cache_runtime_member(target, b"verified runtime")
            before = target.stat()
            with patch.object(local.os, "replace") as replace:
                local.cache_runtime_member(target, b"verified runtime")
            replace.assert_not_called()
            self.assertEqual(target.stat().st_ino, before.st_ino)
            self.assertEqual(target.stat().st_mtime_ns, before.st_mtime_ns)
            self.assertEqual(target.stat().st_mode & 0o777, 0o755)

    def test_changed_runtime_keeps_open_readers_intact(self):
        with tempfile.TemporaryDirectory() as folder:
            target = Path(folder) / "node"
            target.write_bytes(b"old runtime")
            with target.open("rb") as active_reader:
                local.cache_runtime_member(target, b"verified replacement")
                self.assertEqual(active_reader.read(), b"old runtime")
            self.assertEqual(target.read_bytes(), b"verified replacement")
            self.assertEqual(list(Path(folder).iterdir()), [target])

    def test_failed_replacement_preserves_cache_and_removes_temporary_file(self):
        with tempfile.TemporaryDirectory() as folder:
            target = Path(folder) / "node"
            target.write_bytes(b"old runtime")
            with patch.object(local.os, "replace", side_effect=OSError("synthetic failure")):
                with self.assertRaises(OSError):
                    local.cache_runtime_member(target, b"verified replacement")
            self.assertEqual(target.read_bytes(), b"old runtime")
            self.assertEqual(list(Path(folder).iterdir()), [target])
