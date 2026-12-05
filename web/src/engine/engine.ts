// The typed adapter over the WebAssembly engine: it loads the module, checks and converts
// what the app passes in, and turns the engine's status codes into typed errors. Nothing
// else in the app imports the generated module. docs/architecture.md, under "the boundary",
// states the interface.
import createPathfindingModule, {
  type EngineStatus,
  type GridReply,
  type MainModule,
  type SearchReply,
} from './wasm/pathfinding.js';

export type { EventKind } from './trace';
export { eventCell, eventKind } from './trace';

export type Algorithm = 'bfs' | 'dijkstra' | 'a_star';
export type Movement = 'four_way' | 'eight_way';
export type Heuristic = 'manhattan' | 'octile';
export type Outcome = 'found' | 'unreachable' | 'cancelled';

export const algorithms: readonly Algorithm[] = ['bfs', 'dijkstra', 'a_star'];
export const movements: readonly Movement[] = ['four_way', 'eight_way'];
export const heuristics: readonly Heuristic[] = ['manhattan', 'octile'];

export type EngineErrorCode =
  /** the module failed to download, compile or start */
  | 'load_failed'
  /** an argument isn't of the type, or a whole number in the range, the adapter takes */
  | 'invalid_input'
  /** the engine answered in a way the adapter doesn't expect */
  | 'unexpected'
  /** the engine rejected the input, as its status names: invalid_size, invalid_weight and so on */
  | Exclude<EngineStatus, 'ok'>;

export class EngineError extends Error {
  readonly code: EngineErrorCode;
  /** for map text, the column and row where the error was found */
  readonly at: Cell | undefined;

  constructor(code: EngineErrorCode, message: string, options?: { cause?: unknown; at?: Cell }) {
    super(message, options);
    this.name = 'EngineError';
    this.code = code;
    this.at = options?.at;
  }
}

/** a frame of cells, row by row: `cells[y * width + x]`, 1 where a band lies and 0 elsewhere. */
export interface Frame {
  readonly width: number;
  readonly height: number;
  readonly cells: Uint8Array;
}

/** x runs right and y down, from (0, 0) at the top left. */
export interface Cell {
  readonly x: number;
  readonly y: number;
}

/**
 * a grid, as the engine searches it: its cells row by row, `cells[y * width + x]`, 0 for a wall
 * and the terrain weight, 1 to `maxWeight`, otherwise. the start and the goal are open cells.
 */
export interface GridMap {
  readonly width: number;
  readonly height: number;
  readonly start: Cell;
  readonly goal: Cell;
  readonly cells: Uint8Array;
}

export interface Generation {
  readonly width: number;
  readonly height: number;
  /** a whole number from 0 to 2^64 - 1: the same seed gives the same map */
  readonly seed: number | bigint;
  /** each cell's chance, in percent, of being a wall */
  readonly wallPercent: number;
  /** each open cell's chance, in percent, of weighted terrain, at most 100 - wallPercent */
  readonly weightedPercent: number;
}

export interface SearchOptions {
  readonly algorithm: Algorithm;
  readonly movement: Movement;
  /** A*'s alone. by default the admissible one for the movement */
  readonly heuristic?: Heuristic;
  /** a whole number: the run stops, as cancelled, before it expands more cells. 0, the default, is none */
  readonly expansionLimit?: number;
}

export interface SearchRun {
  readonly outcome: Outcome;
  /** the path's step costs summed, a straight step on weight 1 costing 1000 */
  readonly pathCost: number;
  /** the path's steps, one fewer than its cells */
  readonly pathLength: number;
  /** the cells taken off the frontier and settled, the goal included */
  readonly expanded: number;
  /** the engine's own time for the search, its trace's recording included, apart from any drawing */
  readonly computeTimeMs: number;
  /** the path's cells' indices, `y * width + x`, from the start to the goal, or empty */
  readonly path: Uint32Array;
  /** the run's events in order: read each with eventKind and eventCell */
  readonly trace: Uint32Array;
}

export interface Engine {
  /** the engine's version, from CMakeLists.txt */
  readonly version: string;
  /** the largest width or height the engine accepts */
  readonly maxSide: number;
  /** the heaviest terrain weight */
  readonly maxWeight: number;
  /** the bootstrap's probe: diagonal bands, moved one cell per step of `phase`. */
  bands(width: number, height: number, phase: number): Frame;
  /** a grid from map text: `.` weight 1, `2` to `9` heavier, `#` a wall, `S`, `G`, `*` both */
  parseMap(text: string): GridMap;
  /** a seeded map, the start at the top left and the goal at the bottom right */
  generateMap(generation: Generation): GridMap;
  /** searches `grid` from its start to its goal, and hands over the run with its trace */
  search(grid: GridMap, options: SearchOptions): SearchRun;
  /** whether the heuristic never overestimates under the movement, so A* finds the minimum */
  isAdmissible(heuristic: Heuristic, movement: Movement): boolean;
  /** the tightest admissible heuristic for the movement */
  defaultHeuristic(movement: Movement): Heuristic;
}

