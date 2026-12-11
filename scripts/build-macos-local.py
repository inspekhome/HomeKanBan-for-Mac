#!/usr/bin/env python3
"""Build a self-contained, locally signed Mac app using the pinned Node runtime."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import platform
import runpy
import subprocess
import sys
import tarfile
import tempfile

APP_NAME = "AI Anode for Mac"
APP_BUNDLE_NAME = f"{APP_NAME}.app"


def cache_runtime_member(destination, data):
    """Never truncate a runtime that another test/build process may be using."""
    if destination.exists() and destination.read_bytes() == data:
        return
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(dir=destination.parent, delete=False) as stream:
            temporary = Path(stream.name)
            stream.write(data)
        temporary.chmod(0o755 if destination.name == "node" else 0o644)
        os.replace(temporary, destination)
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)


def main():
    source = Path(__file__).resolve().parent.parent
    builder = runpy.run_path(str(source / "scripts/build-macos.py"))
    manifest = json.loads((source / "scripts/public-files.json").read_text(encoding="utf-8-sig"))
    version = manifest.get("macRelease", builder["VERSION"])
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", default=str(source / "dist" / f"AI-Anode-for-Mac-v{version}"),
                        help="New archive/receipt folder; existing builds are never overwritten")
    parser.add_argument("--app-output", default=str(Path.home() / "Applications" / APP_BUNDLE_NAME),
                        help="New local app path outside iCloud/other synced folders")
    args = parser.parse_args()
    output = Path(args.output).resolve()
    application = Path(args.app_output).expanduser().resolve()
    if sys.platform != "darwin" or platform.machine() != "arm64":
        parser.error("Build this application on an Apple Silicon Mac.")
    if output.exists():
        parser.error("Output already exists. Choose a new --output folder.")
    if application.exists():
        parser.error("Application already exists. Choose a new --app-output path.")
    if application.suffix != ".app":
        parser.error("--app-output must end in .app")
    subprocess.run(["/usr/bin/xcrun", "--find", "swiftc"], check=True, stdout=subprocess.DEVNULL)

    cache = source / ".build-deps"
    cache.mkdir(exist_ok=True)
    archive = cache / builder["RUNTIME_NAME"]
    expected = builder["RUNTIME_SHA256"]
    if not archive.exists():
        # Download into a temporary file so interruption never leaves a cached
        # runtime that appears complete. Never run an unverified download.
        with tempfile.NamedTemporaryFile(dir=cache, suffix=".download") as download:
            subprocess.run(["/usr/bin/curl", "--fail", "--location", "--show-error",
                            "--connect-timeout", "15", "--max-time", "300", "--retry", "2",
                            "--output", download.name,
                            f"https://nodejs.org/dist/v{builder['NODE_VERSION']}/{archive.name}"], check=True)
            data = Path(download.name).read_bytes()
            if hashlib.sha256(data).hexdigest() != expected:
                raise ValueError("Official runtime checksum mismatch; download was not used.")
            archive.write_bytes(data)
    if hashlib.sha256(archive.read_bytes()).hexdigest() != expected:
        raise ValueError(f"Cached runtime checksum mismatch: {archive}")

    runtime = cache / "node" / "bin" / "node"
    runtime.parent.mkdir(parents=True, exist_ok=True)
    prefix = f"node-v{builder['NODE_VERSION']}-darwin-arm64/"
    with tarfile.open(archive, "r:gz") as tar:
        for member, destination in [("bin/node", runtime), ("LICENSE", runtime.parent.parent / "LICENSE")]:
            entry = tar.getmember(prefix + member)
            if not entry.isfile():
                raise ValueError("Unexpected runtime archive member")
            cache_runtime_member(destination, tar.extractfile(entry).read())
    runtime.chmod(0o755)

    # This staging copy contains only manifest-approved application files,
    # not Finder metadata, customer data, or development dependencies.
    # Signing in iCloud Documents is unreliable: File Provider can reattach
    # FinderInfo between codesign and verification. Build in local temporary
    # storage and put the runnable app in the user's local Applications folder.
    with tempfile.TemporaryDirectory(prefix="ai-anode-mac-build-") as staging:
        portable = Path(staging) / "AI-Anode-Portable"
        subprocess.run([sys.executable, str(source / "scripts/build-macos.py"),
                        "--source", str(source), "--runtime-archive", str(archive),
                        "--host-node", str(runtime), "--output", str(portable)], check=True)
        environment = dict(os.environ)
        environment["CLANG_MODULE_CACHE_PATH"] = str(cache / "clang-module-cache")
        environment["SWIFT_MODULECACHE_PATH"] = str(cache / "swift-module-cache")
        subprocess.run(["/bin/sh", str(source / "scripts/macos/build-native-app.sh"),
                        str(portable), str(Path(staging) / "native")], env=environment, check=True)
        application.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(["/usr/bin/ditto", "--norsrc", "--noextattr", "--noacl",
                        str(Path(staging) / "native" / APP_BUNDLE_NAME), str(application)], check=True)
        subprocess.run(["/usr/bin/codesign", "--verify", "--deep", "--strict", str(application)], check=True)

    output.mkdir(parents=True)
    packaged = output / f"{APP_BUNDLE_NAME}.zip"
    subprocess.run(["/usr/bin/ditto", "-c", "-k", "--keepParent", str(application), str(packaged)], check=True)
    checksum = hashlib.sha256(packaged.read_bytes()).hexdigest()
    packaged.with_suffix(".zip.sha256").write_text(f"{checksum}  {packaged.name}\n")
    receipt = {"app": str(application), "zip": str(packaged), "sha256": checksum,
               "version": version, "signing": "local ad-hoc", "notarized": False}
    (output / "BUILD-INFO.json").write_text(json.dumps(receipt, indent=2) + "\n")
    print(json.dumps(receipt, indent=2))


if __name__ == "__main__":
    main()
