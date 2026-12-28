"""Barcha paketlarni birgalikda imzolaydi. Tarmoqqa hech narsa yubormaydi."""
import argparse
import datetime
import hashlib
import json
import os
from pathlib import Path
import plistlib
import subprocess
import tarfile

APP = Path(__file__).resolve().parent
DIST = APP.parent / "dist"
CONFIG = json.loads((APP / "tauri.conf.json").read_text(encoding="utf-8"))
VERSION = CONFIG["version"]
BASE = "https://radio.kawaii.uz/files/desk/"
PREFIX = "KawaiiRadio-" + VERSION
MAC = PREFIX + "-universal"
FILES = {
    "windows-x86_64": PREFIX + "-setup.exe",
    "linux-x86_64": PREFIX + "_amd64.AppImage",
    "linux-x86_64-deb": PREFIX + "_amd64.deb",
    "linux-x86_64-rpm": PREFIX + ".x86_64.rpm",
    "darwin-universal-dmg": MAC + ".dmg",
    "darwin-aarch64": MAC + ".app.tar.gz",
    "darwin-x86_64": MAC + ".app.tar.gz",
}


def require(ok, message):
    if not ok:
        raise SystemExit(message)


def sha256(path):
    digest = hashlib.sha256()
    with path.open("rb") as f:
        for data in iter(lambda: f.read(1024 * 1024), b""):
            digest.update(data)
    return digest.hexdigest()


def check_mac(folder, adhoc=False):
    checks = folder / (MAC + ".sha256")
    if adhoc and (folder / (MAC + ".local.sha256")).exists():
        checks = folder / (MAC + ".local.sha256")
        print("Ogohlantirish! Apple Developer ID va notarial tasdiq yo‘q. macOS ishga tushirishni cheklashi mumkin.")
    require(checks.is_file(), f"{checks} topilmadi. Imzolangan macOS paketlari kerak.")
    sums = checks.read_text(encoding="ascii").splitlines()
    for suffix in (".dmg", ".app.tar.gz"):
        path = folder / (MAC + suffix)
        require(path.is_file() and f"{sha256(path)}  {path.name}" in sums,
                f"{path.name} topilmadi yoki SHA-256 mos kelmadi")
    with tarfile.open(folder / (MAC + ".app.tar.gz"), "r:gz") as archive:
        info = plistlib.loads(archive.extractfile("Kawaii Radio.app/Contents/Info.plist").read())
        require(info["CFBundleIdentifier"] == CONFIG["identifier"] and
                info["CFBundleShortVersionString"] == VERSION, "macOS versiyasi yoki identifikatori noto‘g‘ri")
    print(f"macOS {VERSION} OK")


def sign(path):
    key = Path(os.environ.get("KR_UPDATER_KEY", Path.home() / "kawaii-keys/desk-updater.key"))
    require(key.is_file(), "KR_UPDATER_KEY orqali yopiq kalit manzilini belgilang")
    env = os.environ.copy()
    env.pop("TAURI_SIGNING_PRIVATE_KEY", None)
    env["TAURI_SIGNING_PRIVATE_KEY_PATH"] = str(key.resolve())
    env.setdefault("TAURI_SIGNING_PRIVATE_KEY_PASSWORD", "")
    cli = ["node", env["TAURI_CLI_JS"]] if env.get("TAURI_CLI_JS") else ["cargo", "tauri"]
    subprocess.run(cli + ["signer", "sign", "--app-version", VERSION, str(path)],
                   check=True, cwd=APP, env=env, stdout=subprocess.DEVNULL)
    return Path(str(path) + ".sig").read_text(encoding="ascii").strip()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--check-mac", type=Path, metavar="PAPKA")
    mode.add_argument("--verify", action="store_true")
    mode.add_argument("--prepare", metavar="IZOH")
    parser.add_argument("--adhoc-mac", action="store_true",
                        help="Apple notarial tasdig‘isiz macOS paketini alohida ruxsat bilan qabul qilish")
    args = parser.parse_args()
    if args.check_mac:
        return check_mac(args.check_mac, adhoc=True)

    manifest = DIST / "latest.json"
    missing = [n for n in sorted(set(FILES.values())) if not (DIST / n).is_file() or not (DIST / n).stat().st_size]
    require(not missing, "Paketlar yetishmaydi: " + ", ".join(missing))
    check_mac(DIST, adhoc=args.adhoc_mac)
    if args.verify:
        data = json.loads(manifest.read_text(encoding="utf-8"))
        require(data["version"] == VERSION and set(data["platforms"]) == set(FILES),
                "Manifest versiyasi yoki platformalar mos kelmadi")
    else:
        data = dict(version=VERSION, notes=args.prepare, platforms={},
                    pub_date=datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"))

    signed = {}
    for platform, name in FILES.items():
        if name not in signed:
            path = DIST / name
            sig = data["platforms"][platform]["signature"] if args.verify else sign(path)
            require(sig.isascii() and not any(c.isspace() for c in sig), "Imzo formati noto‘g‘ri")
            signed[name] = dict(url=BASE + name, size=path.stat().st_size, sha256=sha256(path), signature=sig)
        if args.verify:
            require(data["platforms"][platform] == signed[name], f"{platform} manifestga mos kelmadi")
        else:
            data["platforms"][platform] = signed[name]

    payload = "".join(name + "\t" + entry["signature"] + "\n" for name, entry in signed.items())
    subprocess.run(["cargo", "run", "--quiet", "--locked", "--release", "--manifest-path",
                    "release-verify/Cargo.toml", "--", CONFIG["plugins"]["updater"]["pubkey"], VERSION],
                   cwd=APP, input=payload.encode("ascii"), check=True)
    if not args.verify:
        temp = manifest.with_suffix(".json.tmp")
        temp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        temp.replace(manifest)
    print(f"OK {VERSION} {manifest}")


if __name__ == "__main__":
    main()
