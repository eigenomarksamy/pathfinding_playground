// The map's colors, which styles.css defines for the light and the dark scheme.

export type Rgb = readonly [number, number, number];

export interface Palette {
  readonly open: Rgb;
  readonly wall: Rgb;
  /** weight 2 and weight 9. the weights between are mixed from them */
  readonly terrainLight: Rgb;
  readonly terrainHeavy: Rgb;
  readonly frontier: Rgb;
  readonly visited: Rgb;
  /** what terrain under a frontier or a visited cell shades it towards */
  readonly shade: Rgb;
  readonly gridLine: string;
  readonly digit: string;
  readonly path: string;
  readonly halo: string;
  readonly start: string;
  readonly goal: string;
  readonly mark: string;
}

/** reads the palette from `element`'s style. `context` turns each color into red, green and blue. */
export function readPalette(element: Element, context: CanvasRenderingContext2D): Palette {
  const style = getComputedStyle(element);
  const color = (name: string): string => {
    // an invalid color leaves fillStyle as it was, and a valid one reads back as #rrggbb.
    context.fillStyle = '#808080';
    context.fillStyle = style.getPropertyValue(name).trim();
    return context.fillStyle;
  };
  const rgb = (name: string): Rgb => {
    const value = Number.parseInt(color(name).slice(1), 16);
    return [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
  };
  return {
    open: rgb('--map-open'),
    wall: rgb('--map-wall'),
    terrainLight: rgb('--map-terrain-light'),
    terrainHeavy: rgb('--map-terrain-heavy'),
    frontier: rgb('--map-frontier'),
    visited: rgb('--map-visited'),
    shade: rgb('--map-shade'),
    gridLine: color('--map-line'),
    digit: color('--map-digit'),
    path: color('--map-path'),
    halo: color('--map-halo'),
    start: color('--map-start'),
    goal: color('--map-goal'),
    mark: color('--map-mark'),
  };
}

export function mix(from: Rgb, to: Rgb, amount: number): Rgb {
  const channel = (i: 0 | 1 | 2) => Math.round(from[i] + (to[i] - from[i]) * amount);
  return [channel(0), channel(1), channel(2)];
}

/**
 * a cell's color by its replay state and its weight, at `state * 16 + weight`, as the bytes
 * red, green, blue and alpha that an ImageData holds.
 */
export function cellColors(palette: Palette, maxWeight: number): Uint8ClampedArray {
  const table = new Uint8ClampedArray(3 * 16 * 4);
  const put = (state: number, weight: number, [r, g, b]: Rgb) =>
    table.set([r, g, b, 255], (state * 16 + weight) * 4);
  for (let weight = 0; weight <= maxWeight; weight += 1) {
    // 0 at weight 2 and 1 at the heaviest.
    const heavy = maxWeight > 2 ? Math.max(0, weight - 2) / (maxWeight - 2) : 0;
    const ground =
      weight === 0
        ? palette.wall
        : weight === 1
          ? palette.open
          : mix(palette.terrainLight, palette.terrainHeavy, heavy);
    const shade = weight <= 1 ? 0 : 0.12 + 0.28 * heavy;
    put(0, weight, ground);
    put(1, weight, mix(palette.frontier, palette.shade, shade));
    put(2, weight, mix(palette.visited, palette.shade, shade));
  }
  return table;
}
