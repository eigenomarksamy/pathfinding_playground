import { resizeMap } from '../map/edit';
import { findPreset, presets, type PresetId } from '../map/presets';
import type { Lab, LabState } from '../simulation/lab';
import { NumberField } from './NumberField';

/** below this a grid has no room for a search. */
const minSide = 2;

interface MapPanelProps {
  lab: Lab;
  state: LabState;
  maxSide: number;
}

export function MapPanel({ lab, state, maxSide }: MapPanelProps) {
  const { map, preset } = state;
  return (
    <section className="panel" aria-labelledby="map-heading">
      <h2 id="map-heading">map</h2>
      <label className="field">
        <span>preset</span>
        <select
          value={preset ?? ''}
          onChange={(event) => lab.loadPreset(event.currentTarget.value as PresetId)}
        >
          {preset === null && (
            <option value="" disabled>
              your own map
            </option>
          )}
          {presets.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <p className="explanation">
        {preset === null ? 'edited. choosing a preset replaces it.' : findPreset(preset).about}
      </p>
      <div className="size">
        <NumberField
          label="width"
          value={map.width}
          min={minSide}
          max={maxSide}
          onCommit={(width) => lab.edit((current) => resizeMap(current, width, current.height))}
        />
        <NumberField
          label="height"
          value={map.height}
          min={minSide}
          max={maxSide}
          onCommit={(height) => lab.edit((current) => resizeMap(current, current.width, height))}
        />
      </div>
      <p className="hint">
        {minSide} to {maxSide} cells a side. a smaller size cuts the map on the right and the
        bottom.
      </p>
    </section>
  );
}
