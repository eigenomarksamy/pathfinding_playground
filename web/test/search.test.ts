// The WebAssembly build against the native tests' fixtures: every run in cpp/tests/fixtures/runs.txt,
// with its trace, through the adapter, so the two builds pass the same correctness fixtures.
import { beforeAll, describe, expect, it } from 'vitest';

import { eventCell, eventKind, loadEngine, type Engine, type GridMap } from '../src/engine/engine';
import { expectedRuns, loadMap, traceFingerprint } from './fixtures';

describe('the fixtures', () => {
  it('fingerprint traces as the engine does', () => {
    // the values the native tests pin in TraceFingerprint.IsPinned.
    expect(traceFingerprint(new Uint32Array([]))).toBe('cbf29ce484222325');
    expect(traceFingerprint(new Uint32Array([0x00000000, 0x01000000]))).toBe('a8c7f732281a3812');
    expect(traceFingerprint(new Uint32Array([0x0000ffff, 0x0100ffff]))).toBe('d4bbd78da62ccb3e');
  });

  it('hold every run on every canonical map', () => {
    // three algorithms, A* with both heuristics, under both movements, on eight maps.
    expect(expectedRuns()).toHaveLength(4 * 2 * 8);
  });
});

describe('the WebAssembly build on the canonical maps', () => {
  let engine: Engine;
  const maps = new Map<string, GridMap>();

  beforeAll(async () => {
    engine = await loadEngine();
    for (const run of expectedRuns()) {
      if (!maps.has(run.map)) {
        maps.set(run.map, loadMap(engine, run.map));
      }
    }
  });

  it.each(
    expectedRuns().map((run) => ({
      ...run,
      name: `${run.map} ${run.algorithm} ${run.movement} ${run.heuristic}`,
    })),
  )('$name', (want) => {
    const grid = maps.get(want.map);
    expect(grid).toBeDefined();
    if (grid === undefined) {
      return;
    }
    const run = engine.search(grid, {
      algorithm: want.algorithm,
      movement: want.movement,
      heuristic: want.heuristic,
    });
    expect(run.outcome).toBe(want.outcome);
    expect(run.pathCost).toBe(want.cost);
    expect(run.pathLength).toBe(want.length);
    expect(run.expanded).toBe(want.expanded);
    expect(run.trace).toHaveLength(want.events);
    expect(traceFingerprint(run.trace)).toBe(want.trace);

    // the path runs from the start to the goal, and the trace expands as many cells as the run.
    if (run.outcome === 'found') {
      expect(run.path[0]).toBe(grid.start.y * grid.width + grid.start.x);
      expect(run.path[run.path.length - 1]).toBe(grid.goal.y * grid.width + grid.goal.x);
    } else {
      expect(run.path).toHaveLength(0);
    }
    const expansions = Array.from(run.trace).filter((event) => eventKind(event) === 'expanded');
    expect(expansions).toHaveLength(run.expanded);
    expect(eventCell(run.trace[0] ?? -1)).toBe(grid.start.y * grid.width + grid.start.x);
  });
});
