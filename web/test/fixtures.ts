// The native tests' fixtures, read from cpp/tests/fixtures/ as text at build time, so the
// WebAssembly build passes the same ones and no copy can drift from them.
import type {
  Algorithm,
  Engine,
  GridMap,
  Heuristic,
  Movement,
  Outcome,
} from '../src/engine/engine';

const mapFiles = import.meta.glob<string>('../../cpp/tests/fixtures/maps/*.txt', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const runsFile = import.meta.glob<string>('../../cpp/tests/fixtures/runs.txt', {
  query: '?raw',
  import: 'default',
  eager: true,
});

/** the large map, as cpp/tests/fixtures.hpp generates it. */
export const largeMap = {
  width: 256,
  height: 256,
  seed: 20261128,
  wallPercent: 25,
  weightedPercent: 15,
} as const;

/** the text of a canonical map's file. */
export function mapText(name: string): string {
  const text = mapFiles[`../../cpp/tests/fixtures/maps/${name}.txt`];
  if (text === undefined) {
    throw new Error(`no canonical map named ${name}`);
  }
  return text;
}

/** a canonical map by name, "large" being generated. */
export function loadMap(engine: Engine, name: string): GridMap {
  return name === 'large' ? engine.generateMap(largeMap) : engine.parseMap(mapText(name));
}

export interface ExpectedRun {
  readonly map: string;
  readonly algorithm: Algorithm;
  readonly movement: Movement;
  readonly heuristic: Heuristic;
  readonly outcome: Outcome;
  readonly cost: number;
  readonly length: number;
  readonly expanded: number;
  readonly events: number;
  /** the trace's fingerprint, 16 hex digits */
  readonly trace: string;
}

/** every run in runs.txt, which says where its values come from. */
export function expectedRuns(): ExpectedRun[] {
  const text = Object.values(runsFile)[0];
  if (text === undefined) {
    throw new Error('cpp/tests/fixtures/runs.txt is missing');
  }
  return text
    .split(/\r?\n/)
    .filter((line) => line !== '' && !line.startsWith('#'))
    .map((line) => {
      const fields = line.split(/ +/);
      if (fields.length !== 10) {
        throw new Error(`runs.txt: a line without 10 fields: ${line}`);
      }
      const [map, algorithm, movement, heuristic, outcome, cost, length, expanded, events, trace] =
        fields as [string, ...string[]];
      return {
        map,
        algorithm: algorithm as Algorithm,
        movement: movement as Movement,
        heuristic: heuristic as Heuristic,
        outcome: outcome as Outcome,
        cost: Number(cost),
        length: Number(length),
        expanded: Number(expanded),
        events: Number(events),
        trace: trace ?? '',
      };
    });
}

/**
 * a trace's fingerprint as the engine's tests compute it: 64-bit FNV-1a over each event's four
 * little-endian bytes, in two 32-bit halves, as 16 hex digits.
 */
export function traceFingerprint(events: Uint32Array): string {
  // the offset basis, 0xcbf29ce484222325, and the prime, 2^40 + 0x1b3.
  let hi = 0xcbf29ce4;
  let lo = 0x84222325;
  for (const event of events) {
    for (let shift = 0; shift < 32; shift += 8) {
      lo = (lo ^ ((event >>> shift) & 0xff)) >>> 0;
      // (hi, lo) * (2^40 + 0x1b3), modulo 2^64.
      const low = lo * 0x1b3;
      const carry = Math.floor(low / 2 ** 32);
      hi = (hi * 0x1b3 + carry + lo * 2 ** 8) % 2 ** 32;
      lo = low % 2 ** 32;
    }
  }
  return hi.toString(16).padStart(8, '0') + lo.toString(16).padStart(8, '0');
}