export type ModuleFactory = () => Promise<MainModule>;

export async function loadEngine(
  factory: ModuleFactory = () => createPathfindingModule(),
): Promise<Engine> {
  let module: MainModule;
  try {
    module = await factory();
  } catch (cause) {
    throw new EngineError('load_failed', 'the WebAssembly engine failed to load', { cause });
  }
  return wrap(module);
}

const maxUint32 = 2 ** 32 - 1;
const maxSeed = 2n ** 64n - 1n;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function checkWhole(name: string, value: unknown, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new EngineError(
      'invalid_input',
      `${name} must be a whole number from ${min} to ${max}, not ${String(value)}`,
    );
  }
  return value;
}

function checkOneOf<T extends string>(name: string, value: unknown, allowed: readonly T[]): T {
  if (!allowed.includes(value as T)) {
    throw new EngineError(
      'invalid_input',
      `${name} must be one of ${allowed.join(', ')}, not ${String(value)}`,
    );
  }
  return value as T;
}

// a coordinate the engine can take: any 32-bit whole number, so one outside the grid comes back
// as the engine's out_of_bounds rather than wrapping.
function checkCell(name: string, value: unknown): Cell {
  if (!isRecord(value)) {
    throw new EngineError('invalid_input', `${name} must be a cell with an x and a y`);
  }
  return {
    x: checkWhole(`${name}.x`, value['x'], -(2 ** 31), 2 ** 31 - 1),
    y: checkWhole(`${name}.y`, value['y'], -(2 ** 31), 2 ** 31 - 1),
  };
}

function checkSeed(value: unknown): bigint {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) {
    return BigInt(value);
  }
  if (typeof value === 'bigint' && value >= 0n && value <= maxSeed) {
    return value;
  }
  throw new EngineError(
    'invalid_input',
    `seed must be a whole number from 0 to 2^64 - 1, not ${String(value)}`,
  );
}

