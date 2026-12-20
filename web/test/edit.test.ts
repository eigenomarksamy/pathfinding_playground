import { describe, expect, it } from 'vitest';

import type { GridMap } from '../src/engine/engine';
import {
  applyTool,
  clearMap,
  hasTerrain,
  lineOfCells,
  moveEnd,
  paint,
  resizeMap,
} from '../src/map/edit';

// S 1 #
// 1 5 G
const map: GridMap = {
  width: 3,
  height: 2,
  start: { x: 0, y: 0 },
  goal: { x: 2, y: 1 },
  cells: Uint8Array.from([1, 1, 0, 1, 5, 1]),
};

describe('painting', () => {
  it('gives a new map and leaves the old one alone', () => {
    const painted = paint(map, [{ x: 1, y: 0 }], 0);
    expect(Array.from(painted.cells)).toEqual([1, 0, 0, 1, 5, 1]);
    expect(Array.from(map.cells)).toEqual([1, 1, 0, 1, 5, 1]);
  });

  it('returns the same map when nothing changes', () => {
    expect(paint(map, [{ x: 2, y: 0 }], 0)).toBe(map);
    expect(paint(map, [], 0)).toBe(map);
  });

  it('never puts a wall on the start or the goal, and lets terrain under them', () => {
    expect(paint(map, [map.start, map.goal], 0)).toBe(map);
    expect(paint(map, [map.start], 7).cells[0]).toBe(7);
  });

  it('skips cells outside the map', () => {
    const outside = [
      { x: -1, y: 0 },
      { x: 3, y: 0 },
      { x: 0, y: 2 },
    ];
    expect(paint(map, outside, 0)).toBe(map);
  });
});

describe('the tools', () => {
  it('each do their own edit', () => {
    const at = [{ x: 1, y: 1 }];
    expect(applyTool(map, 'wall', 3, at).cells[4]).toBe(0);
    expect(applyTool(map, 'terrain', 3, at).cells[4]).toBe(3);
    expect(applyTool(map, 'erase', 3, at).cells[4]).toBe(1);
    expect(applyTool(map, 'start', 3, at).start).toEqual({ x: 1, y: 1 });
    expect(applyTool(map, 'goal', 3, at).goal).toEqual({ x: 1, y: 1 });
  });

  it('move an end to the last open cell of a stroke, never onto a wall', () => {
    const stroke = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 2, y: 0 },
    ];
    expect(moveEnd(map, 'start', stroke).start).toEqual({ x: 1, y: 0 });
    expect(moveEnd(map, 'start', [{ x: 2, y: 0 }])).toBe(map);
    expect(moveEnd(map, 'goal', [{ x: 9, y: 9 }])).toBe(map);
    // the start and the goal may share a cell, as the engine allows.
    expect(moveEnd(map, 'start', [map.goal]).start).toEqual(map.goal);
  });
});

describe('the whole map', () => {
  it('clears to open ground and keeps its ends', () => {
    const cleared = clearMap(map);
    expect(Array.from(cleared.cells)).toEqual([1, 1, 1, 1, 1, 1]);
    expect(cleared.start).toEqual(map.start);
    expect(hasTerrain(map)).toBe(true);
    expect(hasTerrain(cleared)).toBe(false);
  });

  it('grows with open cells on the right and the bottom', () => {
    const grown = resizeMap(map, 4, 3);
    expect(Array.from(grown.cells)).toEqual([1, 1, 0, 1, 1, 5, 1, 1, 1, 1, 1, 1]);
    expect(grown.goal).toEqual(map.goal);
    expect(resizeMap(map, 3, 2)).toBe(map);
  });

  it('shrinks with both ends inside, on open cells', () => {
    const shrunk = resizeMap(
      { ...map, cells: Uint8Array.from([1, 0, 1, 1, 5, 1]), goal: { x: 2, y: 0 } },
      2,
      1,
    );
    expect(shrunk.goal).toEqual({ x: 1, y: 0 });
    expect(Array.from(shrunk.cells)).toEqual([1, 1]);
  });
});

describe('a stroke', () => {
  it('has every cell between its ends, with no gaps', () => {
    const cells = lineOfCells({ x: 0, y: 0 }, { x: 7, y: 3 });
    expect(cells).toHaveLength(8);
    expect(cells[0]).toEqual({ x: 0, y: 0 });
    expect(cells[7]).toEqual({ x: 7, y: 3 });
    for (let i = 1; i < cells.length; i += 1) {
      const [a, b] = [cells[i - 1], cells[i]];
      expect(Math.abs((a?.x ?? 0) - (b?.x ?? 0))).toBeLessThanOrEqual(1);
      expect(Math.abs((a?.y ?? 0) - (b?.y ?? 0))).toBeLessThanOrEqual(1);
    }
    expect(lineOfCells({ x: 2, y: 2 }, { x: 2, y: 2 })).toEqual([{ x: 2, y: 2 }]);
  });
});
