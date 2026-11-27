# tesseract_wasm

**[Live demo](https://johnwason.github.io/tesseract_wasm/)**: motion planning with Tesseract running entirely in your browser.

[![The demo page after planning an OMPL trajectory for an ABB IRB 2400](docs/demo.png)](https://johnwason.github.io/tesseract_wasm/)

[Tesseract](https://github.com/tesseract-robotics/tesseract) and [tesseract_planning](https://github.com/tesseract-robotics/tesseract_planning), task_composer included, compiled to WebAssembly with Emscripten. They run under node and in the browser.

The demo page runs the whole stack in a browser tab:
- It loads a robot from URDF/SRDF.
- It plans with the task_composer pipelines (TrajOpt, TrajOpt-ifopt, OMPL, Freespace and others) on WebAssembly threads.
- It shows the result in the [tesseract_visualization_threejs](https://github.com/johnwason/tesseract_visualization_threejs) client.

There is no server-side code. The GitHub Pages workflow builds and publishes it.

This repository has no copy of Tesseract. It holds patches, build scripts, bindings and the web page. The scripts fetch every upstream project at a pinned commit and apply the patches in [`patches/`](patches).

## Requirements

- Podman. Every build and test step runs in a container.
- Internet access for two steps only: building the images and fetching sources and vcpkg packages. Builds and tests run with `--network=none`.
- Disk space: the container images take about 5 GB (2.7 GB without the browser image). A build without tests adds 2 GB, and one with tests about 4.5 GB.

## Building

```bash
podman build -t localhost/tesseract-wasm-build:latest -f Containerfile .
podman build -t localhost/tesseract-wasm-browser:latest -f Containerfile.browser .   # browser tests only

./podman.sh --net wasm/scripts/fetch_sources.sh                  # vcpkg + pinned sources + patches
./podman.sh --net wasm/scripts/vcpkg_install.sh tesseract planning
./podman.sh wasm/scripts/build_all.sh                            # WASM_TESTS=OFF to skip tests and examples
```

`podman.sh` mounts this repository at `/work/wasm` in the build image. That's why script paths start with `wasm/`.

The scripts find the repository from their own location, so they also run outside the container with the same toolchain on `PATH` (Emscripten 6.0.13, CMake 3.31, Ninja). The GitHub Pages workflow does this. It installs the vcpkg dependencies with [johnwason/vcpkg-action](https://github.com/johnwason/vcpkg-action) and sets `VCPKG_INSTALLED_DIR` to that action's install root.

`build_all.sh` builds and installs the following into `prefix/`, in this order:
1. ros_industrial_cmake_boilerplate, boost_plugin_loader and opw_kinematics
2. tesseract
3. trajopt
4. descartes_light and tesseract_planning
5. the three.js viewer core
6. the JavaScript bindings

It then assembles the site in `build/web/`.

## Testing

```bash
./podman.sh wasm/scripts/test.sh tesseract --timeout 1200           # gtest suites under node, via ctest
./podman.sh wasm/scripts/test.sh tesseract_planning -j2 --timeout 1200
./podman.sh node wasm/web/test/node_smoke.mjs                       # JavaScript API under node
TESSERACT_WASM_IMAGE=localhost/tesseract-wasm-browser:latest ./podman.sh wasm/scripts/test_browser.sh
```

The browser test runs the demo in headless Chromium twice:
- once served with the cross-origin isolation headers,
- once without them, as on GitHub Pages, where the service worker supplies them.

Screenshots are saved to `build/web-test/`.

Some tesseract tests are expected to fail in wasm:
- 3 tests that load plugins as shared libraries,
- 6 multi-threaded collision tests (OpenMP is stubbed out, so they run serially),
- 1 test that needs PCL.

The puzzle-piece examples in tesseract_planning need close to 4 GB each, so run them with low parallelism.

## Running the demo locally

```bash
python3 web/serve.py build/web 8000      # http://127.0.0.1:8000
```

## JavaScript API

The module is `tesseract_wasm.mjs`, an ES module whose factory is `createTesseract()`. Run it in a Web Worker in the browser. See [`web/src/worker.mjs`](web/src/worker.mjs) for an example.

```js
const M = await createTesseract();
const planner = new M.Planner('package://tesseract_planning/task_composer/config/task_composer_plugins.yaml');
planner.loadEnvironment(urdfText, srdfText);          // meshes resolve through package:// in the preloaded data
planner.startPlanJoint('TrajOptPipeline', 'manipulator', 'tool0', start, goal);
while (!planner.jobDone()) await new Promise((r) => setTimeout(r, 5));
const result = JSON.parse(planner.takeJobResult());  // success, per-task status, timings
const trajectory = planner.trajectoryJson();         // three.js viewer format
```

In the browser, use the `start…`/`jobDone`/`takeJobResult` calls. They plan on a separate thread while the worker keeps processing events. That lets helper threads (such as OMPL's) return to Emscripten's thread pool. Under node, the blocking `planJoint`/`planCartesian` calls are fine.

## Layout

| Path | Contents |
|---|---|
| `patches/` | Patches to tesseract, tesseract_planning, trajopt, boost_plugin_loader (static plugin registry) and the three.js viewer |
| `scripts/` | Fetch, vcpkg install, build and test scripts |
| `cmake/` | Shared Emscripten settings, the static plugin link hook, and small stand-in CMake modules (OpenMP, LAPACK, osqp, jsoncpp) |
| `vcpkg*`, `vcpkg_overlays/`, `vcpkg_triplets/` | Dependency manifest, port fixes and the `wasm32-emscripten-pthreads` triplet |
| `bindings/` | Embind API and its CMake project |
| `web/` | Demo page, worker, service worker, local server and Playwright test |
| `docs/REPORT.md` | What had to change and why, and how the three.js viewer is integrated |
| `spike/` | The initial toolchain checks |

## How it works

[docs/REPORT.md](docs/REPORT.md) has the details. In short:

- **Static plugin registry.** boost_plugin_loader is patched so that plugins register themselves at startup instead of being loaded with `dlopen`. A CMake hook force-links every factory library, and the libraries each executable already depends on, so those startup registrations survive static linking.
- **Toolchain.** Everything is built with native wasm exceptions and pthreads.
  - In the browser, the module runs in a Web Worker.
  - The service worker adds the COOP/COEP headers on hosts that can't set them.
- **Viewer.** The three.js viewer's core library is compiled into the module. Its unmodified browser client runs in an iframe:
  - the scene and trajectory documents come from the service worker's cache instead of the viewer's server,
  - updates arrive through `postMessage`.

## Pinned versions

| Component | Version |
|---|---|
| Emscripten | 6.0.13 (`docker.io/emscripten/emsdk`) |
| vcpkg | `ab382686cf` |
| tesseract | `b96e9c94dc` |
| tesseract_planning | `6a64a76d77` |
| trajopt | `4664f89f31` |
| descartes_light | `21e620008b` |
| tesseract_visualization_threejs | `bd63777250` |

[`scripts/fetch_sources.sh`](scripts/fetch_sources.sh) has the full commit hashes.

## License

This repository is licensed under the [Apache License 2.0](LICENSE). The upstream projects it fetches and patches keep their own licenses: tesseract and tesseract_planning are Apache-2.0, BSD-2-Clause and BSD-3-Clause, and each dependency keeps its own license.
