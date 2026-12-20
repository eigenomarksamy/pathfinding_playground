import { algorithms, type Algorithm, type SearchRun } from '../engine/engine';
import { algorithmNames, formatComputeTime, formatCost } from '../content/explain';
import type { Runs } from '../simulation/lab';

interface MetricsProps {
  runs: Runs;
  selected: Algorithm;
}

// Dijkstra's path is the cheapest, so any more than its cost is the price of not counting costs.
function cost(run: SearchRun, minimum: SearchRun): string {
  if (run.outcome !== 'found') {
    return '–';
  }
  const extra = minimum.outcome === 'found' ? run.pathCost - minimum.pathCost : 0;
  return extra > 0
    ? `${formatCost(run.pathCost)} (+${formatCost(extra)})`
    : formatCost(run.pathCost);
}

export function Metrics({ runs, selected }: MetricsProps) {
  return (
    <section className="metrics" aria-labelledby="metrics-heading">
      <h2 id="metrics-heading">the three on this map</h2>
      {/* focusable, so a narrow screen's table scrolls by keyboard */}
      <div className="scroll" tabIndex={0} role="region" aria-labelledby="metrics-heading">
        <table>
          <thead>
            <tr>
              <th scope="col">algorithm</th>
              <th scope="col">result</th>
              <th scope="col">path cost</th>
              <th scope="col">path length</th>
              <th scope="col">expanded</th>
              <th scope="col">compute time</th>
            </tr>
          </thead>
          <tbody>
            {algorithms.map((algorithm) => {
              const run = runs[algorithm];
              const shown = algorithm === selected;
              return (
                <tr key={algorithm} className={shown ? 'shown' : undefined}>
                  <th scope="row">
                    {algorithmNames[algorithm]}
                    {shown && <span className="tag">shown</span>}
                  </th>
                  <td>{run.outcome}</td>
                  <td>{cost(run, runs.dijkstra)}</td>
                  <td>{run.outcome === 'found' ? run.pathLength : '–'}</td>
                  <td>{run.expanded}</td>
                  <td>{formatComputeTime(run.computeTimeMs)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="hint">
        each ran on the same map with the same costs. (+) is what a path costs over the minimum.
        expanded counts cells. the compute time is the C++ search’s own, recording its steps
        included, and has nothing to do with the replay’s speed. it varies a little from run to run.
      </p>
    </section>
  );
}
