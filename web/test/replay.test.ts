// The replay over the engine's own traces: what it shows must be what the run did.
import { beforeAll, describe, expect, it } from 'vitest';

import { algorithms, loadEngine, movements, type Engine } from '../src/engine/engine';
import { frontier, Replay, untouched, visited } from '../src/simulation/replay';
import { loadMap } from './fixtures';

const count = (cells: Uint8Array, state: number) => cells.filter((cell) => cell === state).length;

describe('the replay', () => {
  let engine: Engine;

  beforeAll(async () => {
    engine = await loadEngine();
  });

  it('starts with the start alone on the frontier', () => {
    const map = loadMap(engine, 'walls');
    const run = engine.search(map, { algorithm: 'bfs', movement: 'four_way' });
    const replay = new Replay(run.trace, map.cells.length);
    const cells = replay.cellsAt(0);
    expect(cells[0]).toBe(frontier);
    expect(count(cells, untouched)).toBe(map.cells.length - 1);
    expect(replay.frontierSize(0)).toBe(1);
    expect(replay.currentCell(0)).toBeNull();
    // the first step settles the start and opens its two neighbors.
    expect(Array.from(replay.cellsAt(1).subarray(0, 3))).toEqual([visited, frontier, untouched]);
    expect(replay.currentCell(1)).toBe(0);
    expect(replay.frontierSize(1)).toBe(2);
  });

  it('counts the frontier and the visited cells right at every step, on every kind of run', () => {
    for (const name of ['weighted', 'blocked', 'no_path', 'start_is_goal', 'tiny']) {
      const map = loadMap(engine, name);
      for (const movement of movements) {
        for (const algorithm of algorithms) {
          const run = engine.search(map, { algorithm, movement });
          const replay = new Replay(run.trace, map.cells.length);
          expect(replay.steps).toBe(run.expanded);
          for (let step = 0; step <= replay.steps; step += 1) {
            const cells = replay.cellsAt(step);
            expect(count(cells, visited)).toBe(step);
            expect(count(cells, frontier)).toBe(replay.frontierSize(step));
          }
          if (run.outcome === 'found') {
            expect(replay.currentCell(replay.steps)).toBe(run.path[run.path.length - 1]);
          }
        }
      }
    }
  });

  it('shows the same cells at a step whichever way it got there', () => {
    const map = loadMap(engine, 'weighted');
    const run = engine.search(map, { algorithm: 'a_star', movement: 'eight_way' });
    const forwards = new Replay(run.trace, map.cells.length);
    const jumping = new Replay(run.trace, map.cells.length);
    for (const step of [9, 3, 10, 0, run.expanded, 5]) {
      const want = new Replay(run.trace, map.cells.length).cellsAt(step).slice();
      expect(jumping.cellsAt(step)).toEqual(want);
    }
    for (let step = 0; step <= 5; step += 1) {
      forwards.cellsAt(step);
    }
    expect(forwards.cellsAt(5)).toEqual(jumping.cellsAt(5));
  });

  it('keeps to the run for a step outside it', () => {
    const map = loadMap(engine, 'tiny');
    const run = engine.search(map, { algorithm: 'bfs', movement: 'four_way' });
    const replay = new Replay(run.trace, map.cells.length);
    expect(replay.cellsAt(99).slice()).toEqual(replay.cellsAt(replay.steps).slice());
    expect(replay.frontierSize(-1)).toBe(1);
  });
});
