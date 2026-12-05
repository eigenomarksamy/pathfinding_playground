// The adapter over the real WebAssembly module, which `npm run wasm` builds, and over fakes
// for the failures the real module can't be made to show.
import { beforeAll, describe, expect, it } from 'vitest';

import {
  EngineError,
  eventCell,
  eventKind,
  loadEngine,
  type Engine,
  type GridMap,
  type ModuleFactory,
} from '../src/engine/engine';

function expectEngineError(run: () => unknown, code: EngineError['code']): void {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(EngineError);
    expect((error as EngineError).code).toBe(code);
    return;
  }
  throw new Error(`expected an EngineError with code ${code}`);
}

describe('the WebAssembly engine', () => {
  let engine: Engine;

  beforeAll(async () => {
    engine = await loadEngine();
  });

  it('reports its version and limit', () => {
    expect(engine.version).toBe('0.1.0');
    expect(engine.maxSide).toBe(256);
  });

  it('returns a whole frame in one call', () => {
    const frame = engine.bands(4, 3, 0);
    expect(frame.width).toBe(4);
    expect(frame.height).toBe(3);
    // lit where (x + y) mod 8 < 3, as the native tests check
    expect(Array.from(frame.cells)).toEqual([1, 1, 1, 0, 1, 1, 0, 0, 1, 0, 0, 0]);
  });

  it('moves the bands one diagonal per step', () => {
    const step0 = engine.bands(8, 1, 0).cells;
    const step1 = engine.bands(8, 1, 1).cells;
    expect(Array.from(step1.subarray(0, 7))).toEqual(Array.from(step0.subarray(1, 8)));
  });

  it('hands over frames the next call does not change', () => {
    const first = engine.bands(8, 8, 0);
    const copy = Array.from(first.cells);
    engine.bands(8, 8, 3);
    expect(Array.from(first.cells)).toEqual(copy);
  });

  it('accepts the largest frame and a phase past 32 bits', () => {
    expect(engine.bands(256, 256, 0).cells).toHaveLength(65536);
    expect(Array.from(engine.bands(8, 1, 2 ** 32 + 1).cells)).toEqual(
      Array.from(engine.bands(8, 1, 1).cells),
    );
  });

  it('rejects sizes out of range as invalid_size', () => {
    expectEngineError(() => engine.bands(0, 4, 0), 'invalid_size');
    expectEngineError(() => engine.bands(4, 257, 0), 'invalid_size');
    expectEngineError(() => engine.bands(-3, 4, 0), 'invalid_size');
  });

  it('rejects arguments that are not whole numbers as invalid_input', () => {
    expectEngineError(() => engine.bands(4.5, 4, 0), 'invalid_input');
    expectEngineError(() => engine.bands(Number.NaN, 4, 0), 'invalid_input');
    expectEngineError(() => engine.bands(4, 4, -1), 'invalid_input');
    expectEngineError(() => engine.bands(4, 4, 0.5), 'invalid_input');
  });
});

