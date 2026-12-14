# BlankClean website

GitHub Pages serves English at the project root and Russian at `/ru/`. The source uses `[[English|Русский]]` for translations. The [website workflow](../../.github/workflows/pages.yml) publishes from main on website changes, on manual dispatch and on a three-hour schedule. Scheduled builds include new stable releases. The Pages environment only permits deployment from main.

## Preview

Use Python 3.10+ and an authenticated GitHub CLI from the repository root.

```sh
python3 docs/site/snapshot.py build/web-data
python3 docs/site/build.py build/web-data/release.json build/site
python3 -m http.server 8276 --bind 127.0.0.1 --directory build/site
```

Open [the English preview](http://127.0.0.1:8276/) or [the Russian preview](http://127.0.0.1:8276/ru/). The local preview expects the desktop UI to match the public version. To preview while developing a newer desktop version, set `BC_STABLE` to a separate copy of the stable release source. CI reads `ui`, `licenses`, `src` and `bridge` from the exact published tag.

## What gets published

- `snapshot.py` reads GitHub on the build host. Downloads count installer and update packages from stable releases, including repeat downloads. Checksums, signatures and manifests are excluded. The contributor count uses GitHub contributors of type User. Testers are credited separately.
- The model search runs in the browser. Capabilities come from the release profile data. Keep the checks in `build.py` aligned with `src/xiaomi.rs` and `ui/fleet.js`. Account-only integrations require device discovery after sign-in.
- The demo loads the tagged desktop interface on demand inside a sandboxed iframe. The build combines desktop CSS and scripts in document order. The frame has ephemeral preferences, no native bridge and a policy blocking connections and form submissions. Retest the demo if the desktop entry point or pairing UI changes.
- Release dates, links, download totals and titles update from GitHub. Add localized highlights and an illustrative screenshot to `milestones` in `explore.js` for new versions. The gallery illustrates features using the current UI. Sign-in screenshots in `guides` use empty forms.
- The output is static. Do not copy tokens or raw API responses into the site directory.

## Browser verification

With Playwright and Chromium installed, run `node docs/site/test.cjs` while the preview is running. Set `CHROME_BIN` for an external Chromium executable or `SITEURL` for another deployment URL ending in a slash. Tests cover both languages, mobile and desktop widths, release links, model capabilities, all connection guides and isolated demo controls.

Inter comes with the [SIL Open Font License](fonts/OFL.txt). Icons come from [Lucide](lucide-license.txt) and [Simple Icons](simple-icons-license.txt). The demo includes [Three.js](../../licenses/three.txt). Brand names belong to their respective owners.
