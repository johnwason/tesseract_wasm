# Tesseract on WebAssembly: changes and three.js integration

tesseract, trajopt, tesseract_planning (motion planners, time parameterization, task_composer) and the three.js viewer all build with Emscripten. They run under node and in the browser.

- **Tests:** the existing test suites pass under node. The browser demo plans with TrajOpt, TrajOpt-ifopt and OMPL in Chromium, and the unmodified three.js viewer client shows the result.
- **Toolchain:** Emscripten 6.0.13, with native wasm exceptions and pthreads. Dependencies come from vcpkg.
- **Patches:** all source patches are in `patches/`. `scripts/fetch_sources.sh` fetches each dependency at a pinned commit and applies them.

## Results

| Suite | Result |
|---|---|
| tesseract | 1041/1053 (10 expected wasm failures, 2 not yet investigated) |
| trajopt (5 packages) | 100% |
| tesseract_planning | 338/338 (heavy examples run serially) |
| task_composer examples | 3/3 |
| node embind smoke test | 5/5 pipelines |
| Playwright browser test (Chromium, `--network=none`) | pass |

The 12 tesseract failures:

| Tests | Reason |
|---|---|
| 3 plugin and class loader tests | They test loading plugins as shared libraries, which wasm builds don't use (plugins are built in) |
| 6 `TesseractCollisionMultiThreadedUnit` tests | OpenMP is stubbed out, so their parallel loops run serially |
| `parse_octree` | Needs PCL, which is disabled |
| 2 `ResourceLocatorUnit` tests | Not yet investigated |

Browser timings, release build:

| Step | Time |
|---|---|
| Page ready (module and first robot loaded) | 2.2 s |
| TrajOpt / TrajOpt-ifopt / OMPL on the iiwa | 142 / 41 / 153 ms |
| TrajOpt on the ABB IRB 2400 | 84 ms |

Download size: 20.5 MB wasm, 10 MB data (meshes and config), 0.3 MB JS.

## 1. Changes to tesseract and tesseract_planning

### tesseract (8 files, +62/−16)

| Change | Why | Wasm-only? |
|---|---|---|
| New `TESSERACT_URDF_ENABLE_PCL` option (default ON). With it off, a URDF `<point_cloud>` throws | PCL isn't practical in wasm | Option |
| In static builds, tinyvdb is compiled into `geometry`, and the `tinyvdb` target only provides headers | The CMake hook (section 3) force-links whole libraries, which produced duplicate `tvdb_*` symbols | Static builds |
| The `ENABLE_VHACD_IMPLEMENTATION` define moves from the header into the `.cpp` | Defining it in the header duplicates VHACD's code in every file that includes it | No: a latent bug |
| Stack traces use the no-op backend on Emscripten | `_Unwind_Backtrace` isn't available | Yes |
| The visualization test plugin is built static when `BUILD_SHARED_LIBS=OFF` | It hard-coded SHARED | Static builds |

### tesseract_planning (6 files, +30/−14)

| Change | Why | Wasm-only? |
|---|---|---|
| OMPL `utils.cpp`: cast to `Eigen::Index` | OMPL 2.0 fails to compile without it (narrowing conversion) | No |
| `task_composer_trajopt_example`: input port `program` → `planning_input` | The example went stale after PR #760 | **No: broken natively** |
| `task_composer_example`: declare which data goes into and out of the graph | The executor now gives each graph its own data storage, so the tasks never saw their inputs | **No: broken natively** |
| `basic_cartesian_example`: PCL point cloud replaced with a small struct | Removes the PCL dependency | No |
| tcmalloc skipped in tests on Emscripten | Not available | Yes |

### Third-party

**boost_plugin_loader** (+191 lines, opt-in through `BOOST_PLUGIN_LOADER_STATIC`). This is the core design change.
- `EXPORT_CLASS_SECTIONED` registers each plugin in a global registry when the program starts, instead of exporting a symbol for `dlopen` to find.
- `createInstance`, `isPluginAvailable`, `getAvailablePlugins` and `getAvailableSections` look in that registry first.
- Library names in YAML configs are ignored.
- Tesseract's own factory code didn't need any changes.