describe('the grid interface', () => {
  let engine: Engine;

  beforeAll(async () => {
    engine = await loadEngine();
  });

  it('reads map text into a grid', () => {
    const grid = engine.parseMap('S.#\n.9G\n');
    expect(grid.width).toBe(3);
    expect(grid.height).toBe(2);
    expect(grid.start).toEqual({ x: 0, y: 0 });
    expect(grid.goal).toEqual({ x: 2, y: 1 });
    expect(Array.from(grid.cells)).toEqual([1, 1, 0, 1, 9, 1]);
    expect(engine.maxWeight).toBe(9);
  });

  it('reports a map text error with its code and cell', () => {
    try {
      engine.parseMap('S..\n.x.\n..G\n');
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(EngineError);
      expect((error as EngineError).code).toBe('unknown_symbol');
      expect((error as EngineError).at).toEqual({ x: 1, y: 1 });
    }
    expectEngineError(() => engine.parseMap('S..\n..\n'), 'ragged_rows');
    expectEngineError(() => engine.parseMap('...\n..G\n'), 'missing_start');
    expectEngineError(() => engine.parseMap(''), 'invalid_size');
    expectEngineError(() => engine.parseMap('S'.repeat(70000)), 'invalid_size');
    expectEngineError(() => engine.parseMap(42 as unknown as string), 'invalid_input');
  });

  it('generates the same map from the same seed', () => {
    const generation = { width: 40, height: 30, seed: 7, wallPercent: 25, weightedPercent: 20 };
    const a = engine.generateMap(generation);
    const b = engine.generateMap(generation);
    expect(Array.from(a.cells)).toEqual(Array.from(b.cells));
    expect(a.start).toEqual({ x: 0, y: 0 });
    expect(a.goal).toEqual({ x: 39, y: 29 });
    const other = engine.generateMap({ ...generation, seed: 8 });
    expect(Array.from(other.cells)).not.toEqual(Array.from(a.cells));
    // a bigint seed is the same seed.
    expect(Array.from(engine.generateMap({ ...generation, seed: 7n }).cells)).toEqual(
      Array.from(a.cells),
    );
  });

  it('rejects generations the engine cannot make', () => {
    const generation = { width: 8, height: 8, seed: 1, wallPercent: 10, weightedPercent: 10 };
    expectEngineError(() => engine.generateMap({ ...generation, width: 0 }), 'invalid_size');
    expectEngineError(() => engine.generateMap({ ...generation, height: 300 }), 'invalid_size');
    expectEngineError(
      () => engine.generateMap({ ...generation, wallPercent: 101 }),
      'invalid_option',
    );
    expectEngineError(
      () => engine.generateMap({ ...generation, wallPercent: 60, weightedPercent: 50 }),
      'invalid_option',
    );
    expectEngineError(() => engine.generateMap({ ...generation, seed: -1 }), 'invalid_input');
    expectEngineError(
      () => engine.generateMap({ ...generation, seed: 2n ** 64n }),
      'invalid_input',
    );
    expectEngineError(() => engine.generateMap({ ...generation, seed: 0.5 }), 'invalid_input');
    expectEngineError(() => engine.generateMap({ ...generation, width: 2.5 }), 'invalid_input');
  });
});

