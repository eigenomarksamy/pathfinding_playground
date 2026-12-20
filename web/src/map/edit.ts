// The map editor's operations, each a new map from an old one, never a change in place, so a
// run always belongs to the map it searched. An edit that changes nothing returns the same map.
// They keep the engine's rules: the start and the goal are inside the grid and never on a wall.
import type { Cell, GridMap } from '../engine/engine';

export type Tool = 'wall' | 'terrain' | 'erase' | 'start' | 'goal';
export type End = 'start' | 'goal';

export const wall = 0;
export const openCell = 1;

export function cellIndex(map: GridMap, at: Cell): number {
  return at.y * map.width + at.x;
}

export function sameCell(a: Cell, b: Cell): boolean {
  return a.x === b.x && a.y === b.y;
}

function inside(map: GridMap, at: Cell): boolean {
  return at.x >= 0 && at.y >= 0 && at.x < map.width && at.y < map.height;
}

/** sets every cell of `at` to `value`, 0 for a wall and a weight otherwise. */
export function paint(map: GridMap, at: readonly Cell[], value: number): GridMap {
  let cells: Uint8Array | null = null;
  for (const cell of at) {
    const onEnd = sameCell(cell, map.start) || sameCell(cell, map.goal);
    if (!inside(map, cell) || (value === wall && onEnd)) {
      continue;
    }
    const index = cellIndex(map, cell);
    if ((cells ?? map.cells)[index] !== value) {
      cells ??= map.cells.slice();
      cells[index] = value;
    }
  }
  return cells === null ? map : { ...map, cells };
}

/** moves the start or the goal to the last cell of `at` that is open, if any is. */
export function moveEnd(map: GridMap, end: End, at: readonly Cell[]): GridMap {
  const to = at.findLast((cell) => inside(map, cell) && map.cells[cellIndex(map, cell)] !== wall);
  return to === undefined || sameCell(to, map[end]) ? map : { ...map, [end]: { ...to } };
}

/** what `tool` does to the cells of a stroke. `weight` is the terrain tool's. */
export function applyTool(map: GridMap, tool: Tool, weight: number, at: readonly Cell[]): GridMap {
  switch (tool) {
    case 'wall':
      return paint(map, at, wall);
    case 'terrain':
      return paint(map, at, weight);
    case 'erase':
      return paint(map, at, openCell);
    case 'start':
    case 'goal':
      return moveEnd(map, tool, at);
  }
}

/** the map with every cell open and of weight 1, its start and goal where they were. */
export function clearMap(map: GridMap): GridMap {
  return { ...map, cells: new Uint8Array(map.cells.length).fill(openCell) };
}

/**
 * the map cut or grown on its right and bottom sides. new cells are open, and a start or a goal
 * left outside moves to the nearest cell inside, which is opened if it is a wall.
 */
export function resizeMap(map: GridMap, width: number, height: number): GridMap {
  if (width === map.width && height === map.height) {
    return map;
  }
  const cells = new Uint8Array(width * height).fill(openCell);
  for (let y = 0; y < Math.min(height, map.height); y += 1) {
    const row = map.cells.subarray(y * map.width, y * map.width + Math.min(width, map.width));
    cells.set(row, y * width);
  }
  const clamp = (at: Cell): Cell => {
    const to = { x: Math.min(at.x, width - 1), y: Math.min(at.y, height - 1) };
    const index = to.y * width + to.x;
    if (cells[index] === wall) {
      cells[index] = openCell;
    }
    return to;
  };
  return { width, height, start: clamp(map.start), goal: clamp(map.goal), cells };
}

/** whether any open cell weighs more than 1, so that steps cost differently. */
export function hasTerrain(map: GridMap): boolean {
  return map.cells.some((cell) => cell > openCell);
}

/** the cells from `from` to `to`, both included, so a fast stroke leaves no gaps. */
export function lineOfCells(from: Cell, to: Cell): Cell[] {
  const steps = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y));
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = steps === 0 ? 0 : i / steps;
    return {
      x: Math.round(from.x + (to.x - from.x) * t),
      y: Math.round(from.y + (to.y - from.y) * t),
    };
  });
}