**trajopt** (one line): skips BPMPD, which is a prebuilt x86 Linux binary.

**vcpkg port fixes:**

| Port | Problem |
|---|---|
| yaml-cpp | A real bug, worth reporting upstream. On 32-bit targets, doubles were truncated through `size_t` when written, so `0.7071` came out as `1.159e-07` |
| osqp-eigen | Its compile check ran with `-std=c++98` |
| orocos-kdl | It ignored the static setting and built a shared library |
| octomap | A tools-copy step fails on Emscripten |
| kubazip | An upstream tarball checksum changed |
| ruckig | Pinned to a forked version so the tests' API matches |
| taskflow | Reused the existing tesseract_planning overlay port |

## 2. Platform issues that needed fixes or settings

**Static linking drops self-registration.**
- Plugins, schema registrations (`TESSERACT_SCHEMA_REGISTER`) and cereal types all register themselves from code that runs at startup. A static link drops those files because nothing references them.
- Symptom: TrajOpt failed config validation with "no schema registry entry".
- Fix: the CMake hook in section 3.

**Thread pool exhaustion in the browser.**
- OMPL's `ParallelPlan` starts two new threads on every planning attempt.
- A finished thread only goes back to Emscripten's pool when the module's main thread returns to its event loop.
- A plan that blocks the whole time eventually crashes ("null function or function signature mismatch") or deadlocks.
- Fix: plans run on a C++ thread, and JavaScript polls for the result. The JS API is `startPlanJoint` → `jobDone` → `takeJobResult`.
- Anyone building a wasm app on task_composer will hit this.

**Memory.**
- The puzzle-piece examples need more than 2 GB of heap, so the limit is `MAXIMUM_MEMORY=4GB`.
- Emscripten's default thread stack is 64 KB, so `DEFAULT_PTHREAD_STACK_SIZE=2MB` is set.

**Exceptions and debugging.**
- Everything is built with native wasm exceptions (`-fwasm-exceptions`).
- An exception thrown on a thread only shows up as "DataCloneError". Relinking with `--profiling-funcs -sASSERTIONS=1` shows the real error; the bindings have a `TESSERACT_WASM_DEBUG` option for that.

**OpenMP** is stubbed out, so loops marked parallel run serially.

**Upstream config inconsistency.** The OMPL and Descartes pipelines in `task_composer_plugins.yaml` still name their input port `program`, while every other pipeline uses `planning_input`. The bindings accept either name.

## 3. Build infrastructure (``, about 1,100 lines)

**Containers.**
- The build image is `emsdk:6.0.13` plus build tools. A browser image adds Playwright 1.49.1 and Chromium.
- Only the vcpkg fetch and image builds use the network. Every build and test runs with `--network=none`.

**vcpkg.**
- Custom triplet `wasm32-emscripten-pthreads`: static, release-only, `-pthread -fwasm-exceptions`.
- The manifest has features `tesseract` and `planning`, mirroring the Windows CI package list without pcl, lapack and urdfdom.

**`cmake/wasm-common.cmake`:** shared compiler and linker flags for every package. Tests run under node through CMake's emulator setting (`CMAKE_CROSSCOMPILING_EMULATOR`), so the existing gtest suites run unchanged under `ctest`.

**`cmake/static_plugins.cmake`:** injected with `CMAKE_PROJECT_INCLUDE`, so no project CMake file needed editing.
- At the end of each configure, it links every executable against all `*_factory`/`*_factories` libraries.
- It also force-links the tesseract, trajopt and descartes libraries each executable already depends on, in full, so the startup registrations survive.

**Small CMake modules:** stand-ins for OpenMP (a serial `omp.h`), LAPACK, osqp and jsoncpp.

## 4. Three.js integration

This uses the `tesseract_visualization_threejs` repo. **Its browser client runs completely unmodified.** It's built without its server, and the only patch makes OpenSSL optional.

