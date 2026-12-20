# pathfinding playground plan

an interactive laboratory for graph search. users create maps, select a solver, observe its decisions, and compare how quickly and efficiently algorithms find a route. the search runs in C++20, compiled to WebAssembly for the browser and natively for tests and benchmarks, with no server. it deploys to `paths.eigenomar.com`.

the bootstrap, B1, is done: the builds, checks and deploy are in place. M7, M8, M9 and M10 are done too: the engine has its grid, its map text and its seeded maps, with the canonical test maps, BFS, Dijkstra and A* with their metrics, and each run's trace, with the interface that hands the app a grid, a run and its trace, and the app has its grid editor, its replay, its preset maps and its metrics side by side. M11 releases it. this plan holds the bootstrap (B1), the MVP (M7–M11) phase 2 (L15–L19, L6 and L31), the adoption of the ecosystem's standards (DOC8, SCM8, MIG8), and the shared decisions they rely on. the playground is the first of three C++ labs, with `signal_lab` and `gravity_engine`, each in its own repository: they reuse its bootstrap approach, not its code. work across the three, such as their release order or a library they might later share, is coordinated in the ecosystem, not planned here.

## how this plan works

- **tickets.** every ticket has an id, a lane prefix and a number, never reused or renumbered. a split ticket keeps its number and adds a letter (M2a, M2b). each ticket has a stable anchor, its id in lowercase (`#m1`), above its heading, which doesn't change when the heading does.
- **lanes.**

  | prefix | lane |
  | --- | --- |
  | B | the bootstrap: native, WebAssembly and web builds, CI and the deploy |
  | M | the MVP, released at `paths.eigenomar.com` |
  | L | phase 2: later work, after the MVP's release |
  | DOC | the lab's documents: vision, architecture, design, testing strategy, and verification and validation |
  | SCM | source control and delivery: CI, branching, protection, releases and versioning |
  | MIG | the backlog moves into GitHub issues: the cutover to GitHub as its home |

- **each ticket** says what to do, what it needs, and when it is done. its "done when" is its acceptance criteria. a need is a hard need: the ticket starts once it is done.
- **size** is the index's column, on the ecosystem's scale, the same value as the ticket's issue's `Size` in the ecosystem's GitHub Project: xxs takes minutes, xs under an hour, s an hour or two, m about a session, l two or three, xl four to six and xxl more. tbd means an open decision or work not yet planned decides it. a change to one is made to the other in the same session.
- **issues.** every open ticket gets one GitHub issue in this repository. the issue's title starts with the ticket's id, and its body links the ticket's anchor here without copying it. the ticket holds the scope and history, and the issue holds status, priority and blockers.
- **shared decisions** bind this lab and other repositories. this plan states each outcome it relies on in one line and cites the decision by its id. a change to one is made in the decision first.
- **adding work.** new work goes here as a ticket in a lane. this repository is public, so confidential work never goes in this file. the ecosystem's shared rules, which `CLAUDE.md` imports, say where it goes.
- **when work ships,** update the ticket's status in the index, add a result with the commit to the ticket, and add a line to the [log](#log).

## shared decisions

the three C++ labs share their constraints, stack, architecture and definition of done as shared decision SD3, which makes no shared package mandatory. the outcomes this lab relies on:

- **its own app:** it works on its own at its own URL, with no account, login, payment or database, and needs no backend, external API, uploaded data or real-time third-party service.
- **usable at once:** the default experience starts with sample maps and sensible parameters.
- **controls:** play, pause, reset, and step wherever stepping is meaningful.
- **seeds:** anything random takes a reproducible seed, and a preset gives the same outcome for the same configuration.
- **honest models:** educational approximations are clearly told apart from validated models.
- **access:** controls work by keyboard and the layout is responsive; the visualization may favor desktop, with a working mobile fallback.
- **motion:** reduced-motion preferences are honored for nonessential animation, and nothing flashes excessively or animates without a way to pause it.
- **privacy:** no analytics or tracking by default; only optional preferences are kept, locally.
- **identity:** the three labs look consistent, without a shared frontend package before one is needed.
- **footer:** the ecosystem's button to `https://eigenomar.com`, labelled `eigenomar.com`, a plain link in the app's own button style, opening in a new tab here, since leaving would lose an edited map.
- **C++20:** the engine is C++20; C++23 features wait until the pinned compiler and Emscripten are shown to support them.
- **separation:** the engine is separate from rendering, browser events and framework code; algorithm state stays in C++, and TypeScript does the controls, state coordination and drawing.
- **the boundary:** a small, documented interface to JavaScript, through Embind at first, transferring batched state rather than one call per explored node.
- **two builds:** one engine source compiles to a native build and a WebAssembly build.
- **C++ habits:** RAII, clear ownership, `const` correctness, explicit types, `std::span` and standard containers, without premature templates or allocations in frame-critical paths.
- **steps:** simulation steps are decoupled from the visual frame rate, fixed-step where that applies.
- **limits:** inputs are bounded and invalid parameters handled, so no scenario can freeze the tab.
- **threads:** single-threaded at first, with a standard Web Worker for long computation if needed; C++ pthreads aren't a baseline.
- **metrics:** performance is measurable, here as execution time and explored nodes.
- **portability:** it builds, runs and tests on Windows and Linux.
- **the stack:** CMake, Emscripten and GoogleTest with CTest for the engine; React, TypeScript and Vite with Canvas 2D for the app, WebGL2 only if profiling justifies it, tested with Vitest and Playwright; clang-format, clang-tidy, compiler warnings and sanitizers in native CI; GitHub Actions for CI and deploys; Cloudflare Workers static assets on its own subdomain for hosting.
- **dependencies:** few and pinned, through one dependency-management method chosen when implementation starts, such as CMake's `FetchContent` at pinned revisions.
- **the architecture:** a React and TypeScript UI, over a typed Wasm adapter (input validation and conversion, batched snapshots or events, the module's lifecycle and errors), over a WebAssembly module of the C++20 engine, which a native test and benchmark executable also builds.
- **the layout:** the suggested one, with `cpp/` (include, src, bindings, tests), `web/`, `benchmarks/`, `docs/`, `CMakeLists.txt`, `CMakePresets.json`, `wrangler.jsonc` and `.github/workflows/` beside `CLAUDE.md`, `project.yaml`, `README.md`, `LICENSE` and `.gitattributes`.
- **no shared library yet:** common code is extracted only once at least two labs need it.
- **done:** each public release meets SD3's definition of done, which [M11](#m11)'s done-when cites.

every app under eigenomar.com shows the same tab icon, eigenomar.com's lambda with its two colors swapped, a light-blue tile and a near-black lambda: shared decision SD5. [B1](#b1)'s shell takes it, so the lab is never deployed without it.

## index

| ticket | title | size | needs | status |
| --- | --- | --- | --- | --- |
| [B1](#b1) | bootstrap: native, WebAssembly and web, built and deployed from GitHub Actions | xl | none | done |
| [M7](#m7) | core grid and test fixtures | m | B1 | done |
| [M8](#m8) | BFS, Dijkstra and A*, with heuristics and metrics | m | M7 | done |
| [M9](#m9) | compact event trace and Wasm interface | m | M8 | done |
| [M10](#m10) | grid editor, animation, controls and example maps | l | M9 | done |
| [M11](#m11) | release: accessibility, tests, deployment and README | m | M10 | todo |
| [L15](#l15) | bidirectional search and weighted A* | m | M11 | todo |
| [L16](#l16) | ant colony optimization and genetic algorithms | l | M11 | todo |
| [L17](#l17) | maze generation, and map import and export | m | M11 | todo |
| [L18](#l18) | comparison mode | m | M11 | todo |
| [L19](#l19) | continuous motion planning with RRT and RRT* | l | M11 | todo |
| [L6](#l6) | text execution trace and grid descriptions | m | M11 | todo |
| [L31](#l31) | the lessons behind the lab's C++ | s | M11, `modern_cpp_course` S7 | todo |
| [DOC8](#doc8) | the lab's documents | tbd | `meta-eigenomar` ST1 | todo |
| [SCM8](#scm8) | the ecosystem's SCM strategy | tbd | `meta-eigenomar` ST2 | todo |
| [MIG8](#mig8) | the backlog moves into GitHub issues | xs | `meta-eigenomar` ST3 | todo |

## bootstrap

stage 0: the builds, checks and deploy every later ticket uses, set up once. `signal_lab` and `gravity_engine` reuse its approach, not its code, so it needn't become a common dependency, and the approach is updated as issues become clear.

<a id="b1"></a>

### B1 · bootstrap: native, WebAssembly and web, built and deployed from GitHub Actions

- **do:** the checklist below. this ticket adds the repository's first code, its CI and its deploy.
  - **portability:** `CMakePresets.json` has native presets for Windows (MSVC or clang-cl) and Linux (GCC or Clang), and a WebAssembly preset through Emscripten. Emscripten comes from `emsdk`, which runs on Windows natively. no build step exists only as a `.sh` or `.ps1` script, and nothing needs WSL. CI runs the native tests, with sanitizers, and the WebAssembly build on `ubuntu-latest`.
  - **delivery:** Cloudflare Workers serve the static assets on `paths.eigenomar.com`. GitHub Actions builds the WebAssembly module and deploys the result, since Cloudflare's own build doesn't run Emscripten, on every merge to `main`.
- **needs:** nothing.
- **done when:**
  - [x] a minimal C++20 library builds with CMake, with native tests and one benchmark target.
  - [x] that library compiles with Emscripten, and TypeScript calls a simple function it exports.
  - [x] a stable typed adapter handles Wasm initialization, errors and data transfer.
  - [x] linting and formatting, native sanitizers and CI checks are configured.
  - [x] it builds natively on Windows and in CI on Linux, with Emscripten from `emsdk` on both, and the native tests pass on Windows started from `c:\` as well as from `C:\`.
  - [x] a minimal Vite and React shell has a canvas, basic controls and an about/source panel.
  - [x] the shell's tab shows the ecosystem's icon (shared decision SD5), served from the app's own assets, in a light and a dark browser theme.
  - [x] a production static deployment on Cloudflare, built and deployed from GitHub Actions, answers at `paths.eigenomar.com`.
  - [x] the README lists what to install on each platform: the compiler, CMake, `emsdk` and Node. `CLAUDE.md`'s commands section lists the setup, build, test and run commands, each working on Windows and Linux.
  - [x] in the same change as the deploy, `project.yaml`'s `delivery` says `ci: github-actions`, `deployment: cloudflare` and `deploys_on: merge`, its `links.deployment` is `https://paths.eigenomar.com`, and `CLAUDE.md`'s delivery section says what CI runs and that every merge to `main` deploys. the ecosystem's validator passes.
  - [x] the result records what worked for the native and WebAssembly builds on each platform, for the ecosystem's conventions on native builds.
- **progress, 25 november 2026:** the first session built everything but what needs CI's first run and the deploy: the engine with a probe in place of the grid, its GoogleTest tests and benchmark, the five presets, the Embind module with generated TypeScript declarations, the typed adapter, the shell with the icon, the lint script, `ci.yml` with its deploy job, `wrangler.jsonc`, and [docs/architecture.md](architecture.md), which records the layout and the portability findings so far. on Windows the native workflow (12 tests), the WebAssembly build, `npm run check` (13 tests) and the lint pass, the tests from `c:\` and `C:\` alike, and the built app runs under its content security policy in Chromium, in a light and a dark theme. left: the repository's Cloudflare secrets, CI's first run on Linux with the sanitizers and clang-tidy, the first deploy answering at `paths.eigenomar.com`, and the result.
- **progress, 25 november 2026, later:** CI's first run, at 151b6a3, passed every job but the lint, where clang-tidy, which runs only in CI, rejected `#pragma once` (`portability-avoid-pragma-once`). 8229791 moved both headers to include guards, and its run passed the native jobs on GCC 15.2 and Clang 21.1 with the sanitizers (12 tests each), the lint, and the WebAssembly build and app checks with Emscripten 7.0.1, on `ubuntu-26.04`. its deploy failed only because the repository has no Cloudflare secrets yet. left: the secrets, the deploy answering at `paths.eigenomar.com`, and the result.
- **result, 25 november 2026:** done at 0429503, whose CI run passed every job and deployed. `paths.eigenomar.com` answers with the shell, its content security policy and the ecosystem's tab icon. the code is 151b6a3, with 8229791 for clang-tidy's finding and 0429503 for the headers' final newlines. what worked for each build, which [docs/architecture.md](architecture.md#portability-findings) records in full:
  - **native on Windows:** MSVC through Visual Studio's generator, with no developer prompt, and MinGW-w64 GCC with Ninja, both with warnings as errors. the tests pass from `c:\` and `C:\`.
  - **native on Linux:** GCC 15.2, Clang 21.1, and Clang with AddressSanitizer and UndefinedBehaviorSanitizer, on `ubuntu-26.04` in CI.
  - **WebAssembly:** `emsdk` 7.0.1 on both platforms, natively on Windows, with `EMSDK` from `emsdk_env` and Ninja on `PATH`. Cloudflare's build can't run Emscripten, so GitHub Actions builds and deploys.
  - **lint:** clang-format and clang-tidy pinned from PyPI and run through `uv`, so both platforms run the same versions without LLVM. clang-tidy needs a compile database, which the Visual Studio generator doesn't write, so on Windows it runs only with a Ninja build, and CI's first run was the first to run it.

## MVP

stage 1: one polished, bounded release at `paths.eigenomar.com`. the core's correctness tests come before any time spent on animation, so M7–M9 come before M10. the MVP's acceptance criteria are spread over M7–M11's done-whens, each in the ticket that delivers it, and M11 releases the MVP once they all hold.

**scope:**

- editable rectangular grid with **start**, **goal**, **walls**, and optional weighted terrain.
- algorithms: **BFS**, **Dijkstra**, and **A\***.
- deterministic step-by-step visualization of the **frontier**, **visited nodes**, and **final path**.
- controls: play, pause, single step, restart, speed, grid size, and preset maps.
- side-by-side metrics: path cost, path length, expanded nodes, runtime, and result state (`found`, `unreachable`, `cancelled`).
- choose **4-way** or **8-way** movement and display the exact movement/corner-cutting policy.
- provide a short explanation of each algorithm and when it is appropriate.

**algorithm and data-model constraints:**

- use the same grid graph and cost definition for every algorithm so results are comparable.
- BFS is only a shortest-path baseline when all traversable edges have equal cost. disable it for weighted/diagonal-cost comparisons or explicitly explain its limitation.
- Dijkstra must handle nonnegative edge costs. reject negative weights.
- A* must use a **consistent/admissible** heuristic for the configured movement model. Manhattan for 4-way unit steps; octile for 8-way diagonal costs when appropriate.
- define a no-corner-cutting rule for diagonal moves, and apply it consistently.
- distinguish algorithm compute time from animation time; do not use rendered frame rate as a search benchmark.
- store an inspectable search trace or bounded batches of events, rather than binding the renderer to the internals of the search algorithm.
- handle start equals goal, no path, blocked cells, tiny grids, and large grids safely.

**proposed C++ modules:**

```text
grid / coordinate / movement policy
search result + event types
breadth-first search
dijkstra search
A* search
heuristics
metrics + reproducible map generation
```

<a id="m7"></a>

### M7 · core grid and test fixtures

- **do:** the grid, its coordinates and its movement policy: a rectangular grid with start, goal, walls and optional weighted terrain, 4-way or 8-way movement, and the no-corner-cutting rule for diagonal moves, in one grid graph and cost definition that every algorithm uses. reproducible map generation from a seed, and the canonical test maps the algorithms are tested on.
- **needs:** B1.
- **done when:**
  - native unit tests cover 4-way and 8-way neighbors and their costs, weighted terrain included, and the no-corner-cutting rule.
  - a map generated twice from the same seed is identical, and a test checks it.
  - canonical test maps exist for an open grid, walls, weighted terrain, start equal to goal, no path, blocked cells, a tiny grid and a large grid, and each loads without error.
- **result, 28 november 2026:** done at 163aa3c, whose CI run passed every job, GCC, Clang and the sanitizers on Linux included, and deployed. [docs/architecture.md](architecture.md#the-grid) states the model:
  - **the grid** (`grid.hpp`): cells of weight 1 to 9 or walls, a start and a goal that are always open, and 4-way or 8-way neighbors in a fixed order. a step costs the entered cell's weight times 1000 straight or 1414 diagonal, in integers, so every build sums costs alike. no corner cutting: a diagonal needs both orthogonal cells beside it open. a negative or zero weight is rejected with `invalid_weight`, so no search can see one.
  - **map text** (`map_text.hpp`), the canonical maps' format, with errors that name their cell. **seeded maps** (`generate.hpp`) come from SplitMix64 with its own bounded draw, never the standard library's distributions, so they are the same on every platform. `fingerprint` hashes a grid alike everywhere.
  - **the done-whens:** the grid's tests cover 4-way and 8-way neighbors, their costs, weighted terrain and the no-corner-cutting rule. a map generated twice from one seed is identical, and two seeded maps' fingerprints are pinned, each checked against a Python version of the generator. the canonical maps (`open`, `walls`, `weighted`, `start_is_goal`, `no_path`, `blocked`, `tiny`, and `large`, generated at 256 × 256) each load without error and write back their own text.
  - **checked on Windows:** 81 native tests on MSVC and on MinGW-w64 GCC with Ninja, the same from `c:\` and `C:\`. the WebAssembly build with `emsdk` 7.0.1, `npm run check` (13 tests), `npm run build`, and the lint, clang-tidy included, against the MinGW build.
  - **clang-tidy's header filter** matched `/` only, so on Windows it skipped every engine header. it now matches either slash, and [docs/architecture.md](architecture.md#portability-findings) records it.

<a id="m8"></a>

### M8 · BFS, Dijkstra and A*, with heuristics and metrics

- **do:** BFS, Dijkstra and A* on M7's grid, A*'s heuristics, and each run's result and metrics: path cost, path length, expanded nodes, runtime and result state (`found`, `unreachable`, `cancelled`). runtime is the algorithm's compute time, never animation or frame time.
- **needs:** M7.
- **done when:**
  - BFS, Dijkstra and A* return the expected results on the canonical test maps, start equal to goal, no path, blocked cells, and the tiny and large grids included.
  - Dijkstra and A* agree on the minimum path cost wherever the heuristic is valid, with Manhattan for 4-way unit steps and octile for 8-way diagonal costs.
  - a negative weight is rejected with an error, never searched.
  - every run reports its path cost, path length, expanded nodes, compute time and result state, and a cancelled run reports `cancelled`.
- **result, 30 november 2026:** done at a343365, whose CI run passed every job, GCC, Clang and the sanitizers on Linux included, with the same results as on Windows, and deployed. [docs/architecture.md](architecture.md#the-search) states the rules:
  - **the search** (`search.hpp`): one call, `search(grid, options, result)`, runs BFS, Dijkstra or A\* under 4-way or 8-way movement, with Manhattan or octile as A\*'s heuristic. `is_admissible` says whether a heuristic suits a movement, and `default_heuristic` picks the admissible one. ties break by cost plus estimate, then estimate, then push order, a total order, so a run's path and expanded count are the same on every build. an option outside its enum returns `invalid_option`.
  - **the metrics:** each run's outcome (`found`, `unreachable` or `cancelled`), its path, the path's cost and length in steps, the cells expanded, and its compute time on `steady_clock`, apart from any drawing. a cancel check, polled once before each expansion, ends a run as `cancelled`.
  - **the done-whens:** the tests pin each algorithm's outcome, cost, length and expanded count on every canonical map, `large` included, under both movements, as a Python version of the search's rules that doesn't use the engine gives them. on those maps and 90 seeded 40 × 30 ones, Dijkstra and A\* agree on the minimum wherever the heuristic is admissible, while Manhattan under 8-way misses it on `large`, 508610 against 499234. a negative or zero weight is rejected with `invalid_weight` and the search sees the grid unchanged. a run cancelled before its first expansion, or on its thousandth poll, reports `cancelled` with 0 or 999 cells expanded.
  - **the benchmark** times the probe and each search on `large`: 4 to 10 ms a search on MSVC's optimized build, and 1.6 to 5.8 ms on CI's GCC.
  - **checked on Windows:** 157 native tests on MSVC and on MinGW-w64 GCC with Ninja, the same from `c:\` and `C:\`. the WebAssembly build with `emsdk` 7.0.1, `npm run check` (13 tests), `npm run build`, and the lint, clang-tidy included, against the MinGW build. GCC 12's `-Wmissing-field-initializers` needs `SearchOptions::cancel` to have an initializer, which clang-tidy calls redundant, so that one line carries a `NOLINT` with its reason.

<a id="m9"></a>

### M9 · compact event trace and Wasm interface

- **do:** each search records an inspectable trace of its events, or bounded batches of them, so the renderer reads the trace and never the search's internals. the engine's Embind interface hands the app the run, its metrics and its trace in batches, through B1's typed adapter.
- **needs:** M8.
- **done when:**
  - the same seed, input and algorithm yield an identical search trace, and a test checks it.
  - the trace crosses the Wasm boundary in bounded batches, never one call per explored node.
  - the native and WebAssembly builds pass the same correctness fixtures.
  - invalid input from the app comes back through the adapter as a typed error, not a crash.
- **result, 5 december 2026:** done at dad8c9d, whose CI run passed every job, GCC, Clang and the sanitizers on Linux included, with the same results as on Windows, and deployed. [docs/architecture.md](architecture.md#the-trace) states the trace, and [the boundary](architecture.md#the-boundary) the interface:
  - **the trace** (`trace.hpp`): with `record_trace`, a run records an `opened` event for each frontier push and an `expanded` event for each cell settled, in order, each packed into 32 bits, its kind and its cell's index. a step of the replay is an expansion and the cells it opened, so M10 draws the frontier, the visited cells and the path from the trace alone. `fingerprint` hashes a trace alike everywhere.
  - **the interface:** `parseMap`, `generateMap` and `search` take and give a whole grid as one `Uint8Array`, `search` gives the path as one `Uint32Array` and keeps the trace, and `traceBatch` hands it over 16,384 events at a time, which the adapter reads into one array before `search` returns. the enums cross as their names. `Grid::assign`, with a new status, `wrong_cell_count`, takes the app's grid. the search's cancel check is the app's expansion limit, a run stopped by it reporting `cancelled`. `isAdmissible` and `defaultHeuristic` cross too, so M10 explains the heuristics from the engine's rules.
  - **the done-whens:** one seed gives one trace: 20 seeded 40 × 30 maps, each generated twice and searched under every option, give identical traces, natively, and the adapter's tests check it through the module. `cpp/tests/fixtures/runs.txt` holds every run's outcome, cost, length, expanded count, trace length and trace fingerprint on the canonical maps, from a Python version of the searches that doesn't use the engine, which gives back M8's values too, and the native tests and the WebAssembly build's tests, which read the same map files, check all 64 lines. a trace crosses in batches of at most 16,384 events, seven calls for the `large` map's longest, and a test reads one past six batches. invalid grids, options and map text come back as an `EngineError` named for the engine's status or as `invalid_input`, through the real module, and a module that throws or answers oddly as `unexpected`, through fakes.
  - **its cost:** recording the trace adds 0.3 to 0.6 ms to a search on `large` on MSVC's optimized build, and 0.08 to 0.28 ms on CI's GCC, where a search takes 1.8 to 6.5 ms with it, which the benchmark now times. through the module in Node, a search on `large` takes 2.2 to 7.4 ms, and handing over its trace about 0.35 ms more.
  - **checked on Windows:** 171 native tests on MSVC and on MinGW-w64 GCC with Ninja, the same from `c:\` and `C:\`. the WebAssembly build with `emsdk` 7.0.1, `npm run check` (91 tests, the same from `c:\`), `npm run build`, and the lint, clang-tidy included, against the MinGW build. Emscripten's Clang asks every field of a designated initializer to be named, so the bindings build their error replies field by field.

<a id="m10"></a>

### M10 · grid editor, animation, controls and example maps

- **do:** the MVP's scope in the app, on B1's shell: the grid editor, the algorithm and movement choice with the exact movement and corner-cutting policy shown, the step-by-step frontier, visited nodes and final path from M9's trace, the controls, the preset maps, the metrics side by side, and a short explanation of each algorithm and when it is appropriate.
- **needs:** M9.
- **done when:**
  - changing the algorithm updates the metrics and the visual output meaningfully.
  - BFS is disabled for weighted or diagonal-cost comparisons, or its limitation is explained where it is chosen.
  - the runtime shown is M8's compute time, apart from animation time.
  - interactions stay responsive on a documented default grid, around 40 × 30 cells, and larger grids are bounded and profiled.
  - each preset map loads, and play, pause, single step, restart and speed work on it.
  - the footer's `eigenomar.com` button opens `https://eigenomar.com` in a new tab, so an edited map survives.
- **result, 20 december 2026:** done at 58d93f8, whose CI run passed every job, GCC, Clang and the sanitizers on Linux included, and deployed. the same script that drove the build locally passes on `paths.eigenomar.com` in Chromium, Firefox and WebKit. [docs/architecture.md](architecture.md#the-app) states how the app works:
  - **the app:** a grid editor for the pointer and the keyboard, with walls, terrain of weight 2 to 9, a movable start and goal, and 2 to 256 cells a side. the replay draws the frontier, the visited cells and the final path from M9's trace, with play, pause, step, restart, finish and 1 to 5,000 steps a second. all three algorithms run on every change, and a table compares them. an expansion limit, off by default, shows a `cancelled` run. its state is apart from React, so the tests drive it over the real engine.
  - **the done-whens:** changing the algorithm changes the replay and its metrics: on the first preset, 4-way, BFS expands 1,097 cells for a path that costs 83, Dijkstra 905 for 53, and A\* 344 for 53. where BFS is chosen, the app says whether steps cost the same on this map, and if not, why its path need not be the cheapest and what it costs against the minimum. the runtime is the search's own compute time. an edit on the default 40 × 30 grid, its three searches and its drawing take 4 to 10 ms in Chromium and Firefox, and 15 to 18 ms on 256 × 256, the bound, with the replay at 60 frames a second on both ([the measurements](architecture.md#grid-sizes)). each of the eight presets loads and plays, pauses, steps, restarts and changes speed. the footer's button opens `https://eigenomar.com` in a new tab, and the map is still there.
  - **the clock:** browsers round it to 0.1 ms or more, about what a search on the default grid takes, so the page now sends the two headers that isolate it, and the times read to about 0.01 ms.
  - **the probe is gone:** the bootstrap's bands, their tests and their call across the boundary are removed, and the benchmark times the searches alone, with `--runs`.
  - **checked on Windows:** 161 native tests on MSVC and on MinGW-w64 GCC with Ninja, the WebAssembly build with `emsdk` 7.0.1, `npm run check` (123 tests), `npm run build`, and the lint, clang-tidy included, against the MinGW build, with the tests the same from `c:\`. the production build, served by Wrangler with its headers, was driven through every control, preset and choice in Chromium, Firefox and WebKit, by a script that isn't committed, since the Playwright smoke test is M11's.

<a id="m11"></a>

### M11 · release: accessibility, tests, deployment and README

- **do:** an accessibility pass, the app's tests, the MVP's deployment at `paths.eigenomar.com` through B1's pipeline, and the README.
- **needs:** M10.
- **done when:**
  - shared decision SD3's definition of done for each public release holds for everything this repository delivers. its items that other repositories deliver once the demo is live, the site's software entry among them, follow this ticket.
  - the deployed demo, the public README and the source link work without a backend.
  - every control works by keyboard, the layout has a working mobile fallback, and a reduced-motion preference stops nonessential animation.
  - Vitest covers the app's logic and a Playwright smoke test the deployed build, both in CI.
  - M7–M10's done-whens hold on the deployed build.

## phase 2

not MVP. it starts once the MVP is released ([M11](#m11)), and keeps the advanced algorithms out of the MVP's scope. each ticket uses the MVP's grid, trace and metrics where it can.

<a id="l15"></a>

### L15 · bidirectional search and weighted A*

- **do:** bidirectional search and **weighted A*** with clear optimality tradeoffs.
- **needs:** M11.
- **done when:** both run on the canonical test maps, tests compare their path costs with Dijkstra's, and the app shows each one's cost beside the minimum and explains its optimality tradeoff.

<a id="l16"></a>

### L16 · ant colony optimization and genetic algorithms

- **do:** metaheuristic solvers such as **ant colony optimization** and **genetic algorithms**, compared with the exact solvers on the same maps.
- **needs:** M11.
- **done when:** both run on the same maps as BFS, Dijkstra and A*, the same seed and map give the same result, and the app shows their results beside the exact solvers' and says they are approximations that need not find the minimum.

<a id="l17"></a>

### L17 · maze generation, and map import and export

- **do:** maze generation and imported/exported map definitions.
- **needs:** M11.
- **done when:** the same seed generates the same maze, an exported map imports back unchanged, and an invalid or oversized import is rejected with a message.

<a id="l18"></a>

### L18 · comparison mode

- **do:** comparison mode with synchronized runs and a summary chart.
- **needs:** M11.
- **done when:** two or more algorithms run in step on one map under one set of controls, and a summary chart compares their metrics.

<a id="l19"></a>

### L19 · continuous motion planning with RRT and RRT*

- **do:** continuous 2D **motion planning** with **RRT / RRT*** as a separate scene type, not a forced extension of grid search.
- **needs:** M11.
- **done when:** a continuous scene type, separate from the grid, plans with RRT and RRT* from a seed, the same seed gives the same plan, and tests check that a found path avoids every obstacle.

<a id="l6"></a>

### L6 · text execution trace and grid descriptions

- **do:** accessibility enhancements: text-based execution trace and alternative grid descriptions.
- **needs:** M11.
- **done when:** a run's trace can be read step by step as text, and the grid has a text description of its start, goal, walls and terrain, both reachable by keyboard and by a screen reader.

<a id="l31"></a>

### L31 · the lessons behind the lab's C++

- **do:** link the lessons of the modern C++ course at `cpp.eigenomar.com` that explain the C++ this lab's engine is built with, such as RAII and ownership, `const` correctness and `std::span`, from the README and the app's about panel. pick a short list from the engine as released, each lesson with a line on where the lab uses it, and link each by its stable address, `https://cpp.eigenomar.com/lesson/<id>/`, which `modern_cpp_course` S7 adds. the course links back to the lab from those lessons in its own ticket, `modern_cpp_course` S8, which reads this ticket's result for the list.
- **needs:** M11, and the course's stable lesson addresses, `modern_cpp_course` S7.
- **done when:** the README and the about panel list the same lessons, each with its line, and each link opens its lesson at `cpp.eigenomar.com`. the result lists the lessons' ids. the app's checks pass, and CI passes on `main`.
- **out of scope:** teaching C++ in the lab beyond its one-line notes.

## ecosystem standards

the ecosystem's contract, in `meta-eigenomar`, is adding two standards that every repository adopts: the documents each one keeps, and how each one manages its source and delivers it. DOC8 and SCM8 adopt them here, each once its standard is designed. until then, their issues stay in the backlog. neither needs B1, and B1 needs neither.

a third standard, `meta-eigenomar` ST3, makes GitHub's issues the home of every repository's backlog, and its decisions were made on 2026-11-27. MIG8 moves this plan's tickets there, once ST3 is built.

<a id="doc8"></a>

### DOC8 · the lab's documents

- **do:** write this lab's product vision, architecture, design, testing strategy, and verification and validation (V&V) documents, in the shape the ecosystem's document standard sets. where a file or section already covers one, name it rather than copy it. today the vision is this plan's opening, the architecture and the stack are shared decision SD3's outcomes under [shared decisions](#shared-decisions), the MVP's scope and constraints are under [MVP](#mvp), and [M11](#m11)'s done-when holds the release's checks. `CLAUDE.md` asks B1 to record the layout in `docs/architecture.md` or `CLAUDE.md`, so whichever lands second gives that document its place among the five. written before B1, the documents describe the planned lab, and B1 and the MVP keep them true.
- **needs:** the ecosystem's document standard (`meta-eigenomar` ST1).
- **done when:** each of the five documents exists, or names the file or section that holds it, and follows the standard's outline. `project.yaml` names them under the standard's keys, and the ecosystem's validator passes. nothing in them is confidential, since this repository is public.

<a id="scm8"></a>

### SCM8 · the ecosystem's SCM strategy

- **do:** adopt the ecosystem's SCM strategy through its adoption checklist: CI, branching, protection of `main`, versioning and releases, the health report and dependency updates. [B1](#b1) plans CI on GitHub Actions and a deploy on every merge to `main`. if the strategy is ready before B1 starts, B1 follows it and this ticket checks the rest. otherwise this ticket brings B1's workflows in line.
- **needs:** the ecosystem's SCM strategy (`meta-eigenomar` ST2).
- **done when:** every item on the checklist is applied here, or recorded here as an exception the strategy allows, with its reason. `project.yaml`'s `delivery` and `CLAUDE.md` say what runs, any workflow passes on `main`, and the ecosystem's validator passes.

<a id="mig8"></a>

### MIG8 · the backlog moves into GitHub issues

- **do:** move this plan's planning to GitHub all at once, following the cutover steps of the ecosystem's standard `meta-eigenomar` ST3. each open ticket's content moves into its issue's body, keeping its id and its issue's `<id>: <title>`. ideas not yet tickets become draft items in the Project with status `idea`, hard needs are blocked-by links, and size, status and priority live only in the Project. done, dropped and moved tickets stay here as a frozen archive, and each open ticket's anchor stays, linking its issue. the [shared decisions](#shared-decisions) and the MVP's constraints stay as files, or move into the documents DOC8 writes.
- **needs:** GitHub as the home of the backlog (`meta-eigenomar` ST3), which includes the ecosystem's own cutover first and the backlog's backup. DOC8 is a planning need: the plan's direction moves into the vision before this plan retires.
- **done when:** every open ticket's content is in its issue, and this file holds only the archive and the anchors. `project.yaml`'s `documents.plan` is `null` and `planning.source` names GitHub, the ecosystem's validator passes, nothing confidential is in any issue, since this repository is public, and the owner approved the cutover. bringing tickets up to the ecosystem's ticket standard (`meta-eigenomar` ST4) isn't part of it: each ticket follows it when it is picked up.

## log

- 2026-12-20 · M10 · done at 58d93f8, whose CI run passed and deployed: the grid editor, the replay of each run from its trace, the controls, eight preset maps, the three algorithms' metrics side by side, and the explanations, BFS's limitation among them. the bootstrap's probe is removed, and the page is cross-origin isolated, so the browser's clock can time a search on the default grid. checked on Windows with MSVC, MinGW-w64 GCC, the WebAssembly build and the lint, and in Chromium, Firefox and WebKit.
- 2026-12-06 · plan · added L31, from the owner's idea: "links between the modern C++ labs (`pathfinding_playground`, `signal_lab`, `gravity_engine`) and `modern_cpp_course`: a lesson can point to a lab that applies it, and a lab's documentation to the lessons behind its C++." it links the lessons behind the engine's C++ once the MVP is released, by the course's stable lesson addresses (`modern_cpp_course` S7), and the course links back from them (`modern_cpp_course` S8). it needs M11 and S7, so its issue, #16, waits as `blocked`.
- 2026-12-05 · M9 · done at dad8c9d, whose CI run passed and deployed: each run's trace of opened and expanded events, packed 32 bits an event, and the Embind interface that hands the app a grid, a run and its trace in batches of at most 16,384 events, through the typed adapter. `runs.txt` pins every canonical run's trace, checked against a Python version of the searches, and the native and WebAssembly builds both check it. invalid input comes back as a typed error. checked on Windows with MSVC, MinGW-w64 GCC, the WebAssembly build and the lint.
- 2026-11-30 · M8 · done at a343365, whose CI run passed and deployed: BFS, Dijkstra and A\* with Manhattan and octile, each run's path, cost, length, expanded count, compute time and outcome, and a cancel check, pinned on every canonical map against a Python version of the rules, and checked on Windows with MSVC, MinGW-w64 GCC, the WebAssembly build and the lint. the benchmark times the searches too.
- 2026-11-28 · M7 · done at 163aa3c, whose CI run passed and deployed: the grid, its integer costs and no-corner-cutting rule, map text, seeded maps and the canonical test maps, checked on Windows with MSVC, MinGW-w64 GCC, the WebAssembly build and the lint. clang-tidy's header filter now matches Windows paths too.
- 2026-11-27 · plan · added MIG8, in a new lane, at the owner's request: this repository's cutover to GitHub as the home of its backlog, the ecosystem's standard `meta-eigenomar` ST3, whose decisions were made that day. it needs ST3, so its issue waits as `blocked`.
- 2026-11-26 · plan · renamed, since the ecosystem's lanes are numbered across its repositories: M7–M11 from `M1`–`M5`, L15–L19 from `L1`–`L5`, DOC8 from `DOC1` and SCM8 from `SCM1`. B1 and L6 keep theirs. their anchors, headings, index rows and issues changed with them, and the log keeps the ids it was written with.
- 2026-11-25 · B1 · done at 0429503: CI passes and deploys, and `paths.eigenomar.com` answers with the shell and the ecosystem's tab icon. the result records what worked for each build.
- 2026-11-25 · B1 · in progress: CI passes on Linux at 8229791, after clang-tidy's first run moved the headers to include guards. the deploy waits for the repository's Cloudflare secrets.
- 2026-11-25 · B1 · in progress: the builds, checks, shell and deploy workflow, verified on Windows. CI's first run on Linux and the first deploy are left, as B1's progress note says.
- 2026-11-20 · B1 · added the ecosystem's tab icon (shared decision SD5) to B1's checklist, at the owner's request, rather than a ticket of its own: the shell B1 builds is the first page the lab deploys. B1's size is unchanged.
- 2026-11-18 · plan · added DOC1 and SCM1, in two new lanes, at the owner's request: this repository's adoption of the ecosystem's document standard and SCM strategy, which are designed in `meta-eigenomar`. each needs its standard, so its issue waits in the backlog.
- 2026-11-14 · plan · created by the ecosystem setup session, from the three C++ labs' shared plan, where this lab's part is now a link here. its stage 0 became B1, its section the MVP's scope and constraints with stage 1's five steps as M1–M5, and its phase 2 L1–L6, in the same order. the MVP's seven acceptance criteria are in M2–M5's done-whens. the shared constraints and the definition of done are shared decision SD3, cited by its id. `project.yaml` validates, with no CI, releases or deployment until B1, `CLAUDE.md` imports the ecosystem's shared rules, and `.gitattributes` holds `* text=auto eol=lf`. nothing else in the repository changed.