function wrap(module: MainModule): Engine {
  const version = module.engineVersion();
  const maxSide = module.maxSide;
  const maxWeight = module.maxWeight;
  const traceBatchSize = module.traceBatchSize;
  // the longest map text the largest grid can need: each row and its CRLF.
  const maxMapText = (maxSide + 2) * maxSide;

  function checkSide(name: string, value: number): void {
    if (!Number.isInteger(value)) {
      throw new EngineError('invalid_input', `${name} must be a whole number, not ${value}`);
    }
    if (value < 1 || value > maxSide) {
      throw new EngineError('invalid_size', `${name} must be from 1 to ${maxSide}, not ${value}`);
    }
  }

  // runs one call into the module: anything it throws is the engine failing, not the input.
  function call<T>(what: string, run: () => T): T {
    try {
      return run();
    } catch (cause) {
      throw new EngineError('unexpected', `the engine failed while ${what}`, { cause });
    }
  }

  function rejectStatus(status: EngineStatus, what: string, at?: Cell): void {
    if (status === 'ok') {
      return;
    }
    const known: readonly string[] = Object.keys(module.EngineStatus);
    if (!known.includes(status)) {
      throw new EngineError('unexpected', `the engine answered with status ${String(status)}`);
    }
    const where = at === undefined ? '' : ` at column ${at.x + 1}, row ${at.y + 1}`;
    throw new EngineError(status, `the engine rejected ${what}: ${status}${where}`, { at });
  }

  function toGrid(reply: GridReply): GridMap {
    const cells: unknown = reply.cells;
    const { width, height } = reply.extent;
    if (!(cells instanceof Uint8Array) || cells.length !== width * height) {
      throw new EngineError('unexpected', 'the engine returned a grid of the wrong size');
    }
    return { width, height, start: { ...reply.start }, goal: { ...reply.goal }, cells };
  }

  // the trace, read in batches of at most traceBatchSize events into one array the app owns.
  function readTrace(length: number): Uint32Array {
    const events = new Uint32Array(length);
    for (let offset = 0; offset < length; offset += traceBatchSize) {
      const batch: unknown = call('reading the trace', () => module.traceBatch(offset));
      const expected = Math.min(traceBatchSize, length - offset);
      if (!(batch instanceof Uint32Array) || batch.length !== expected) {
        throw new EngineError('unexpected', 'the engine returned a trace batch of the wrong size');
      }
      events.set(batch, offset);
    }
    return events;
  }

  return {
    version,
    maxSide,
    maxWeight,

    bands(width, height, phase) {
      checkSide('width', width);
      checkSide('height', height);
      if (!Number.isSafeInteger(phase) || phase < 0) {
        throw new EngineError('invalid_input', `phase must be a whole number from 0, not ${phase}`);
      }
      // the engine takes a 32-bit phase, and its pattern repeats long before that wraps.
      const phase32 = phase % 2 ** 32;

      const result = call('computing a frame', () => module.bands(width, height, phase32));
      switch (result.status) {
        case module.Status.ok:
          break;
        case module.Status.invalid_size:
          throw new EngineError('invalid_size', `the engine rejected a ${width} x ${height} frame`);
        default:
          throw new EngineError(
            'unexpected',
            `the engine answered with status ${result.status.value}`,
          );
      }
      const cells: unknown = result.cells;
      if (!(cells instanceof Uint8Array) || cells.length !== width * height) {
        throw new EngineError('unexpected', 'the engine returned a frame of the wrong size');
      }
      return { width, height, cells };
    },

    parseMap(text) {
      if (typeof text !== 'string') {
        throw new EngineError('invalid_input', 'map text must be a string');
      }
      // longer than any map the engine takes, so it isn't copied in to be rejected there.
      if (text.length > maxMapText) {
        throw new EngineError(
          'invalid_size',
          `map text must be at most ${maxMapText} characters, not ${text.length}`,
        );
      }
      const reply = call('reading map text', () => module.parseMap(text));
      rejectStatus(reply.status, 'the map text', reply.at);
      return toGrid(reply);
    },

    generateMap(generation) {
      if (!isRecord(generation)) {
        throw new EngineError('invalid_input', 'a generation must be an object');
      }
      const width = checkWhole('width', generation.width, -(2 ** 31), 2 ** 31 - 1);
      const height = checkWhole('height', generation.height, -(2 ** 31), 2 ** 31 - 1);
      const seed = checkSeed(generation.seed);
      const walls = checkWhole('wallPercent', generation.wallPercent, -(2 ** 31), 2 ** 31 - 1);
      const weighted = checkWhole(
        'weightedPercent',
        generation.weightedPercent,
        -(2 ** 31),
        2 ** 31 - 1,
      );
      const reply = call('generating a map', () =>
        module.generateMap({ width, height }, seed, walls, weighted),
      );
      rejectStatus(reply.status, `the ${width} x ${height} map's generation`);
      return toGrid(reply);
    },

    search(grid, options) {
      if (!isRecord(grid)) {
        throw new EngineError('invalid_input', 'the grid must be an object');
      }
      if (!isRecord(options)) {
        throw new EngineError('invalid_input', 'the search options must be an object');
      }
      const width = checkWhole('width', grid.width, -(2 ** 31), 2 ** 31 - 1);
      const height = checkWhole('height', grid.height, -(2 ** 31), 2 ** 31 - 1);
      const start = checkCell('start', grid.start);
      const goal = checkCell('goal', grid.goal);
      if (!(grid.cells instanceof Uint8Array)) {
        throw new EngineError('invalid_input', 'the grid cells must be a Uint8Array');
      }
      const algorithm = checkOneOf('algorithm', options.algorithm, algorithms);
      const movement = checkOneOf('movement', options.movement, movements);
      const heuristic =
        options.heuristic === undefined
          ? call('choosing a heuristic', () => module.defaultHeuristic(movement))
          : checkOneOf('heuristic', options.heuristic, heuristics);
      const limit = checkWhole('expansionLimit', options.expansionLimit ?? 0, 0, maxUint32);
      const cells = grid.cells;

      const reply: SearchReply = call('searching', () =>
        module.search({ width, height }, cells, start, goal, algorithm, movement, heuristic, limit),
      );
      rejectStatus(reply.status, `the ${width} x ${height} grid`);
      const path: unknown = reply.path;
      if (
        !(path instanceof Uint32Array) ||
        path.length !== (reply.outcome === 'found' ? reply.pathLength + 1 : 0)
      ) {
        throw new EngineError('unexpected', 'the engine returned a path of the wrong length');
      }
      return {
        outcome: reply.outcome,
        pathCost: reply.pathCost,
        pathLength: reply.pathLength,
        expanded: reply.expanded,
        computeTimeMs: reply.computeTimeMs,
        path,
        trace: readTrace(reply.traceLength),
      };
    },

    isAdmissible(heuristic, movement) {
      const h = checkOneOf('heuristic', heuristic, heuristics);
      const m = checkOneOf('movement', movement, movements);
      return call('checking a heuristic', () => module.isAdmissible(h, m));
    },

    defaultHeuristic(movement) {
      const m = checkOneOf('movement', movement, movements);
      return call('choosing a heuristic', () => module.defaultHeuristic(m));
    },
  };
}
