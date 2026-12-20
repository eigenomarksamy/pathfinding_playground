import { algorithms, movements, type Algorithm, type Heuristic } from '../engine/engine';
import {
  algorithmNames,
  bfsLimitation,
  explanations,
  heuristicNotes,
  movementNames,
  movementPolicies,
} from '../content/explain';
import type { Lab, LabState } from '../simulation/lab';
import { NumberField } from './NumberField';

interface SearchPanelProps {
  lab: Lab;
  state: LabState;
  /** the heuristic A* uses for the movement */
  heuristic: Heuristic;
  /** the cells of the largest grid, which no run expands more of */
  maxCells: number;
}

export function SearchPanel({ lab, state, heuristic, maxCells }: SearchPanelProps) {
  const { algorithm, movement, map, runs } = state;
  const explanation = explanations[algorithm];
  const notes: Readonly<Record<Algorithm, string | null>> = {
    bfs: bfsLimitation(map, movement, runs.bfs, runs.dijkstra),
    dijkstra: null,
    a_star: heuristicNotes[heuristic],
  };
  const note = notes[algorithm];

  return (
    <section className="panel" aria-labelledby="search-heading">
      <h2 id="search-heading">search</h2>
      <fieldset>
        <legend>algorithm</legend>
        <div className="choices">
          {algorithms.map((id) => (
            <label key={id} className="choice">
              <input
                type="radio"
                name="algorithm"
                checked={id === algorithm}
                onChange={() => lab.setAlgorithm(id)}
              />
              {algorithmNames[id]}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="explanation">
        <p>{explanation.how}</p>
        <p>
          <strong>when to use it:</strong> {explanation.when}
        </p>
        {note !== null && <p className="note">{note}</p>}
      </div>
      <fieldset>
        <legend>movement</legend>
        <div className="choices">
          {movements.map((id) => (
            <label key={id} className="choice">
              <input
                type="radio"
                name="movement"
                checked={id === movement}
                onChange={() => lab.setMovement(id)}
              />
              {movementNames[id]}
            </label>
          ))}
        </div>
      </fieldset>
      <p className="explanation">{movementPolicies[movement]}</p>
      <NumberField
        label="cancel after expanding"
        suffix="cells, 0 for no limit"
        value={state.expansionLimit}
        min={0}
        max={maxCells}
        onCommit={lab.setExpansionLimit}
      />
    </section>
  );
}