describe('the search interface', () => {
  let engine: Engine;
  let walls: GridMap;

  beforeAll(async () => {
    engine = await loadEngine();
    walls = engine.parseMap('S...#....\n....#....\n....#....\n.........\n....#...G\n');
  });

  it('hands over a run with its path and trace', () => {
    const run = engine.search(walls, { algorithm: 'a_star', movement: 'four_way' });
    expect(run.outcome).toBe('found');
    expect(run.pathCost).toBe(12000);
    expect(run.pathLength).toBe(12);
    expect(run.path).toHaveLength(13);
    expect(run.path[0]).toBe(0);
    expect(run.path[12]).toBe(4 * 9 + 8);
    expect(run.computeTimeMs).toBeGreaterThanOrEqual(0);
    expect(eventKind(run.trace[0] ?? -1)).toBe('opened');
    expect(eventKind(run.trace[run.trace.length - 1] ?? -1)).toBe('expanded');
    expect(eventCell(run.trace[run.trace.length - 1] ?? -1)).toBe(4 * 9 + 8);
  });

  it('defaults the heuristic to the admissible one for the movement', () => {
    expect(engine.defaultHeuristic('four_way')).toBe('manhattan');
    expect(engine.defaultHeuristic('eight_way')).toBe('octile');
    expect(engine.isAdmissible('manhattan', 'eight_way')).toBe(false);
    expect(engine.isAdmissible('octile', 'eight_way')).toBe(true);
    const chosen = engine.search(walls, { algorithm: 'a_star', movement: 'eight_way' });
    const octile = engine.search(walls, {
      algorithm: 'a_star',
      movement: 'eight_way',
      heuristic: 'octile',
    });
    expect(Array.from(chosen.trace)).toEqual(Array.from(octile.trace));
  });

  it('gives the same trace for the same seed, input and algorithm', () => {
    const generation = { width: 40, height: 30, seed: 11, wallPercent: 25, weightedPercent: 20 };
    for (const algorithm of ['bfs', 'dijkstra', 'a_star'] as const) {
      const first = engine.search(engine.generateMap(generation), {
        algorithm,
        movement: 'eight_way',
      });
      const second = engine.search(engine.generateMap(generation), {
        algorithm,
        movement: 'eight_way',
      });
      expect(Array.from(first.trace)).toEqual(Array.from(second.trace));
      expect(Array.from(first.path)).toEqual(Array.from(second.path));
    }
  });

  it('reads a long trace in bounded batches into one array', () => {
    const large = engine.generateMap({
      width: 256,
      height: 256,
      seed: 20261128,
      wallPercent: 25,
      weightedPercent: 15,
    });
    const run = engine.search(large, { algorithm: 'dijkstra', movement: 'eight_way' });
    // more events than six batches of 16384 hold, so it took seven calls.
    expect(run.trace).toHaveLength(101153);
    // and the next search replaces the module's trace without touching this one.
    const copy = run.trace.slice();
    engine.search(walls, { algorithm: 'bfs', movement: 'four_way' });
    expect(run.trace).toEqual(copy);
  });

  it('stops a run at its expansion limit as cancelled', () => {
    const run = engine.search(walls, {
      algorithm: 'dijkstra',
      movement: 'four_way',
      expansionLimit: 10,
    });
    expect(run.outcome).toBe('cancelled');
    expect(run.expanded).toBe(10);
    expect(run.path).toHaveLength(0);
    expect(Array.from(run.trace).filter((e) => eventKind(e) === 'expanded')).toHaveLength(10);
    const whole = engine.search(walls, { algorithm: 'dijkstra', movement: 'four_way' });
    expect(Array.from(whole.trace.subarray(0, run.trace.length))).toEqual(Array.from(run.trace));
  });

  it('turns invalid grids from the app into typed errors', () => {
    const options = { algorithm: 'bfs', movement: 'four_way' } as const;
    const withCells = (cells: number[]) => ({ ...walls, cells: Uint8Array.from(cells) });
    expectEngineError(() => engine.search({ ...walls, width: 0 }, options), 'invalid_size');
    expectEngineError(() => engine.search({ ...walls, width: 1000 }, options), 'invalid_size');
    expectEngineError(() => engine.search(withCells([1, 1, 1]), options), 'wrong_cell_count');
    const heavy = Array.from(walls.cells);
    heavy[5] = 10;
    expectEngineError(() => engine.search(withCells(heavy), options), 'invalid_weight');
    expectEngineError(
      () => engine.search({ ...walls, goal: { x: 9, y: 4 } }, options),
      'out_of_bounds',
    );
    expectEngineError(() => engine.search({ ...walls, start: { x: 4, y: 0 } }, options), 'on_wall');
  });

  it('turns arguments of the wrong type into invalid_input', () => {
    const options = { algorithm: 'bfs', movement: 'four_way' } as const;
    const bad = (value: unknown) => value as never;
    expectEngineError(() => engine.search(bad(null), options), 'invalid_input');
    expectEngineError(() => engine.search(walls, bad(undefined)), 'invalid_input');
    expectEngineError(
      () => engine.search({ ...walls, cells: bad([1, 1]) }, options),
      'invalid_input',
    );
    expectEngineError(() => engine.search({ ...walls, width: 4.5 }, options), 'invalid_input');
    expectEngineError(
      () => engine.search({ ...walls, start: bad({ x: 0 }) }, options),
      'invalid_input',
    );
    expectEngineError(
      () => engine.search({ ...walls, goal: { x: 2 ** 40, y: 0 } }, options),
      'invalid_input',
    );
    expectEngineError(
      () => engine.search(walls, { ...options, algorithm: bad('dfs') }),
      'invalid_input',
    );
    expectEngineError(
      () => engine.search(walls, { ...options, movement: bad(4) }),
      'invalid_input',
    );
    expectEngineError(
      () => engine.search(walls, { ...options, heuristic: bad('euclid') }),
      'invalid_input',
    );
    expectEngineError(
      () => engine.search(walls, { ...options, expansionLimit: -1 }),
      'invalid_input',
    );
    expectEngineError(
      () => engine.search(walls, { ...options, expansionLimit: 1.5 }),
      'invalid_input',
    );
    expectEngineError(() => engine.isAdmissible(bad('euclid'), 'four_way'), 'invalid_input');
  });
});

