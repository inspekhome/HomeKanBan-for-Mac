#!/usr/bin/env python3
"""Build the portable Apple Silicon preview without needing a Mac or third-party Python libraries."""
import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
import shutil
import stat
import struct
import subprocess
import tarfile
import zipfile

NODE_VERSION = "24.19.0"
RUNTIME_NAME = f"node-v{NODE_VERSION}-darwin-arm64.tar.gz"
RUNTIME_SHA256 = "8294b7aa9b03997481c06babf1e8b270c859358f27da57a11509afe537ac381d"
VERSION = "0.1.10"


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def write_text(file, value, encoding="utf-8"):
    with file.open("w", encoding=encoding, newline="\n") as stream:
        stream.write(value)


def safe_relative(value):
    path = PurePosixPath(value)
    if path.is_absolute() or ".." in path.parts or "\\" in value or ":" in value:
        raise ValueError("Unsafe public manifest path")
    return path


def write_zip(folder, archive, executables):
    """Write Unix permission metadata explicitly, including when built on Windows."""
    with zipfile.ZipFile(archive, "x", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as output:
        for file in sorted(folder.rglob("*")):
            if file.is_symlink():
                raise ValueError("Release packages cannot contain symbolic links")
            if not file.is_file():
                continue
            relative = file.relative_to(folder).as_posix()
            info = zipfile.ZipInfo(folder.name + "/" + relative, (2026, 12, 6, 0, 0, 0))
            info.create_system = 3
            info.external_attr = (stat.S_IFREG | (0o755 if relative in executables else 0o644)) << 16
            info.compress_type = zipfile.ZIP_DEFLATED
            output.writestr(info, file.read_bytes())
    digest = sha256(archive.read_bytes())
    write_text(archive.with_name(archive.name + ".sha256"),
               f"{digest}  {archive.name}\n", encoding="ascii")
    return digest


def icns_from_ico(ico):
    """Preserve the approved PNG icon pixels; change only the icon container."""
    reserved, kind, count = struct.unpack_from("<HHH", ico)
    if reserved != 0 or kind != 1:
        raise ValueError("Invalid approved ICO")
    types = {16: b"icp4", 32: b"icp5", 64: b"icp6", 128: b"ic07", 256: b"ic08"}
    chunks = []
    seen = set()
    for index in range(count):
        width, height, _, _, _, _, length, offset = struct.unpack_from("<BBBBHHII", ico, 6 + index * 16)
        width, height = width or 256, height or 256
        if width != height or width not in types or width in seen:
            continue
        png = ico[offset:offset + length]
        if len(png) != length or not png.startswith(b"\x89PNG\r\n\x1a\n"):
            raise ValueError("Expected PNG-compressed approved icon")
        if struct.unpack_from(">II", png, 16) != (width, height):
            raise ValueError("Icon PNG dimensions do not match the container")
        chunks.append(types[width] + struct.pack(">I", len(png) + 8) + png)
        seen.add(width)
    if seen != set(types):
        raise ValueError("Missing required Mac icon sizes")
    body = b"".join(chunks)
    return b"icns" + struct.pack(">I", len(body) + 8) + body


def build(args):
    source = Path(args.source).resolve()
    output = Path(args.output).resolve()
    archive = output.with_name(output.name + ".zip")
    if output.exists() or archive.exists() or archive.with_name(archive.name + ".sha256").exists():
        raise ValueError("Choose a new output directory; existing packages are never overwritten")
    manifest = json.loads((source / "scripts/public-files.json").read_text(encoding="utf-8-sig"))
    if manifest["version"] != VERSION:
        raise ValueError("This reviewed builder is pinned to AI Anode for Mac 0.1.10")
    runtime_archive = Path(args.runtime_archive).resolve()
    if sha256(runtime_archive.read_bytes()) != RUNTIME_SHA256:
        raise ValueError("The runtime does not match the official Node.js SHA-256")
    with tarfile.open(runtime_archive, "r:gz") as tar:
        prefix = f"node-v{NODE_VERSION}-darwin-arm64/"
        contents = {}
        for relative in ("bin/node", "LICENSE"):
            entry = tar.getmember(prefix + relative)
            if not entry.isfile():
                raise ValueError("Runtime member must be a regular file")
            contents[relative] = tar.extractfile(entry).read()
    if struct.unpack_from("<II", contents["bin/node"]) != (0xFEEDFACF, 0x0100000C):
        raise ValueError("Expected an ARM64 Mach-O runtime")
    published_license = (source / "docs/NODE-LICENSE.txt").read_bytes()
    if published_license.replace(b"\r\n", b"\n") != contents["LICENSE"].replace(b"\r\n", b"\n"):
        raise ValueError("The bundled license does not match this official runtime")
    app_files = [file for file in manifest["files"] if file.startswith("app/")]
    if not app_files:
        raise ValueError("The public application manifest is empty")
    for file in app_files:
        safe_relative(file)
        if not (source / file).is_file():
            raise ValueError("A public application file is missing: " + file)
    output.mkdir(parents=True)
    (output / "runtime").mkdir()
    (output / "runtime/node").write_bytes(contents["bin/node"])
    (output / "runtime/LICENSE.txt").write_bytes(contents["LICENSE"])
    for relative in app_files:
        target = output / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source / relative, target)
    subprocess.run([str(Path(args.host_node).resolve()), str(source / "scripts/bundle-frontend.js"), str(output)],
                   check=True, cwd=source)
    for source_file, target_file in (
        ("docs/MAC-README.md", "READ-ME-FIRST.md"),
        ("docs/USER-GUIDE.md", "USER-GUIDE.md"),
        ("docs/WEB-HOSTING.md", "WEB-HOSTING.md"),
        ("LICENSE", "LICENSE"),
        ("THIRD_PARTY_NOTICES.md", "THIRD_PARTY_NOTICES.md"),
        ("scripts/macos/Start-AI-Anode.command", "Start-AI-Anode.command"),
    ):
        shutil.copyfile(source / source_file, output / target_file)
    launch = output / "Start-AI-Anode.command"
    launcher_text = launch.read_text(encoding="utf-8-sig").replace("\r\n", "\n")
    write_text(launch, launcher_text)
    (output / "icons").mkdir()
    (output / "icons/AIAnode.icns").write_bytes(icns_from_ico((source / "app/public/branding/ai-anode.ico").read_bytes()))
    shutil.copyfile(source / "app/public/branding/ai-anode.png", output / "icons/AIAnode.png")
    for relative in ("Start-AI-Anode.command", "runtime/node"):
        (output / relative).chmod(0o755)
    info = {
        "product": "AI Anode for Mac", "version": VERSION, "macRelease": manifest.get("macRelease", VERSION),
        "platform": "darwin", "arch": "arm64",
        "minimumMacOS": "13.5", "distribution": "portable-preview",
        "nodeVersion": NODE_VERSION, "runtimeArchive": RUNTIME_NAME,
        "runtimeArchiveSHA256": RUNTIME_SHA256, "nodeBinarySHA256": sha256(contents["bin/node"]),
        "macHardwareAcceptance": "pending", "developerIdSigned": False, "notarized": False,
    }
    write_text(output / "BUILD-INFO.json", json.dumps(info, indent=2) + "\n")
    digest = write_zip(output, archive, {"Start-AI-Anode.command", "runtime/node"})
    print(json.dumps({"archive": str(archive), "bytes": archive.stat().st_size, "sha256": digest,
                      "nodeSHA256": info["nodeBinarySHA256"], "macHardwareAcceptance": "pending"}))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", default=str(Path(__file__).resolve().parent.parent))
    parser.add_argument("--runtime-archive", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--host-node", required=True, help="Node 24 on the build host; not the bundled Mac executable")
    build(parser.parse_args())
