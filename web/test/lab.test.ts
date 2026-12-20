// The app's state over the real engine: what M10's controls and choices do to it.
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { algorithms, loadEngine, movements, type Engine } from '../src/engine/engine';
import { paint, resizeMap } from '../src/map/edit';
import { findPreset, presets } from '../src/map/presets';
import { createLab, type Lab } from '../src/simulation/lab';

let engine: Engine;
beforeAll(async () => {
  engine = await loadEngine();
});

describe('the presets', () => {
  it.each(presets.map(({ id, name }) => ({ id, name })))('$name plays to its end', ({ id }) => {
    const lab = createLab(engine, { animate: true });
    lab.loadPreset(id);
    const { replay, playing, error } = lab.getState();
    expect(error).toBeNull();
    expect(playing).toBe(true);
    lab.togglePlaying();
    expect(lab.getState().playing).toBe(false);
    lab.advance(5);
    expect(lab.getState().step).toBe(0);
    lab.stepOnce();
    expect(lab.getState().step).toBe(1);
    lab.togglePlaying();
    lab.advance(10);
    expect(lab.getState()).toMatchObject({ step: 11, playing: true });
    lab.advance(replay.steps);
    expect(lab.getState()).toMatchObject({ step: replay.steps, playing: false });
    lab.restart();
    expect(lab.getState().step).toBe(0);
  });

  it('are the same map every time, and the default size but for the large one', () => {
    for (const { id } of presets) {
      const a = findPreset(id).load(engine);
      const b = findPreset(id).load(engine);
      expect(a).toEqual(b);
      expect([a.width, a.height]).toEqual(id === 'large' ? [160, 120] : [40, 30]);
    }
  });

  it('show what they say', () => {
    const runs = (id: Parameters<Lab['loadPreset']>[0], movement: 'four_way' | 'eight_way') => {
      const map = findPreset(id).load(engine);
      return algorithms.map((algorithm) => engine.search(map, { algorithm, movement }));
    };
    for (const movement of movements) {
      const [bfs, dijkstra, aStar] = runs('river', movement);
      // BFS swims, with fewer steps at a higher cost. the others take the bridge.
      expect(bfs?.pathCost).toBeGreaterThan(dijkstra?.pathCost ?? 0);
      expect(bfs?.pathLength).toBeLessThan(dijkstra?.pathLength ?? 0);
      expect(aStar?.pathCost).toBe(dijkstra?.pathCost);
      expect(aStar?.expanded).toBeLessThan(dijkstra?.expanded ?? 0);
      expect(runs('walled-in', movement).map((run) => run.outcome)).toEqual(
        algorithms.map(() => 'unreachable'),
      );
      for (const id of ['rooms', 'open', 'pocket', 'fence', 'scattered', 'large'] as const) {
        expect(runs(id, movement).map((run) => run.outcome)).toEqual(algorithms.map(() => 'found'));
      }
    }
    // the fence's corners can't be cut: the way round is longer than the straight line.
    expect(runs('fence', 'eight_way')[1]?.pathLength).toBeGreaterThan(33 - 5);
  });
});

describe('the lab', () => {
  let lab: Lab;
  beforeEach(() => {
    lab = createLab(engine, { animate: false });
  });

  it('shows the first run whole, and nothing moving, when it should not animate', () => {
    const { step, replay, playing } = lab.getState();
    expect(playing).toBe(false);
    expect(step).toBe(replay.steps);
    expect(createLab(engine, { animate: true }).getState()).toMatchObject({
      step: 0,
      playing: true,
    });
  });

  it('replays the chosen algorithm, and keeps all three runs', () => {
    const { runs } = lab.getState();
    for (const algorithm of algorithms) {
      lab.setAlgorithm(algorithm);
      const state = lab.getState();
      expect(state.runs).toBe(runs);
      expect(state.replay.steps).toBe(runs[algorithm].expanded);
      // shown to its end before, so shown to its end now.
      expect(state.step).toBe(state.replay.steps);
    }
    expect(new Set(algorithms.map((algorithm) => runs[algorithm].expanded)).size).toBe(3);
  });

  it('starts a new choice over, still playing, when the replay was under way', () => {
    lab.togglePlaying();
    expect(lab.getState()).toMatchObject({ playing: true, step: 0 });
    lab.advance(20);
    lab.setMovement('eight_way');
    expect(lab.getState()).toMatchObject({ playing: true, step: 0, movement: 'eight_way' });
    lab.advance(20);
    lab.setAlgorithm('dijkstra');
    expect(lab.getState()).toMatchObject({ playing: true, step: 0 });
  });

  it('searches again after an edit, shown whole if the last run was', () => {
    const before = lab.getState();
    lab.edit((map) => paint(map, [{ x: 19, y: 5 }], 0));
    const after = lab.getState();
    expect(after.preset).toBeNull();
    expect(after.runs.dijkstra.pathCost).toBeGreaterThan(before.runs.dijkstra.pathCost);
    expect(after.step).toBe(after.replay.steps);
  });

  it('pauses at the start when an edit comes mid-replay', () => {
    lab.togglePlaying();
    lab.advance(20);
    lab.edit((map) => paint(map, [{ x: 0, y: 0 }], 0));
    expect(lab.getState()).toMatchObject({ playing: false, step: 0 });
  });

  it('ignores an edit that changes nothing', () => {
    const listener = vi.fn();
    lab.subscribe(listener);
    lab.edit((map) => map);
    expect(listener).not.toHaveBeenCalled();
  });

  it('cancels every run at the expansion limit, and runs whole again without it', () => {
    lab.setExpansionLimit(10);
    const { runs, replay } = lab.getState();
    for (const algorithm of algorithms) {
      expect(runs[algorithm].outcome).toBe('cancelled');
      expect(runs[algorithm].expanded).toBe(10);
    }
    expect(replay.steps).toBe(10);
    lab.setExpansionLimit(0);
    expect(lab.getState().runs.a_star.outcome).toBe('found');
  });

  it('keeps its state and says why when the engine refuses a change', () => {
    const before = lab.getState();
    lab.edit((map) => resizeMap(map, 300, 30));
    const after = lab.getState();
    expect(after.error).toMatch(/invalid_size/);
    expect(after.map).toBe(before.map);
    expect(after.runs).toBe(before.runs);
    lab.stepOnce();
    expect(lab.getState().error).toBeNull();
  });

  it('takes the largest grid', () => {
    lab.edit((map) => resizeMap(map, engine.maxSide, engine.maxSide));
    expect(lab.getState().error).toBeNull();
    expect(lab.getState().map.cells).toHaveLength(256 * 256);
  });

  it('tells its listeners of a change until they leave', () => {
    const listener = vi.fn();
    const leave = lab.subscribe(listener);
    lab.restart();
    leave();
    lab.finish();
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