describe('the adapter', () => {
  it('reports a module that fails to start as load_failed', async () => {
    const failing: ModuleFactory = () => Promise.reject(new Error('no WebAssembly here'));
    await expect(loadEngine(failing)).rejects.toMatchObject({
      name: 'EngineError',
      code: 'load_failed',
    });
  });

  it('reports a module that throws or answers oddly as unexpected', async () => {
    const real = await loadEngine();
    const Status = { ok: { value: 0 }, invalid_size: { value: 1 }, buffer_too_small: { value: 2 } };
    const fake = (bands: () => unknown) =>
      (() =>
        Promise.resolve({
          Status,
          maxSide: real.maxSide,
          engineVersion: () => real.version,
          bands,
        })) as unknown as ModuleFactory;

    const throwing = await loadEngine(
      fake(() => {
        throw new Error('abort');
      }),
    );
    expectEngineError(() => throwing.bands(4, 4, 0), 'unexpected');

    const otherStatus = await loadEngine(
      fake(() => ({ status: Status.buffer_too_small, cells: null })),
    );
    expectEngineError(() => otherStatus.bands(4, 4, 0), 'unexpected');

    const wrongSize = await loadEngine(
      fake(() => ({ status: Status.ok, cells: new Uint8Array(3) })),
    );
    expectEngineError(() => wrongSize.bands(4, 4, 0), 'unexpected');
  });

  it('reports a search the module answers oddly as unexpected', async () => {
    const real = await loadEngine();
    const grid = real.parseMap('S.G\n');
    const options = { algorithm: 'bfs', movement: 'four_way' } as const;
    const found = {
      status: 'ok',
      outcome: 'found',
      pathCost: 2000,
      pathLength: 2,
      expanded: 3,
      computeTimeMs: 0,
      path: Uint32Array.from([0, 1, 2]),
      traceLength: 6,
    };
    const fake = (search: () => unknown, traceBatch: (offset: number) => unknown) =>
      (() =>
        Promise.resolve({
          EngineStatus: { ok: 'ok', invalid_size: 'invalid_size' },
          maxSide: real.maxSide,
          maxWeight: real.maxWeight,
          traceBatchSize: 4,
          engineVersion: () => real.version,
          defaultHeuristic: () => 'manhattan',
          search,
          traceBatch,
        })) as unknown as ModuleFactory;
    const batches = (offset: number) => new Uint32Array(Math.min(4, 6 - offset));

    // a well-formed answer, read in two batches of at most four events.
    const fine = await loadEngine(fake(() => found, batches));
    expect(fine.search(grid, options).trace).toHaveLength(6);

    const throwing = await loadEngine(
      fake(() => {
        throw new Error('abort');
      }, batches),
    );
    expectEngineError(() => throwing.search(grid, options), 'unexpected');

    const unknownStatus = await loadEngine(fake(() => ({ ...found, status: 'bogus' }), batches));
    expectEngineError(() => unknownStatus.search(grid, options), 'unexpected');

    const shortPath = await loadEngine(
      fake(() => ({ ...found, path: new Uint32Array(2) }), batches),
    );
    expectEngineError(() => shortPath.search(grid, options), 'unexpected');

    const shortBatch = await loadEngine(
      fake(
        () => found,
        () => new Uint32Array(1),
      ),
    );
    expectEngineError(() => shortBatch.search(grid, options), 'unexpected');

    const notTyped = await loadEngine(
      fake(
        () => found,
        () => [0, 0, 0, 0],
      ),
    );
    expectEngineError(() => notTyped.search(grid, options), 'unexpected');
  });
});