```
┌ Page (main.mjs) ───────────┐  postMessage   ┌ Web Worker (worker.mjs) ────────────┐
│ controls, status           │ ◄────────────► │ tesseract_wasm.wasm (embind)        │
│                            │                │  Planner: Environment, task_composer│
│  writes the scene and      │                │  ViewerState (viewer core library)  │
│  trajectory into Cache API │                │  Taskflow / OMPL threads (pthreads) │
└──────┬─────────────────────┘                └─────────────────────────────────────┘
       │ postMessage(viewer messages)
┌ iframe: viewer/index.html + app.js (unmodified) ┐
│ fetch("tesseract_scene.gltf") ──► Service Worker │──► Cache API (no server)
└──────────────────────────────────────────────────┘
```

1. **Viewer core compiled into the module.** `ViewerState` does the conversions:
   - `setEnvironment` produces the glTF scene.
   - `setTrajectory` produces `tesseract_trajectory.json`.
   - Its message callback emits the same `{"command": …}` messages the C++ server sends over its websocket, such as `refresh_scene`, `joint_trajectory` and `joint_positions`.
2. **Patch to the viewer repo** (+134/−6):
   - A `TESSERACT_VISUALIZATION_THREEJS_USE_OPENSSL` option, default ON.
   - With it OFF, built-in SHA-256 (used for ETags) and base64 (used for glTF buffers) replace OpenSSL.
   - The server and plugin aren't built (`BUILD_SERVER=OFF`).
3. **Files without a server.** `app.js` fetches `tesseract_scene.gltf`, `tesseract_trajectory.json` and `tesseract_markers.json` (HEAD requests for ETags, then GET).
   - The page writes the module's output into the browser's Cache API, with a new ETag each time.
   - A 21-line service worker (`sw.js`) answers those three URLs from the cache, including the HEAD requests.
4. **Live updates.** `app.js` already listens for `window.message` events, which the viewer's iframe examples use.
   - The worker collects `ViewerState`'s messages after each call, and the page posts them into the iframe.
   - The iframe loads with `?noupdate=true`, so it doesn't poll for the trajectory and markers.
5. **Ordering.**
   - The iframe only loads once the first scene is in the cache, which avoids the startup 404s.
   - After a `refresh_scene`, the page waits until the viewer's `_scene_etag` matches the new scene before sending joint updates. Otherwise the new robot's joint names were applied to the old robot.
6. **Test hook.** The Playwright test reaches the viewer through the iframe's `window.tesseract_viewer`. It checks that meshes were built, which links exist, and that each trajectory produced an animation.

**Known leftover:** the client keeps retrying its WebSocket connection, which only adds console noise. A small upstream option, for example `?nowebsocket=true`, would silence it and make embedding without a server officially supported.

## JavaScript API (`bindings/tesseract_wasm.cpp`)

| Method | Purpose |
|---|---|
| `new Planner(configUrl)` | Load a task_composer plugin config, for example `package://tesseract_planning/task_composer/config/task_composer_plugins.yaml` |
| `loadEnvironment(urdf, srdf)` | Create the environment from text. Meshes are resolved through `package://` URLs from the preloaded data |
| `groupInfo(group)` | Joint names, limits, current positions and base link |
| `planJoint(...)` / `planCartesian(...)` | Plan synchronously (node). Returns JSON: success, per-task status, planning time, number of states, duration |
| `startPlanJoint(...)` / `startPlanCartesian(...)`, then `jobDone()` and `takeJobResult()` | Plan asynchronously (browser) |
| `setJointPositions(names, values)` | Set the state and update the viewer |
| `sceneGltf()`, `trajectoryJson()`, `takeViewerMessages()` | Viewer documents and messages |
| `pipelines()` | Configured task names |

## Running it

See the [README](../README.md).

## Suggested upstream follow-ups

- **yaml-cpp:** the 32-bit `size_t` truncation when writing doubles.
- **tesseract_planning:**
  - Fix the stale task_composer examples.
  - Migrate the OMPL and Descartes pipelines to `planning_input`.
  - The OMPL 2.0 cast.
- **tesseract:** the VHACD define placement, plus the static-build fixes (tinyvdb, visualization test plugin) and the PCL option.
- **boost_plugin_loader:** the static registry mode, as a feature PR.
- **tesseract_visualization_threejs:** the optional OpenSSL build, and an option to disable the WebSocket.
