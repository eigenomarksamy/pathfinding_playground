# pathfinding playground architecture

how the playground is laid out, built, tested and deployed. the plan, [docs/plan.md](plan.md), says what is built next, and the outcomes of shared decision SD3 it lists bind everything here.

## layers

```text
browser
├── React and TypeScript app            web/src/
│   ├── components: canvas, panels      web/src/components/
│   ├── explanations and policies       web/src/content/
│   ├── map editing and preset maps     web/src/map/
│   ├── state, replay and its clock     web/src/simulation/
│   └── Canvas 2D drawing               web/src/visualization/
├── typed Wasm adapter                  web/src/engine/engine.ts
└── WebAssembly module                  built from cpp/bindings/ into web/src/engine/wasm/ (not committed)
    └── C++20 engine                    cpp/include/, cpp/src/

native tests and benchmark              cpp/tests/, benchmarks/
└── the same C++20 engine
```

- **the engine** (`cpp/`) is a static library, `pathfinding_engine`, with no rendering, browser or framework code. both builds compile the same sources. it holds the [grid](#the-grid) every algorithm searches, its map text and its seeded maps, from M7, [the search](#the-search), BFS, Dijkstra and A\* with their metrics, from M8, and each run's [trace](#the-trace), from M9.
- **the boundary** (`cpp/bindings/engine_bindings.cpp`) is Embind, and stays small and batched: a grid or a path crosses as one typed array, and a trace in bounded batches, each copied into memory JavaScript owns, never one call per cell or explored node. [the boundary](#the-boundary) states its calls. the engine returns status codes, not exceptions, so the module is built without C++ exception support. `--emit-tsd` generates `pathfinding.d.ts`, the module's TypeScript declarations, at build time.
- **the adapter** (`web/src/engine/engine.ts`) is the only code that imports the module. it loads it, checks the app's arguments, and turns the engine's statuses and any failure into an `EngineError` with a code: `load_failed` when the module can't start, `invalid_input` for an argument of the wrong type or out of the adapter's range, the engine's status by name, such as `invalid_size`, `invalid_weight` or `on_wall`, when the engine rejects the input, and `unexpected` when the module throws or answers in a shape the adapter doesn't expect. a map text error carries its cell, `at`.
- **[the app](#the-app)** edits the map, has the engine search it, and replays the run from its trace.

## the grid

one grid graph and one cost definition, which every algorithm uses, so their results compare. it is `cpp/include/pathfinding/grid.hpp`, from M7.

- **cells:** a rectangular grid, 1 to 256 cells a side, stored row by row as one byte a cell: 0 for a wall, and otherwise the cell's terrain weight, 1 to 9. x runs right and y down, from (0, 0) at the top left. anything outside the grid counts as a wall.
- **the start and the goal** are always open cells inside the grid: a wall can't be placed on either, and neither can be moved onto a wall. they may be one cell.
- **weights** are kept apart from walls, so the grid never holds a weight below 1: a negative or zero weight is rejected with `invalid_weight` before any search can see it.
- **costs:** a step costs the weight of the cell it enters, times 1000 for a straight step or 1414 for a diagonal, √2 rounded down. costs are integers, so every build, native or WebAssembly, sums and compares them exactly alike, and ties break the same way. with the same two constants, Manhattan and octile distances never overestimate, so A*'s heuristics stay admissible and consistent (M8).
- **movement:** 4-way steps north, east, south and west. 8-way adds the diagonals, under the no-corner-cutting rule: a diagonal step is allowed only when both orthogonal cells beside it are open, so a path never slips past a wall's corner or between two walls that touch at a corner. weighted terrain beside a diagonal doesn't block it.
- **neighbor order:** north, east, south, west, then northeast, southeast, southwest and northwest. searches expand them in this order, so a trace is the same on every build.
- **statuses:** the grid, the map text, the generator and the search return a `pathfinding::Status`, never an exception, and leave their output unchanged unless it is `ok`. the values are stable, and cross to the app by name.
- **a whole grid at once:** `Grid::assign` takes an extent, the cells row by row as `cells()` hands them out, a start and a goal, as the app's grid comes in. it checks them as the setters do, and adds `wrong_cell_count` for cells that don't fill the extent, so a grid built either way is the same grid.
- **map text** (`map_text.hpp`): one line per row, `.` for weight 1, `2` to `9` for heavier terrain, `#` for a wall, `S` for the start, `G` for the goal and `*` for both on one cell, with LF or CRLF line endings. a parse error names its status and the cell where it was found. the start and the goal are written as weight 1, so the format can't yet give either another weight: L17's import and export can extend it.
- **seeded maps** (`generate.hpp`): a map from an extent, a seed, a wall percentage and a weighted percentage, the same on every platform. the standard library's distributions differ between implementations, so the generator is SplitMix64 with its own unbiased bounded draw. every cell takes two draws, row by row, so changing one cell's terrain never shifts another's. a path between the start and the goal isn't guaranteed: maze generation is L17's.
- **fingerprints:** `fingerprint(grid)` is a 64-bit FNV-1a hash of the extent, the start, the goal and every cell, read byte by byte, so it is the same on every platform. the tests pin the fingerprints of seeded maps, each checked against a Python version of the generator that doesn't use the engine.

### canonical test maps

the maps every algorithm is tested on, in `cpp/tests/fixtures/`. the native tests read them from the source tree, and so do the WebAssembly build's tests, through Vite's raw imports, so the two builds load the same maps. `runs.txt`, beside them, holds every run's expected result on them, [trace](#the-trace) included, and both builds' tests check every line.

| map | what it checks |
| --- | --- |
| `open` | 8 × 5, no walls, weight 1 everywhere |
| `walls` | a wall with one gap |
| `weighted` | heavy terrain, weights 2 to 9, across the straight route, with an open detour |
| `start_is_goal` | the start and the goal on one cell |
| `no_path` | the goal walled in on every side |
| `blocked` | a diagonal line of walls that only corner cutting could cross, with a way round |
| `tiny` | 2 × 1 |
| `large` | 256 × 256, generated from a fixed seed with 25% walls and 15% weighted terrain, its fingerprint pinned, so no map of that size is committed |

## the search

BFS, Dijkstra and A\* on the grid, in `cpp/include/pathfinding/search.hpp`, from M8. a run is one call, `search(grid, options, result)`, which returns a `Status` and, when it is `ok`, the run's path and metrics. every algorithm uses the grid's neighbors and step costs, so their results compare.

- **the algorithms:** BFS takes cells in the order it first saw them, so its path has the fewest steps, whatever they cost: on weighted terrain, or with diagonal steps, it need not be the cheapest. Dijkstra takes the cell with the lowest cost from the start, and finds the minimum cost. A\* takes the lowest cost plus its heuristic's estimate of the cost left, and finds the minimum wherever the heuristic is admissible.
- **the heuristics** count in the grid's integer costs at weight 1, the lowest a cell has. Manhattan counts straight steps, and is admissible under 4-way movement only: under 8-way it prices a diagonal at 2000 rather than 1414, and A\* can then miss the minimum, as it does on the `large` map. octile takes a diagonal step wherever one shortens the way, and is admissible under either movement. where they are admissible, they are consistent too, so A\* never reopens a settled cell. `default_heuristic` gives Manhattan for 4-way and octile for 8-way, and `is_admissible` says whether a pair is, so the app can explain a choice that isn't.
- **one order on every build:** neighbors come in the grid's order. Dijkstra's and A\*'s frontier is a binary heap that takes the lowest cost plus estimate, then the lowest estimate, so among equals the cell nearer the goal goes first, then the one pushed first, by a counter. that order is total, so every standard library's heap takes the same cell, and a run's path and expanded count are the same on every build. a cell's cost is lowered only by a strictly cheaper route, and an entry left behind by one is skipped.
- **the end of a run:** each algorithm tests the goal when it takes it off the frontier, not when it first sees it. the outcome is `found`, `unreachable` once every cell the start reaches has been expanded, or `cancelled`.
- **the metrics:** the path, from the start to the goal with both included. its cost, the sum of its steps' costs: the minimum for Dijkstra, and for A\* with an admissible heuristic, and whatever BFS's path costs. its length, in steps, one fewer than its cells. the expanded count, the cells taken off the frontier and settled, the goal included and skipped entries not. the compute time, the call's own time on `std::chrono::steady_clock`, from its setup to its path, apart from any drawing. the compute time is the only field that differs between two runs of the same search.
- **cancelling:** `SearchOptions::cancel` is a function polled once before each expansion, and empty by default. when it returns true, the run ends as `cancelled`, with no path and the expanded count so far. nothing else runs during a search in the single-threaded WebAssembly build, so this is how a run can be stopped, by a step count or a deadline. the app uses it as an expansion limit, which [the boundary](#the-boundary) takes. no run needs stopping for time: the largest takes a few milliseconds.
- **bounds:** a grid has at most 65,536 cells, and each is expanded at most once, so every run ends. an optimized native build searches the `large` map in about 4 to 10 ms. an algorithm, movement or heuristic outside its enum, as a number from the app could be, returns `invalid_option` and leaves the result unchanged. a negative or zero weight never reaches a search, since the grid rejects it with `invalid_weight`.
- **stable values:** the algorithm's, the heuristic's and the outcome's values are stable, and `to_string` names each, as they cross to the app.

## the trace

each run can record its trace, the events of its search in order, so the app replays the search from the trace and never reads the search's internals. it is `cpp/include/pathfinding/trace.hpp`, from M9, and `SearchOptions::record_trace` asks for it.

- **the events:** `opened` when a cell enters the frontier, or is put back on it at a lower cost, and `expanded` when a cell is taken off the frontier and settled. the start's `opened` comes first, a cell opens before it expands, each cell expands at most once, and a found run's last event expands the goal. the expanded events number the run's expanded count. a stale frontier entry, skipped, makes no event. a cancelled run's trace is the whole run's, cut where it stopped.
- **a step** of the replay is an `expanded` event and the `opened` events after it: the cell settled and the neighbors it put on the frontier. the visited cells are those expanded so far, the frontier those opened and not yet expanded, and the path is the run's own.
- **compact:** an event is one 32-bit word, its kind in the top 8 bits and its cell's index, `y * width + x`, in the low 24, so the trace crosses to the app as it is, as a `Uint32Array`. a run makes one `opened` event per frontier push and one `expanded` per cell settled, so at most 1 + 9 × 65,536 events on the largest grid, and about 100,000, 400 KB, on the `large` map.
- **the same everywhere:** the searches' order is total (above), so the same grid, seed included, and the same options give the same trace on every build. `fingerprint(trace)` is a 64-bit FNV-1a hash of its events' little-endian bytes, and `runs.txt` pins it for every run on the canonical maps, each checked against a Python version of the searches that doesn't use the engine. the WebAssembly build's tests compute it alike, from the trace the adapter hands over.
- **its cost:** recording it counts in the run's compute time, which is what the app shows. on the `large` map it adds 0.3 to 0.6 ms, 4 to 17%, to a search on MSVC's optimized build, and the benchmark times each search with and without it.

## the boundary

the module's calls, in `cpp/bindings/engine_bindings.cpp`, which the adapter, `web/src/engine/engine.ts`, wraps in typed ones. the engine's enums cross as their names, Embind's string enums, so the declarations type them as unions of strings.

| call | what crosses |
| --- | --- |
| `parseMap(text)` | map text in, a grid out: its extent, start, goal and cells, one `Uint8Array`, or a status and the cell where the error was found |
| `generateMap(extent, seed, walls, weighted)` | a seeded map out, the seed a 64-bit `bigint` |
| `search(extent, cells, start, goal, algorithm, movement, heuristic, expansionLimit)` | a grid in, as one `Uint8Array`, and a run out: its status, outcome, cost, length, expanded count, compute time, its path as one `Uint32Array` of cells' indices, and its trace's length |
| `traceBatch(offset)` | the last search's events from `offset`, at most `traceBatchSize`, 16,384, as one `Uint32Array` |
| `isAdmissible`, `defaultHeuristic` | the heuristics' rules, so the app explains them without its own copy |

- **one call a search,** and its trace in batches: the module keeps the last search's trace until the next one, and the adapter reads every batch into one `Uint32Array` before `search` returns, so a trace crosses in seven calls for the `large` map's longest, and at most 37 on any grid, never one per explored node. the adapter checks each batch's size, and the app owns the copy.
- **checked twice:** the adapter checks each argument's type and range, whole numbers, known names and a `Uint8Array` of cells, and the engine checks what the grid can hold, so invalid input from the app comes back as an `EngineError`, never a crash. the engine checks the cells' length before copying them in, and the adapter refuses map text longer than the largest map's.
- **an expansion limit,** when given, stops the run as `cancelled` once it has expanded that many cells, through the search's cancel check.
- **its cost:** in Node, a search on the `large` map takes 2.2 to 7.4 ms of engine time, and handing over its trace about 0.35 ms more.

## the app

the grid editor, the replay and the comparison, from M10, in `web/src/`.

- **one state, apart from React** (`simulation/lab.ts`): the map, the algorithm, the movement, the expansion limit, the runs and the replay's step. the components read it and call its methods, and the tests drive it over the real engine. a change the engine refuses leaves the state as it was and shows why.
- **three runs at a time:** a change to the map, the movement or the limit searches with all three algorithms, so the metrics side by side are always for the same problem. the chosen algorithm's run is the one replayed, and choosing another searches nothing again. A\* uses the movement's default heuristic, the admissible one.
- **the replay** (`simulation/replay.ts`) draws from [the trace](#the-trace) alone. going forward applies the events of the steps between, and going back starts over. it steps on a fixed clock, 1 to 5,000 steps a second, apart from the display's frame rate, and a frame counts at most 100 ms, so a hidden tab isn't caught up. the path shows with the last step.
- **a new run** shows whole when the last one was shown to its end, so editing a finished map shows each change's result at once. otherwise it starts over, and an edit pauses it. with reduced motion asked for, the app opens on a finished run, and nothing moves until play.
- **the editor** (`map/edit.ts`) gives a new map for each edit and keeps [the grid](#the-grid)'s rules: no wall on the start or the goal, and neither of them on a wall. the pointer draws with the chosen tool and drags the start and the goal with the others, and the keyboard moves a cell with the arrows and draws with space or enter.
- **the explanations** (`content/explain.ts`): how each algorithm searches and when to use it, the movement's exact policy, and, where BFS is chosen, whether steps cost the same on this map and what its path costs against the minimum.
- **the drawing** (`visualization/`): the cells are an image of one pixel a cell, scaled up, with the grid lines and the weights drawn only where cells are large enough. the colors are custom properties in `styles.css`, for a light and a dark scheme. what they tell apart is marked otherwise too: the start and the goal by letters, terrain by its weight where it fits, and the path by a line.
- **the compute time** shown is the search's own, from the engine, never the replay's. browsers round the clock it reads to 0.1 ms or more unless the page is cross-origin isolated, and a search on the default grid takes about that. so `web/public/_headers`, and Vite's server, set `Cross-Origin-Opener-Policy` and `Cross-Origin-Embedder-Policy`, which isolate it. the first runs on loading are done twice and only the second kept, since the module compiles each function at its first call.

### preset maps

`map/presets.ts`, from map text in `map/presets/` or from a seed, so each is the same map every time. all are 40 × 30, the default grid, but `large`.

| preset | what it shows |
| --- | --- |
| `river`, the first | water of weight 3 to 9 with a bridge: BFS's path costs 83 under 4-way movement, and the minimum is 53 |
| `rooms` | nine rooms joined by doors, every step at one cost |
| `open` | no walls: BFS and Dijkstra spread, and A\* heads for the goal |
| `pocket` | a bay facing the start, which A\* fills before it goes round |
| `fence` | a diagonal of walls that only corner cutting could cross |
| `walled-in` | a goal with no way in: every run is `unreachable` |
| `scattered` | random, from seed 3, with 25% walls and 20% weighted terrain |
| `large` | 160 × 120, random, from seed 2, with 25% walls and 15% weighted terrain |

### grid sizes

the app takes 2 to 256 cells a side, the engine's own limit. measured on 20 december 2026 on the production build, on one Windows desktop, in Playwright's Chromium and Firefox. an edit is a stroke's move painted, searched by all three algorithms and drawn.

| grid | an edit, median | the slowest search | the replay at 5,000 steps a second |
| --- | --- | --- | --- |
| 40 × 30, the default | 4 to 10 ms | 0.2 ms | 60 frames a second |
| 160 × 120 | 6 to 8 ms | 1.5 ms | 60 frames a second |
| 256 × 256, the bound | 15 to 18 ms | 7 ms | 60 frames a second |

Playwright's WebKit replays at 60 frames a second on all three too, and takes about 30 ms an edit on the first two and 45 ms on the last.

## layout

the layout is SD3's suggested one: `cpp/` (`include/`, `src/`, `bindings/`, `tests/`), `benchmarks/`, `web/`, `docs/`, `scripts/`, `CMakeLists.txt`, `CMakePresets.json`, `wrangler.jsonc` and `.github/workflows/`, beside `CLAUDE.md`, `project.yaml`, `README.md` and `.gitattributes`.

## builds

`CMakePresets.json` holds every build. each `cmake --workflow --preset <name>` configures, builds and, for the native presets, runs the tests. each build goes to `build/<preset>/`.

| preset | where | what |
| --- | --- | --- |
| `windows-msvc` | Windows | Visual Studio 2022's generator and MSVC, `RelWithDebInfo` |
| `linux-gcc` | Linux | Ninja and GCC, `RelWithDebInfo` |
| `linux-clang` | Linux | Ninja and Clang, `RelWithDebInfo`. its compile database is clang-tidy's |
| `linux-sanitize` | Linux | Clang with AddressSanitizer and UndefinedBehaviorSanitizer, `Debug` |
| `wasm` | Windows or Linux | Ninja and Emscripten from `emsdk`, through `$EMSDK`'s toolchain file, `Release` |

- the engine's code builds with warnings as errors: `/W4 /permissive-` on MSVC, and `-Wall -Wextra -Wpedantic -Wconversion -Wsign-conversion -Wshadow -Wold-style-cast` on GCC and Clang. `-DPATHFINDING_WARNINGS_AS_ERRORS=OFF` turns the errors off for a local experiment.
- GoogleTest comes through CMake's `FetchContent`, from a pinned release checked by its hash. it is the only C++ dependency. the benchmark is a plain `std::chrono` executable, which times each search on the `large` map from its own compute time. it times each search with and without its trace. CTest runs it once, briefly, so it keeps building, and CI's `linux-gcc` job runs it in full and adds its output to the job's summary.
- `npm run wasm`, in `web/`, runs the `wasm` workflow and installs `pathfinding.js`, `pathfinding.wasm` and `pathfinding.d.ts` into `web/src/engine/wasm/`, where Vite and Vitest import them. the module is an ES module built for the browser and for Node, so the adapter's tests run against the real module. Vite's build therefore notes that the module's Node branch imports `node:module`, which the browser never runs.
- the helper scripts are Python (`scripts/lint.py`) or `package.json` scripts. none is a shell script, and nothing needs WSL.

## checks

- **native:** GoogleTest under CTest, on MSVC locally, and on GCC, Clang, and Clang with the sanitizers in CI. the grid's tests cover 4-way and 8-way neighbors, their costs, weighted terrain and the no-corner-cutting rule. the generator's tests generate maps twice from one seed, and pin fingerprints. every canonical map must load and write back its own text. the search's tests pin each algorithm's outcome, cost, length and expanded count on every canonical map under both movements, as a Python version of the search's rules that doesn't use the engine gives them, check on those maps and 90 seeded ones that Dijkstra and A\* agree on the minimum wherever the heuristic is admissible, and cover cancelling, invalid options and repeated runs. the same tests check every run's trace against `runs.txt`, and the trace's own tests check its form on every canonical map, that one seed gives one trace on 20 seeded maps under every option, and how a cancelled run's trace ends. `Grid::assign`'s tests check it rejects what the grid can't hold.
- **lint:** `uv run scripts/lint.py` checks the C++ format with clang-format, and runs clang-tidy over the engine and the benchmark with `.clang-tidy`'s checks, as errors. both tools come pinned from PyPI, so Windows and CI run the same versions. clang-tidy needs a Ninja build's compile database, so on Windows only the format is checked by default.
- **web:** `npm run check` runs the TypeScript compiler, Prettier's check and Vitest. the adapter's tests load the real WebAssembly module, run every line of `runs.txt` through it with its trace's fingerprint, so the native and WebAssembly builds pass the same fixtures, and check that invalid input comes back as a typed error, through the real module and through fakes for the failures it can't be made to show. the app's tests cover the editor, the clock and the explanations, check the replay's cells at every step of runs on five canonical maps, play every preset to its end, and drive the state through every control and choice. nothing tests the components or the drawing until M11's Playwright smoke test.

## delivery

`.github/workflows/ci.yml` runs on every push and pull request, on `ubuntu-latest`: `native` (a job for each Linux preset), `lint`, and `web`, which builds the module with Emscripten 7.0.1, checks and builds the app, and keeps `web/dist` as an artifact. on a push to `main`, once all of them pass, `deploy` publishes that artifact to Cloudflare Workers static assets with Wrangler, at `paths.eigenomar.com` (`wrangler.jsonc`). Cloudflare's own build isn't used, since it can't run Emscripten. `web/public/_headers` sets the content security policy, which allows only the app's own scripts plus `'wasm-unsafe-eval'` for the module, which is built with `-sDYNAMIC_EXECUTION=0` so it needs no `eval`. it also [isolates the page](#the-app), for the clock the searches are timed by, so a file from another site loads only if that site allows it, and the page loads none.

## portability findings

what B1 found about a native C++ build on Windows and Linux, for the ecosystem's conventions:

- **native on Windows:** Visual Studio 2022 Build Tools 17.6 (MSVC 19.36) builds the engine and its tests under `/W4 /WX`, through the Visual Studio generator, which needs no developer prompt. MinGW-w64 GCC 12 (MSYS2) builds the engine under `-Werror` as well, with Ninja.
- **WebAssembly on Windows:** `emsdk` 7.0.1 installs and runs natively. its `emsdk_env` sets `EMSDK`, which the `wasm` preset's toolchain path reads, and Ninja must be on `PATH`, since Visual Studio's generator can't drive Emscripten. `--emit-tsd` works there too, running Emscripten's bundled Node.
- **the drive letter:** CTest and Vitest pass whether the command starts from `c:\` or `C:\`. Vitest needs the alias in `web/vite.config.ts` for it, the fix the ecosystem's conventions on portability describe.
- **lint:** clang-format and clang-tidy from PyPI, run through `uv`, give Windows and Linux the same versions without installing LLVM. clang-tidy on Windows reads MSVC's headers unless the compile database names another compiler.
- **clang-tidy on Windows:** it runs only where a compile database is, so the Windows session checked the format alone, and CI's first run was the first to run clang-tidy. it found `#pragma once` in both headers (`portability-avoid-pragma-once`), now include guards. to run clang-tidy on Windows before pushing, pass `--build` a Ninja build, such as MinGW-w64 GCC's with `-DCMAKE_EXPORT_COMPILE_COMMANDS=ON`.
- **clang-tidy's header filter on Windows:** with a MinGW build's compile database, a header's path mixes slashes, as in `cpp/include\pathfinding/grid.hpp`. so `.clang-tidy`'s `HeaderFilterRegex`, which matched `/` only, skipped every engine header on Windows, and only CI checked them. since M7 it matches either slash, and M7's Windows run found that way what CI would have rejected.
- **Linux:** CI covers it, on `ubuntu-26.04`: GCC 15.2 and Clang 21.1, Clang with the sanitizers, and the WebAssembly build with `emsdk` 7.0.1, which needed nothing Linux-specific.
