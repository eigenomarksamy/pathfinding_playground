// Draws the map and a step of its run on a canvas. The cells go through an image of one pixel
// a cell, scaled up, so the largest grid costs about as much as the smallest, and what is drawn
// over them, lines, weights, the path and the marks, only where the cells are big enough.
import type { Cell, GridMap } from '../engine/engine';
import { openCell } from '../map/edit';
import { cellColors, type Palette } from './palette';

export interface Scene {
  readonly map: GridMap;
  /** each cell's replay state, row by row */
  readonly states: Uint8Array;
  /** the index of the cell the step expanded, or null */
  readonly current: number | null;
  /** the path's cells' indices, once the run is over, or null */
  readonly path: Uint32Array | null;
  /** the keyboard's cell, or null while it isn't shown */
  readonly cursor: Cell | null;
}

/** the width of a cell in canvas pixels, and the canvas pixels in a CSS pixel. */
export interface Scale {
  readonly cell: number;
  readonly density: number;
}

const minLineCell = 5;
const minDigitCell = 11;
/** the start and the goal stay this large, in CSS pixels, however small the cells are. */
const minMark = 11;

/** a drawing function that keeps its one-pixel-a-cell image from frame to frame. */
export function createMapDrawer(maxWeight: number) {
  const small = document.createElement('canvas');
  const smallContext = small.getContext('2d');
  let image: ImageData | null = null;

  function drawCells(context: CanvasRenderingContext2D, scene: Scene, palette: Palette): void {
    if (!smallContext) {
      return;
    }
    const { width, height, cells } = scene.map;
    if (image?.width !== width || image.height !== height) {
      small.width = width;
      small.height = height;
      image = smallContext.createImageData(width, height);
    }
    const colors = new Uint32Array(cellColors(palette, maxWeight).buffer);
    const pixels = new Uint32Array(image.data.buffer);
    for (let i = 0; i < cells.length; i += 1) {
      pixels[i] = colors[(scene.states[i] as number) * 16 + (cells[i] as number)] as number;
    }
    smallContext.putImageData(image, 0, 0);
    context.imageSmoothingEnabled = false;
    context.drawImage(small, 0, 0, context.canvas.width, context.canvas.height);
  }

  return function drawMap(
    context: CanvasRenderingContext2D,
    scene: Scene,
    palette: Palette,
    { cell, density }: Scale,
  ): void {
    const { map } = scene;
    const { width, height } = map;
    const cssCell = cell / density;
    const line = Math.max(1, Math.round(density));
    const center = (index: number) => ({
      x: ((index % width) + 0.5) * cell,
      y: (Math.floor(index / width) + 0.5) * cell,
    });

    drawCells(context, scene, palette);

    if (cssCell >= minLineCell) {
      context.fillStyle = palette.gridLine;
      for (let x = 1; x < width; x += 1) {
        context.fillRect(x * cell, 0, line, height * cell);
      }
      for (let y = 1; y < height; y += 1) {
        context.fillRect(0, y * cell, width * cell, line);
      }
    }

    context.textAlign = 'center';
    context.textBaseline = 'middle';
    if (cssCell >= minDigitCell) {
      context.fillStyle = palette.digit;
      context.font = `${Math.round(cell * 0.62)}px system-ui, sans-serif`;
      for (let i = 0; i < map.cells.length; i += 1) {
        const weight = map.cells[i] as number;
        if (weight > openCell) {
          const at = center(i);
          context.fillText(String(weight), at.x, at.y + cell * 0.04);
        }
      }
    }

    if (scene.path !== null && scene.path.length > 1) {
      context.beginPath();
      for (const index of scene.path) {
        const at = center(index);
        context.lineTo(at.x, at.y);
      }
      context.lineJoin = 'round';
      context.lineCap = 'round';
      const thickness = Math.max(cell * 0.28, 2 * density);
      context.strokeStyle = palette.halo;
      context.lineWidth = thickness + 2 * Math.max(density, cell * 0.08);
      context.stroke();
      context.strokeStyle = palette.path;
      context.lineWidth = thickness;
      context.stroke();
    }

    const outline = (x: number, y: number, color: string, thickness: number) => {
      context.strokeStyle = color;
      context.lineWidth = thickness;
      context.strokeRect(
        x * cell + thickness / 2,
        y * cell + thickness / 2,
        cell - thickness,
        cell - thickness,
      );
    };
    if (scene.current !== null && scene.path === null) {
      const at = scene.current;
      outline(at % width, Math.floor(at / width), palette.digit, Math.max(line, cell * 0.12));
    }

    const mark = (at: Cell, color: string, letter: string) => {
      const size = Math.max(cell, minMark * density);
      // a mark larger than its cell stays whole at the map's edge.
      const within = (middle: number, side: number) =>
        Math.min(Math.max(middle, size / 2), Math.max(side * cell - size / 2, size / 2));
      const x = within((at.x + 0.5) * cell, width);
      const y = within((at.y + 0.5) * cell, height);
      context.fillStyle = color;
      context.fillRect(x - size / 2, y - size / 2, size, size);
      context.fillStyle = palette.mark;
      context.font = `bold ${Math.round(size * 0.7)}px system-ui, sans-serif`;
      context.fillText(letter, x, y + size * 0.05);
    };
    const together = map.start.x === map.goal.x && map.start.y === map.goal.y;
    if (!together) {
      mark(map.start, palette.start, 'S');
    }
    mark(map.goal, palette.goal, together ? '*' : 'G');

    if (scene.cursor !== null) {
      const { x, y } = scene.cursor;
      outline(x, y, palette.halo, Math.max(3 * density, cell * 0.2));
      outline(x, y, palette.digit, Math.max(1.5 * density, cell * 0.1));
    }
  };
}
