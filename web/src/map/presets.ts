// The preset maps: each gives the same map every time, from its map text or from its seed, so
// the same choice gives the same runs. docs/architecture.md, under "the app", lists them.
import type { Engine, GridMap } from '../engine/engine';
import fence from './presets/fence.txt?raw';
import open from './presets/open.txt?raw';
import pocket from './presets/pocket.txt?raw';
import river from './presets/river.txt?raw';
import rooms from './presets/rooms.txt?raw';
import walledIn from './presets/walled-in.txt?raw';

export interface Preset {
  readonly id: string;
  readonly name: string;
  /** what to look for on it */
  readonly about: string;
  load(engine: Engine): GridMap;
}

/** the app starts on the first, and all but `large` are the default size, 40 x 30. */
export const presets = [
  {
    id: 'river',
    name: 'river and bridge',
    about:
      'deep water costs up to 9 a step, and a bridge crosses it. BFS swims straight through, and Dijkstra and A* take the bridge.',
    load: (engine) => engine.parseMap(river),
  },
  {
    id: 'rooms',
    name: 'rooms',
    about: 'nine rooms joined by doors, every step at the same cost.',
    load: (engine) => engine.parseMap(rooms),
  },
  {
    id: 'open',
    name: 'open field',
    about:
      'nothing in the way. BFS and Dijkstra spread in every direction, and A* heads for the goal.',
    load: (engine) => engine.parseMap(open),
  },
  {
    id: 'pocket',
    name: 'pocket',
    about: 'a bay that faces the start. A* fills it before it goes round.',
    load: (engine) => engine.parseMap(pocket),
  },
  {
    id: 'fence',
    name: 'diagonal fence',
    about:
      'walls that touch only at their corners. no step cuts a corner, so even 8-way movement goes round the end.',
    load: (engine) => engine.parseMap(fence),
  },
  {
    id: 'walled-in',
    name: 'walled in',
    about: 'the goal has no way in, so every algorithm searches all it can reach and reports it.',
    load: (engine) => engine.parseMap(walledIn),
  },
  {
    id: 'scattered',
    name: 'scattered',
    about: 'random walls and terrain, from a fixed seed, so it is the same map every time.',
    load: (engine) =>
      engine.generateMap({ width: 40, height: 30, seed: 3, wallPercent: 25, weightedPercent: 20 }),
  },
  {
    id: 'large',
    name: 'large',
    about: '160 × 120 cells, random from a fixed seed. raise the speed to watch it.',
    load: (engine) =>
      engine.generateMap({
        width: 160,
        height: 120,
        seed: 2,
        wallPercent: 25,
        weightedPercent: 15,
      }),
  },
] as const satisfies readonly Preset[];

export type PresetId = (typeof presets)[number]['id'];

export function findPreset(id: PresetId): Preset {
  const preset = presets.find((candidate) => candidate.id === id);
  if (preset === undefined) {
    throw new RangeError(`no preset named ${id}`);
  }
  return preset;
}
