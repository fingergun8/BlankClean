"""Build the two GitHub Pages editions from a public GitHub release JSON document."""
import html
import json
import re
import shutil
import sys
from pathlib import Path

here = Path(__file__).resolve().parent
repo = here.parents[1]
output = Path(sys.argv[2])
release = json.loads(Path(sys.argv[1]).read_text())
tag = release["tag_name"]
base = "https://github.com/tbhworld/BlankClean"
if not re.fullmatch(r"v\d+\.\d+\.\d+", tag) or release["draft"] or release["prerelease"]:
    raise ValueError("Expected a published stable version")
extensions = {"mac": ".zip", "win": "-setup.exe", "linux": ".AppImage",
              "msi": ".msi", "deb": ".deb", "rpm": ".rpm", "sums": "SHA256SUMS"}
links = {}
for key, ending in extensions.items():
    matches = [a for a in release["assets"] if a["name"].endswith(ending)
               and a["state"] == "uploaded" and a["size"] > 0]
    if len(matches) != 1:
        raise ValueError(f"Expected one {ending} asset")
    name = matches[0]["name"]
    if not re.fullmatch(r"[a-zA-Z0-9._+-]+", name):
        raise ValueError("Invalid asset name")
    links[key] = f"{base}/releases/download/{tag}/{name}"
    if matches[0]["browser_download_url"] != links[key]:
        raise ValueError("Unexpected download location")

output.mkdir(parents=True, exist_ok=True)
(output / "ru").mkdir(exist_ok=True)
for path in ["style.css", "site.js", "icons.svg", "lucide-license.txt", "simple-icons-license.txt",
             "fonts", "blueprint.svg"]:
    src = here / path
    if src.is_dir():
        shutil.copytree(src, output / path, dirs_exist_ok=True)
    else:
        shutil.copy(src, output / path)
for path in ["ui/vacuum.svg", "ui/mark.png", "icons/icon.png", "docs/art/hero-dark-en.png",
             "docs/art/hero-dark-ru.png", "LICENSE"]:
    shutil.copy(repo / path, output / Path(path).name)
models = []
for provider, source in [("local", "src/models.json"), ("dreame", "bridge/dreame_models.json"),
                         ("mova", "bridge/mova_models.json"), ("trouver", "bridge/trouver_models.json")]:
    for model, info in json.loads((repo / source).read_text()).items():
        # Mirror the profile check in src/xiaomi.rs. The account and device ID
        # are checked separately by the desktop app after QR sign-in.
        xiaomi = (provider == "local" and info.get("kind") == "miot"
                  and info.get("layout", "standard") == "standard"
                  and {"status", "battery"}.issubset(info.get("read", {})))
        models.append([info["name"], model, provider, info.get("layout") == "basic", xiaomi])
models.sort(key=lambda entry: (entry[0].lower(), entry[1]))
for lang in ["en", "ru"]:
    ru = lang == "ru"
    prefix = "../" if ru else "./"
    suffix = "-ru" if ru else ""
    for view in ["overview", "map", "activity", "health"]:
        shutil.copy(repo / "docs" / (view + suffix + ".png"), output)
    page = (here / "index.html").read_text()
    page = re.sub(r"\[\[([^|\]]+)\|([^\]]+)\]\]", lambda m: m.group(2 if ru else 1), page)
    page = re.sub(r"@icon:([\w-]+)@", lambda m:
                  '<svg class="icon" aria-hidden="true"><use href="@root@icons.svg#'
                  + m[1] + '"></use></svg>', page)
    for k, v in {**links, "tag": tag, "repo": base, "release": f"{base}/releases/tag/{tag}",
                 "version": tag.removesuffix(".0"), "lang": lang, "root": prefix, "suffix": suffix,
                 "guide": "#русский" if ru else "", "route": "ru/" if ru else ""}.items():
        page = page.replace("@"+k+"@", html.escape(v, quote=True))
    page = page.replace("@models@", json.dumps(models, ensure_ascii=False).replace("<", r"\u003c"))
    if re.search(r"@[a-z]+@|\[\[[^\]]+\|", page):
        raise ValueError("Unresolved field")
    (output / ("ru" if ru else "") / "index.html").write_text(page)
print(f"Built {tag} in English and Russian, {len(models)} profiles, {len(links)} download links")
