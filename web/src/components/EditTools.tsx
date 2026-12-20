import type { Tool } from '../map/edit';

const tools: readonly { readonly id: Tool; readonly name: string }[] = [
  { id: 'wall', name: 'wall' },
  { id: 'terrain', name: 'terrain' },
  { id: 'erase', name: 'erase' },
  { id: 'start', name: 'start' },
  { id: 'goal', name: 'goal' },
];

interface EditToolsProps {
  tool: Tool;
  weight: number;
  maxWeight: number;
  onTool(tool: Tool): void;
  onWeight(weight: number): void;
  onClear(): void;
}

export function EditTools({ tool, weight, maxWeight, onTool, onWeight, onClear }: EditToolsProps) {
  return (
    <div className="tools" role="group" aria-label="map tools">
      {tools.map(({ id, name }) => (
        <button key={id} type="button" aria-pressed={tool === id} onClick={() => onTool(id)}>
          {name}
        </button>
      ))}
      <label>
        <span>weight</span>
        <select
          value={weight}
          onChange={(event) => {
            onWeight(Number(event.currentTarget.value));
            onTool('terrain');
          }}
        >
          {Array.from({ length: maxWeight - 1 }, (_, i) => i + 2).map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
      </label>
      <button type="button" className="apart" onClick={onClear}>
        clear map
      </button>
    </div>
  );
}
