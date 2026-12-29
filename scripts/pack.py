"""Package a native production build. Keep Unicode names and Unix permissions."""
from hashlib import sha256
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys
import tempfile
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
VERSION = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"]
DIST = ROOT / "dist"
RELEASE = Path(os.environ.get("CARGO_TARGET_DIR", ROOT / "src-tauri/target")) / "release"
BUNDLE = RELEASE / "bundle"


def macos():
    app = BUNDLE / "macos/拾作.app"
    if platform.machine() != "arm64":
        raise RuntimeError("Expected a native Apple silicon build")
    archive = DIST / f"Shizuo-{VERSION}-macOS-arm64.zip"

    def check(bundle):
        subprocess.run(["codesign", "--verify", "--deep", "--strict", bundle], check=True)
        info = bundle / "Contents/Info.plist"
        value = subprocess.check_output(
            ["plutil", "-extract", "CFBundleShortVersionString", "raw", info], text=True
        )
        if value.strip() != VERSION:
            raise RuntimeError("Unexpected app version")

    check(app)
    with ZipFile(archive, "w", ZIP_DEFLATED) as z:
        for file in sorted(app.rglob("*")):
            if file.is_symlink():
                raise RuntimeError("Unexpected symlink inside app bundle")
            if file.is_file():
                z.write(file, file.relative_to(app.parent))
    with tempfile.TemporaryDirectory() as folder:
        subprocess.run(["ditto", "-x", "-k", archive, folder], check=True)
        check(Path(folder) / app.name)
    return [archive]


def windows():
    if platform.machine().lower() not in {"amd64", "x86_64"}:
        raise RuntimeError("Expected a native x64 build")
    base = f"Shizuo-{VERSION}-Windows-x64"
    packages = []
    for kind, suffix, target in (("nsis", "exe", "-Setup.exe"), ("msi", "msi", ".msi")):
        source, = (BUNDLE / kind).glob(f"*_{VERSION}_x64*.{suffix}")
        packages.append(Path(shutil.copyfile(source, DIST / (base + target))))
    archive = DIST / (base + ".zip")
    with ZipFile(archive, "w", ZIP_DEFLATED) as z:
        z.write(RELEASE / "shizuo.exe", "shizuo.exe")
        loader = RELEASE / "WebView2Loader.dll"
        if loader.is_file():
            z.write(loader, loader.name)
        z.write(ROOT / "LICENSE", "LICENSE")
        z.write(ROOT / "THIRD_PARTY.md", "THIRD_PARTY.md")
        for file in sorted((ROOT / "desktop-ui/ocr").glob("*license.txt")):
            z.write(file, "licenses/" + file.name)
    with ZipFile(archive) as z:
        if z.testzip():
            raise RuntimeError("Portable package is damaged")
    return packages + [archive]


if __name__ == "__main__":
    DIST.mkdir(exist_ok=True)
    if sys.platform == "darwin":
        files = macos()
    elif sys.platform == "win32":
        files = windows()
    else:
        raise SystemExit("Run this on macOS or Windows")
    lines = [f"{sha256(p.read_bytes()).hexdigest()}  {p.name}\n" for p in files]
    (DIST / "SHA256SUMS.txt").write_bytes("".join(lines).encode("utf-8"))
    print("".join(lines), end="")
