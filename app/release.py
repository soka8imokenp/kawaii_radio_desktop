"""Windows x64 uchun NSIS paketini yig‘adi. Imzolash uchun prepare_release.py ishlatiladi."""
import json
import os
from pathlib import Path
import shutil
import subprocess

app = Path(__file__).resolve().parent
dist = app.parent / "dist"
version = json.loads((app / "tauri.conf.json").read_text(encoding="utf-8"))["version"]
target = os.environ.get("CARGO_BUILD_TARGET") or next(
    line.split(": ", 1)[1] for line in subprocess.check_output(["rustc", "-vV"], text=True).splitlines()
    if line.startswith("host: ")
)
if not target.startswith("x86_64-pc-windows-"):
    raise SystemExit("Windows x64 muhiti kerak")
build = app / os.environ.get("CARGO_TARGET_DIR", "target") / target / "release"
subprocess.run(["cargo", "tauri", "build", "--target", target, "--bundles", "nsis",
                "--config", '{"bundle":{"createUpdaterArtifacts":false}}'], cwd=app, check=True)
dist.mkdir(exist_ok=True)
exe = build / "bundle" / "nsis" / f"Kawaii Radio_{version}_x64-setup.exe"
dest = dist / f"KawaiiRadio-{version}-setup.exe"
shutil.copyfile(exe, dest)
print(dest)
