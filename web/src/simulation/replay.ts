// Replays a run from its trace, so the drawing never reads the search's internals. A step is an
// `expanded` event and the `opened` events after it: the cell settled, and the neighbors it put
// on the frontier. Step 0 has the start on the frontier, and the last step is the whole run.
import { eventCell, eventKind } from '../engine/engine';

export const untouched = 0;
export const frontier = 1;
export const visited = 2;

export class Replay {
  /** the steps in the whole run, one for each cell it expanded */
  readonly steps: number;
  readonly #trace: Uint32Array;
  readonly #cells: Uint8Array;
  /** the events spent once each step is done */
  readonly #ends: Uint32Array;
  readonly #frontierSizes: Uint32Array;
  #at = 0;

  constructor(trace: Uint32Array, cellCount: number) {
    this.#trace = trace;
    this.#cells = new Uint8Array(cellCount);

    const ends: number[] = [];
    const sizes: number[] = [];
    let size = 0;
    for (let i = 0; i < trace.length; i += 1) {
      const event = trace[i] as number;
      const cell = eventCell(event);
      if (eventKind(event) === 'expanded') {
        ends.push(i);
        sizes.push(size);
        size -= 1;
        this.#cells[cell] = visited;
      } else if (this.#cells[cell] === untouched) {
        // a cell put back on the frontier at a lower cost was on it already.
        size += 1;
        this.#cells[cell] = frontier;
      }
    }
    ends.push(trace.length);
    sizes.push(size);
    this.#ends = Uint32Array.from(ends);
    this.#frontierSizes = Uint32Array.from(sizes);
    this.steps = ends.length - 1;
    this.#at = this.steps;
  }

  /** every cell's state after `step`, row by row: one array, rewritten by each call. */
  cellsAt(step: number): Uint8Array {
    const to = this.#clamp(step);
    let from = this.#at;
    if (to < from) {
      // the trace only runs forwards, so going back starts over.
      this.#cells.fill(untouched);
      this.#apply(0, this.#end(0));
      from = 0;
    }
    this.#apply(this.#end(from), this.#end(to));
    this.#at = to;
    return this.#cells;
  }

  /** the cells on the frontier after `step` */
  frontierSize(step: number): number {
    return this.#frontierSizes[this.#clamp(step)] as number;
  }

  /** the index of the cell `step` expanded, or null before the first */
  currentCell(step: number): number | null {
    const at = this.#clamp(step);
    return at === 0 ? null : eventCell(this.#trace[this.#end(at - 1)] as number);
  }

  #clamp(step: number): number {
    return Math.min(Math.max(step, 0), this.steps);
  }

  #end(step: number): number {
    return this.#ends[step] as number;
  }

  #apply(from: number, to: number): void {
    for (let i = from; i < to; i += 1) {
      const event = this.#trace[i] as number;
      this.#cells[eventCell(event)] = eventKind(event) === 'expanded' ? visited : frontier;
    }
  }
}
