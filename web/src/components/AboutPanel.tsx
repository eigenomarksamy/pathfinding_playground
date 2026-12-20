export const sourceUrl = 'https://github.com/eigenomarksamy/pathfinding_playground';

interface AboutPanelProps {
  engineVersion: string;
}

export function AboutPanel({ engineVersion }: AboutPanelProps) {
  return (
    <aside className="panel about" aria-labelledby="about-heading">
      <h2 id="about-heading">about</h2>
      <p>
        an interactive laboratory for graph search: build a map, pick a solver, watch its decisions
        step by step, and compare how algorithms find a route.
      </p>
      <p>
        the searches run in a C++20 engine, compiled to WebAssembly. each records its steps, and the
        map replays them. there is no server, and nothing you draw leaves the browser.
      </p>
      <dl>
        <dt>engine</dt>
        <dd>{engineVersion}</dd>
        <dt>source</dt>
        <dd>
          <a href={sourceUrl} target="_blank" rel="noopener noreferrer">
            github.com/eigenomarksamy/pathfinding_playground
          </a>
        </dd>
      </dl>
    </aside>
  );
}
