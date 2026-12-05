// A search's trace, as the engine records it: one event per Uint32 in order, its kind in the
// top 8 bits and its cell's index, `y * width + x`, in the low 24. docs/architecture.md, under
// "the trace", states what it records.

export type EventKind =
  /** the cell entered the frontier, or was put back on it at a lower cost */
  | 'opened'
  /** the cell was taken off the frontier and settled */
  | 'expanded';

const cellBits = 24;
const cellMask = (1 << cellBits) - 1;

/** the engine's stable values for each kind. */
const kinds: readonly EventKind[] = ['opened', 'expanded'];

export function eventKind(event: number): EventKind {
  const kind = kinds[event >>> cellBits];
  if (kind === undefined) {
    throw new RangeError(`the event ${event} has no kind the engine defines`);
  }
  return kind;
}

export function eventCell(event: number): number {
  return event & cellMask;
}
