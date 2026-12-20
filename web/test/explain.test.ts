import { beforeAll, describe, expect, it } from 'vitest';

import {
  bfsLimitation,
  costsDiffer,
  formatComputeTime,
  formatCost,
  summary,
} from '../src/content/explain';
import { loadEngine, type Algorithm, type Engine, type Movement } from '../src/engine/engine';
import { findPreset, type PresetId } from '../src/map/presets';

describe('the explanations', () => {
  let engine: Engine;
  beforeAll(async () => {
    engine = await loadEngine();
  });

  const limitation = (id: PresetId, movement: Movement) => {
    const map = findPreset(id).load(engine);
    const run = (algorithm: Algorithm) => engine.search(map, { algorithm, movement });
    return bfsLimitation(map, movement, run('bfs'), run('dijkstra'));
  };

  it('state BFS’s limitation wherever steps cost differently', () => {
    expect(costsDiffer(findPreset('rooms').load(engine), 'four_way')).toBe(false);
    expect(limitation('rooms', 'four_way')).toMatch(/also the cheapest/);

    const weighted = limitation('river', 'four_way');
    expect(weighted).toMatch(/weighted terrain/);
    expect(weighted).not.toMatch(/diagonal/);
    expect(weighted).toMatch(/costs 83, and the minimum is 53/);

    const diagonal = limitation('rooms', 'eight_way');
    expect(diagonal).toMatch(/diagonal steps cost more/);
    expect(diagonal).not.toMatch(/weighted/);
    expect(diagonal).toMatch(/happens to match the minimum/);

    // with no path there is nothing to compare, and the limitation still shows.
    expect(limitation('walled-in', 'eight_way')).toMatch(/need not be the cheapest\.$/);
  });

  it('sum up each outcome', () => {
    const map = findPreset('river').load(engine);
    const options = { algorithm: 'bfs', movement: 'four_way' } as const;
    expect(summary('bfs', engine.search(map, options))).toBe(
      'BFS found a path of 45 steps that costs 83, after expanding 1097 cells.',
    );
    expect(summary('bfs', engine.search(map, { ...options, expansionLimit: 1 }))).toMatch(
      /cancelled at its limit, after expanding 1 cell\./,
    );
    const closed = findPreset('walled-in').load(engine);
    expect(summary('a_star', engine.search(closed, { ...options, algorithm: 'a_star' }))).toMatch(
      /no path to the goal/,
    );
  });

  it('write costs and times to be read', () => {
    expect(formatCost(8656)).toBe('8.656');
    expect(formatCost(12000)).toBe('12');
    expect(formatComputeTime(0)).toBe('≈ 0 ms');
    expect(formatComputeTime(0.085)).toMatch(/^0\.0[89] ms$/);
    expect(formatComputeTime(12.34)).toBe('12.3 ms');
  });
});
