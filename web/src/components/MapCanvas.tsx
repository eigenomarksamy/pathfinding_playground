import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';

import type { Cell, GridMap } from '../engine/engine';
import {
  applyTool,
  cellIndex,
  lineOfCells,
  moveEnd,
  sameCell,
  wall,
  type End,
  type Tool,
} from '../map/edit';
import type { Replay } from '../simulation/replay';
import { createMapDrawer } from '../visualization/drawMap';
import { readPalette } from '../visualization/palette';
import { useDarkScheme } from './hooks';

/** the largest a cell is drawn, in CSS pixels, so a tiny grid doesn't fill the page. */
const maxCell = 48;
/** the share of the window's height the map may take. */
const maxHeightShare = 0.7;

interface MapCanvasProps {
  map: GridMap;
  replay: Replay;
  step: number;
  /** the path to draw, or null while the run isn't over */
  path: Uint32Array | null;
  tool: Tool;
  weight: number;
  maxWeight: number;
  onEdit(change: (map: GridMap) => GridMap): void;
}

interface Stroke {
  /** the end being dragged, or null when the stroke draws with the tool */
  readonly end: End | null;
  readonly last: Cell;
}

const arrows: Readonly<Record<string, Cell>> = {
  ArrowUp: { x: 0, y: -1 },
  ArrowRight: { x: 1, y: 0 },
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
};

function describeCell(map: GridMap, at: Cell): string {
  const value = map.cells[cellIndex(map, at)];
  const ends = [
    ...(sameCell(at, map.start) ? ['the start'] : []),
    ...(sameCell(at, map.goal) ? ['the goal'] : []),
  ];
  const ground = value === wall ? 'wall' : `open, weight ${value}`;
  return `column ${at.x + 1}, row ${at.y + 1}: ${[...ends, ground].join(', ')}`;
}

export function MapCanvas({
  map,
  replay,
  step,
  path,
  tool,
  weight,
  maxWeight,
  onEdit,
}: MapCanvasProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const strokeRef = useRef<Stroke | null>(null);
  const [drawMap] = useState(() => createMapDrawer(maxWeight));
  const [room, setRoom] = useState({ width: 0, height: 0, density: 1 });
  const [position, setPosition] = useState<Cell>(map.start);
  const [cursorShown, setCursorShown] = useState(false);
  const dark = useDarkScheme();
  const helpId = useId();

  // a smaller map can leave the keyboard's cell outside.
  const cursor = {
    x: Math.min(position.x, map.width - 1),
    y: Math.min(position.y, map.height - 1),
  };

  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!frame) {
      return undefined;
    }
    const measure = () =>
      setRoom({
        width: frame.clientWidth,
        height: window.innerHeight * maxHeightShare,
        density: window.devicePixelRatio || 1,
      });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  // a whole number of the screen's pixels a cell, so every cell is the same size.
  const fit = Math.min(room.width / map.width, room.height / map.height, maxCell);
  const cell = Math.max(1, Math.floor(fit * room.density));

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || room.width === 0) {
      return;
    }
    canvas.width = map.width * cell;
    canvas.height = map.height * cell;
    canvas.style.width = `${canvas.width / room.density}px`;
    canvas.style.height = `${canvas.height / room.density}px`;
  }, [map.width, map.height, cell, room]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context || room.width === 0) {
      return;
    }
    drawMap(
      context,
      {
        map,
        states: replay.cellsAt(step),
        current: replay.currentCell(step),
        path,
        cursor: cursorShown ? cursor : null,
      },
      readPalette(canvas, context),
      { cell, density: room.density },
    );
    // `dark` changes the palette, which is read from the styles.
  }, [drawMap, map, replay, step, path, cursorShown, cursor.x, cursor.y, cell, room, dark]);

  const cellAt = (event: PointerEvent<HTMLCanvasElement>): Cell => {
    // the canvas's content box, inside its border.
    const { currentTarget: canvas } = event;
    const box = canvas.getBoundingClientRect();
    const x = event.clientX - box.left - canvas.clientLeft;
    const y = event.clientY - box.top - canvas.clientTop;
    const clamp = (value: number, side: number) =>
      Math.min(Math.max(Math.floor(value), 0), side - 1);
    return {
      x: clamp((x / canvas.clientWidth) * map.width, map.width),
      y: clamp((y / canvas.clientHeight) * map.height, map.height),
    };
  };

  const drawTo = (stroke: Stroke, to: Cell) => {
    const at = lineOfCells(stroke.last, to);
    strokeRef.current = { ...stroke, last: to };
    const { end } = stroke;
    onEdit((current) =>
      end === null ? applyTool(current, tool, weight, at) : moveEnd(current, end, at),
    );
  };

  const onPointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0 || !event.isPrimary) {
      return;
    }
    const at = cellAt(event);
    event.currentTarget.setPointerCapture(event.pointerId);
    setCursorShown(false);
    setPosition(at);
    // the start and the goal drag with any tool but the other end's own.
    let end: End | null = null;
    if (tool !== 'start' && tool !== 'goal') {
      end = sameCell(at, map.goal) ? 'goal' : sameCell(at, map.start) ? 'start' : null;
    }
    drawTo({ end, last: at }, at);
  };

  const onPointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    const stroke = strokeRef.current;
    if (stroke === null || !event.isPrimary) {
      return;
    }
    const at = cellAt(event);
    if (!sameCell(at, stroke.last)) {
      drawTo(stroke, at);
    }
  };

  const endStroke = () => {
    strokeRef.current = null;
  };

  const onKeyDown = (event: KeyboardEvent<HTMLCanvasElement>) => {
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    const move = arrows[event.key];
    if (move !== undefined) {
      setPosition({
        x: Math.min(Math.max(cursor.x + move.x, 0), map.width - 1),
        y: Math.min(Math.max(cursor.y + move.y, 0), map.height - 1),
      });
    } else if (event.key === ' ' || event.key === 'Enter') {
      onEdit((current) => applyTool(current, tool, weight, [cursor]));
    } else {
      return;
    }
    setCursorShown(true);
    event.preventDefault();
  };

  return (
    <div ref={frameRef} className="map">
      <canvas
        ref={canvasRef}
        tabIndex={0}
        role="application"
        aria-label={`map editor, ${map.width} by ${map.height} cells`}
        aria-describedby={helpId}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endStroke}
        onPointerCancel={endStroke}
        onLostPointerCapture={endStroke}
        onKeyDown={onKeyDown}
        onFocus={(event) => setCursorShown(event.currentTarget.matches(':focus-visible'))}
        onBlur={() => setCursorShown(false)}
      />
      <div className="hints">
        <p id={helpId} className={cursorShown ? 'hint replaced' : 'hint'}>
          drag to draw, and drag S or G to move the start or the goal. with the keyboard, arrows
          move and space draws.
        </p>
        <p className="hint" aria-live="polite">
          {cursorShown ? describeCell(map, cursor) : ''}
        </p>
      </div>
    </div>
  );
}
