"""Public release and repository data for the static site. Runs only at build time."""
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import subprocess
import sys

REPO = "tbhworld/BlankClean"
TAG = re.compile(r"v\d+\.\d+\.\d+")
PACKAGES = (".appimage", ".deb", ".rpm", ".exe", ".msi", ".zip", ".app.tar.gz")


def api(endpoint, pages=False):
    flags = ["--paginate", "--slurp"] if pages else []
    response = subprocess.check_output(["gh", "api", f"repos/{REPO}{endpoint}", *flags])
    data = json.loads(response)
    return [row for page in data for row in page] if pages else data


def package_count(release):
    # Count delivered application packages, including the macOS update archive.
    return sum(a["download_count"] for a in release["assets"]
               if a["state"] == "uploaded" and a["name"].lower().endswith(PACKAGES))


def collect():
    latest = api("/releases/latest")
    if not TAG.fullmatch(latest["tag_name"]) or latest["draft"] or latest["prerelease"]:
        raise ValueError("Invalid stable version")
    releases = [r for r in api("/releases?per_page=100", True)
                if TAG.fullmatch(r["tag_name"]) and not r["draft"] and not r["prerelease"]]
    releases.sort(key=lambda r: r["published_at"], reverse=True)
    if not any(r["tag_name"] == latest["tag_name"] for r in releases):
        raise ValueError("Missing current release")
    history = [{"tag": r["tag_name"], "date": r["published_at"], "name": r["name"] or r["tag_name"],
                "downloads": package_count(r)} for r in releases]
    contributors = api("/contributors?per_page=100", True)
    project = {
        "updated": datetime.now(timezone.utc).isoformat(timespec="minutes"),
        "stars": api("")["stargazers_count"],
        "contributors": sum(c["type"] == "User" for c in contributors),
        "downloads": sum(item["downloads"] for item in history),
        "releases": history,
    }
    return latest, project


if __name__ == "__main__":
    dst = Path(sys.argv[1])
    dst.mkdir(parents=True, exist_ok=True)
    for name, obj in zip(("release", "project"), collect()):
        (dst / f"{name}.json").write_text(json.dumps(obj, ensure_ascii=False))
