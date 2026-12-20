// The app's state and every change to it, apart from React, so the tests drive it over the real
// engine. A map, a movement and a limit give three runs, one for each algorithm, so their
// metrics always compare, and the chosen algorithm's run is the one replayed.
import {
  algorithms,
  EngineError,
  type Algorithm,
  type Engine,
  type GridMap,
  type Movement,
  type SearchRun,
} from '../engine/engine';
import { findPreset, presets, type PresetId } from '../map/presets';
import { Replay } from './replay';

export type Runs = Readonly<Record<Algorithm, SearchRun>>;

export interface LabState {
  readonly map: GridMap;
  /** the preset the map is, or null once it is edited */
  readonly preset: PresetId | null;
  readonly algorithm: Algorithm;
  readonly movement: Movement;
  /** the cells a run may expand before it is cancelled, or 0 for no limit */
  readonly expansionLimit: number;
  readonly runs: Runs;
  readonly replay: Replay;
  /** the replay's step, from 0 to `replay.steps` */
  readonly step: number;
  readonly playing: boolean;
  /** why the last change was refused, or null */
  readonly error: string | null;
}

export interface Lab {
  getState(): LabState;
  subscribe(listener: () => void): () => void;
  loadPreset(id: PresetId): void;
  /** edits the map. one that changes nothing is ignored */
  edit(change: (map: GridMap) => GridMap): void;
  setAlgorithm(algorithm: Algorithm): void;
  setMovement(movement: Movement): void;
  setExpansionLimit(limit: number): void;
  /** plays or pauses, and plays again from the start once the run is over */
  togglePlaying(): void;
  /** pauses, and takes one step */
  stepOnce(): void;
  /** goes back to the start, still playing or still paused */
  restart(): void;
  /** goes to the end of the run */
  finish(): void;
  /** takes the steps the clock says are due */
  advance(steps: number): void;
}

function message(error: unknown): string {
  return error instanceof EngineError ? error.message : 'the engine failed';
}

/** `animate` plays the first run from its start. otherwise it is shown whole, and nothing moves. */
export function createLab(engine: Engine, { animate }: { readonly animate: boolean }): Lab {
  type Problem = Pick<LabState, 'map' | 'movement' | 'expansionLimit'>;

  function runAll({ map, movement, expansionLimit }: Problem): Runs {
    const run = (algorithm: Algorithm) =>
      engine.search(map, { algorithm, movement, expansionLimit });
    return Object.fromEntries(algorithms.map((name) => [name, run(name)])) as unknown as Runs;
  }

  const replayOf = (map: GridMap, run: SearchRun) => new Replay(run.trace, map.cells.length);

  function first(): LabState {
    const { id } = presets[0];
    const problem = {
      map: findPreset(id).load(engine),
      movement: 'four_way',
      expansionLimit: 0,
    } as const;
    // the module compiles each function at its first call, which would count in the first run's
    // time, so the first runs are done twice and only the second kept.
    runAll(problem);
    const runs = runAll(problem);
    const replay = replayOf(problem.map, runs.a_star);
    return {
      ...problem,
      preset: id,
      algorithm: 'a_star',
      runs,
      replay,
      step: animate ? 0 : replay.steps,
      playing: animate,
      error: null,
    };
  }

  let state = first();
  const listeners = new Set<() => void>();

  function set(change: Partial<LabState>): void {
    state = { ...state, error: null, ...change };
    for (const listener of listeners) {
      listener();
    }
  }

  // a new run to replay. one that was shown to its end is followed by the new one's end, so a
  // change shows its result at once, and otherwise the new run starts over.
  function show(change: Partial<LabState>, pause = false): void {
    const next = { ...state, ...change };
    const replay = replayOf(next.map, next.runs[next.algorithm]);
    const over = state.step >= state.replay.steps;
    set({
      ...change,
      replay,
      step: over ? replay.steps : 0,
      playing: state.playing && !over && !pause,
    });
  }

  // a change to what is searched. if the engine refuses it, the state stays as it was.
  function search(change: Partial<LabState>, pause = false): void {
    let runs: Runs;
    try {
      runs = runAll({ ...state, ...change });
    } catch (error) {
      set({ error: message(error), playing: false });
      return;
    }
    show({ ...change, runs }, pause);
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    loadPreset(id) {
      search({ map: findPreset(id).load(engine), preset: id });
    },
    edit(change) {
      const map = change(state.map);
      if (map !== state.map) {
        search({ map, preset: null }, true);
      }
    },
    setAlgorithm(algorithm) {
      if (algorithm !== state.algorithm) {
        show({ algorithm });
      }
    },
    setMovement(movement) {
      if (movement !== state.movement) {
        search({ movement });
      }
    },
    setExpansionLimit(expansionLimit) {
      if (expansionLimit !== state.expansionLimit) {
        search({ expansionLimit });
      }
    },
    togglePlaying() {
      const over = state.step >= state.replay.steps;
      set({ playing: !state.playing, step: over ? 0 : state.step });
    },
    stepOnce() {
      set({ playing: false, step: Math.min(state.step + 1, state.replay.steps) });
    },
    restart() {
      set({ step: 0 });
    },
    finish() {
      set({ playing: false, step: state.replay.steps });
    },
    advance(steps) {
      if (!state.playing || steps <= 0) {
        return;
      }
      const step = Math.min(state.step + steps, state.replay.steps);
      set({ step, playing: step < state.replay.steps });
    },
  };
}
