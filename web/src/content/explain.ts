// What the app says about the algorithms, the movement and a run's costs. The rules are the
// engine's, which docs/architecture.md states under "the grid" and "the search".
import type { Algorithm, GridMap, Heuristic, Movement, SearchRun } from '../engine/engine';
import { hasTerrain } from '../map/edit';

export const algorithmNames: Readonly<Record<Algorithm, string>> = {
  bfs: 'BFS',
  dijkstra: 'Dijkstra',
  a_star: 'A*',
};

export interface Explanation {
  /** how it searches */
  readonly how: string;
  /** when it is the right choice */
  readonly when: string;
}

export const explanations: Readonly<Record<Algorithm, Explanation>> = {
  bfs: {
    how: 'breadth-first search takes cells in the order it first saw them. it spreads out evenly, and finds the path with the fewest steps.',
    when: 'when every step costs the same. it is the simplest of the three, and keeps no costs.',
  },
  dijkstra: {
    how: 'takes the cell that is cheapest to reach from the start. once it takes the goal, no cheaper path is left.',
    when: 'when steps cost differently and nothing estimates the way left, or when you need the cheapest path to many cells.',
  },
  a_star: {
    how: 'takes the cell with the lowest cost so far plus an estimate of the cost left, so it leans towards the goal. its path is the cheapest, like Dijkstra’s, as long as the estimate is never too high.',
    when: 'when there is one goal and its distance can be estimated. it usually expands fewer cells than Dijkstra.',
  },
};

export const heuristicNotes: Readonly<Record<Heuristic, string>> = {
  manhattan: 'its estimate here is the Manhattan distance: the straight steps to the goal.',
  octile:
    'its estimate here is the octile distance: the diagonal steps and then the straight ones to the goal.',
};

export const movementNames: Readonly<Record<Movement, string>> = {
  four_way: '4-way',
  eight_way: '8-way',
};

/** the exact movement and corner-cutting policy, as the engine applies it. */
export const movementPolicies: Readonly<Record<Movement, string>> = {
  four_way:
    'steps go north, east, south and west. a step costs the weight of the cell it enters, 1 on open ground.',
  eight_way:
    'steps go to all eight neighbors. a straight step costs the weight of the cell it enters, and a diagonal one 1.414 times that. no corner cutting: a diagonal step is allowed only when both cells beside it are open.',
};

/** a cost in the engine's integer units, 1000 to a straight step on open ground, as a number to read. */
export function formatCost(cost: number): string {
  return String(cost / 1000);
}

/**
 * a run's compute time. the browser rounds the clock the engine reads, to 0.02 ms or finer on
 * the deployed page, so a very short run can measure as nothing.
 */
export function formatComputeTime(ms: number): string {
  return ms < 0.005 ? '≈ 0 ms' : `${ms.toFixed(ms < 10 ? 2 : 1)} ms`;
}

/** whether steps cost differently, so that the fewest steps need not be the cheapest path. */
export function costsDiffer(map: GridMap, movement: Movement): boolean {
  return movement === 'eight_way' || hasTerrain(map);
}

/** what BFS's path is worth on this map, where Dijkstra's run gives the minimum. */
export function bfsLimitation(
  map: GridMap,
  movement: Movement,
  bfs: SearchRun,
  dijkstra: SearchRun,
): string {
  if (!costsDiffer(map, movement)) {
    return 'every step costs the same on this map, so BFS’s path is also the cheapest.';
  }
  const causes = [
    ...(hasTerrain(map) ? ['the map has weighted terrain'] : []),
    ...(movement === 'eight_way' ? ['diagonal steps cost more than straight ones'] : []),
  ].join(', and ');
  const limitation = `BFS counts steps, not costs, and here ${causes}. its path has the fewest steps, but need not be the cheapest.`;
  if (bfs.outcome !== 'found' || dijkstra.outcome !== 'found') {
    return limitation;
  }
  return bfs.pathCost > dijkstra.pathCost
    ? `${limitation} this one costs ${formatCost(bfs.pathCost)}, and the minimum is ${formatCost(dijkstra.pathCost)}.`
    : `${limitation} this one happens to match the minimum, ${formatCost(dijkstra.pathCost)}.`;
}

/** a finished run in a sentence. */
export function summary(algorithm: Algorithm, run: SearchRun): string {
  const name = algorithmNames[algorithm];
  const cells = `${run.expanded} ${run.expanded === 1 ? 'cell' : 'cells'}`;
  switch (run.outcome) {
    case 'found':
      return `${name} found a path of ${run.pathLength} ${run.pathLength === 1 ? 'step' : 'steps'} that costs ${formatCost(run.pathCost)}, after expanding ${cells}.`;
    case 'unreachable':
      return `${name} expanded all ${cells} it could reach. there is no path to the goal.`;
    case 'cancelled':
      return `${name} was cancelled at its limit, after expanding ${cells}.`;
  }
}
