# Building BlankClean

Use a native host for each target. The [desktop workflow](../.github/workflows/desktop.yml) records the package list and commands used on macOS, Windows and Ubuntu. Install the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/), stable Rust, Python 3.14 and Node.js 22. The Mac build targets Apple silicon on macOS 14 or newer and uses Xcode Command Line Tools.

From the repository root in Bash or Git Bash, create a Python virtual environment with Python 3.14 and activate it.

```sh
python -m venv .venv
# macOS and Linux
source .venv/bin/activate
# In Git Bash on Windows, use source .venv/Scripts/activate instead
python -m pip install -r bridge/requirements.txt
PYTHONPATH=bridge python tests/test_cloud.py
PYTHONPATH=bridge python -m unittest discover -s tests -p test_xiaomi_control.py
PYTHONPATH=bridge python tests/test_dreame.py
PYTHONPATH=bridge python tests/test_mova.py
PYTHONPATH=bridge python tests/test_trouver.py
PYTHONPATH=bridge python -m unittest discover -s tests -p test_partners.py
PYTHONPATH=bridge python tests/test_roborock.py
bash bridge/build.sh
cargo test --release --locked
```

The simulator binds to UDP 54321 on loopback. Keep that port free during tests. The packaged adapter exchanges JSON over private pipes. No robot credentials are needed to build or test.

## macOS

```sh
bash package.sh
python tests/check_package.py build/BlankClean.app/Contents/Resources
```

The script creates an ad hoc signed app in build. Rebuild the Python adapter when its source or dependencies change.

## Windows and Linux

```sh
npm install --no-save --no-package-lock @tauri-apps/cli@2.13.0
./node_modules/.bin/tauri build --ci -- --locked
```

Installers appear under target/release/bundle. Each platform config includes the CloudBridge directory. If you extract an installer, run `python tests/check_package.py <resources-directory>` to check the helper without network access.

## Interface checks

```sh
npm install --no-save --no-package-lock playwright@1.62.1
npx playwright install chromium
for name in interface diagnostics restart pro fleet network offline languages local11 activity dreame deerma roborock accounts service xiaomi plan-editor smart updates
do
  node "tests/$name.cjs" || exit 1
done
```

Set CHROME_BIN if using an existing Chromium executable. Tests inject in-memory devices and example maps. The language tests also use simulated platform user agents. They do not exercise native credential managers.

## Project structure

- Rust entry point, device and discovery logic in src. The Apple desktop integration is in Swift.
- The local UI and English translations live in ui. The build script regenerates catalog.js and models.js from the JSON profiles in src.
- The optional Xiaomi Home, Dreamehome, MOVAhome and Roborock adapters live in bridge. The build also generates dreame-models.js from bridge/dreame_models.json and bridge/mova_models.json. The app does not expose a local HTTP server.
- Third-party notices are in licenses. Use the existing registry snapshot for ordinary builds. To refresh it deliberately, run `python registry/sync.py build/specs` and `python registry/compile.py build/specs`, review the diff, then rebuild and retest.
