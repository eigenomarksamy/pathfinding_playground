import { useEffect, useState, useSyncExternalStore } from 'react';

import type { Engine } from '../engine/engine';
import { summary } from '../content/explain';
import { clearMap, type Tool } from '../map/edit';
import { advance, initialClock } from '../simulation/clock';
import { createLab } from '../simulation/lab';
import { AboutPanel } from './AboutPanel';
import { Controls, speeds } from './Controls';
import { EditTools } from './EditTools';
import { prefersReducedMotion } from './hooks';
import { Legend } from './Legend';
import { MapCanvas } from './MapCanvas';
import { MapPanel } from './MapPanel';
import { Metrics } from './Metrics';
import { SearchPanel } from './SearchPanel';

const defaultSpeed = speeds.indexOf(100);
const defaultWeight = 5;

interface PlaygroundProps {
  engine: Engine;
}

export function Playground({ engine }: PlaygroundProps) {
  // with reduced motion asked for, the first run is shown whole, and nothing moves until play.
  const [lab] = useState(() => createLab(engine, { animate: !prefersReducedMotion() }));
  const state = useSyncExternalStore(lab.subscribe, lab.getState);
  const [tool, setTool] = useState<Tool>('wall');
  const [weight, setWeight] = useState(defaultWeight);
  const [speed, setSpeed] = useState(defaultSpeed);

  const { map, algorithm, runs, replay, step, playing } = state;
  const run = runs[algorithm];
  const over = step >= replay.steps;

  // the replay steps on a fixed clock, apart from the display's frame rate.
  useEffect(() => {
    if (!playing) {
      return undefined;
    }
    let clock = initialClock;
    let last: number | null = null;
    let frame = requestAnimationFrame(function tick(now) {
      if (last !== null) {
        const due = advance(clock, now - last, speeds[speed] as number);
        clock = due.state;
        lab.advance(due.steps);
      }
      last = now;
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [lab, playing, speed]);

  return (
    <>
      <section className="stage" aria-label="playground">
        <EditTools
          tool={tool}
          weight={weight}
          maxWeight={engine.maxWeight}
          onTool={setTool}
          onWeight={setWeight}
          onClear={() => lab.edit(clearMap)}
        />
        <MapCanvas
          map={map}
          replay={replay}
          step={step}
          path={over && run.outcome === 'found' ? run.path : null}
          tool={tool}
          weight={weight}
          maxWeight={engine.maxWeight}
          onEdit={lab.edit}
        />
        <Legend />
        <Controls
          playing={playing}
          step={step}
          steps={replay.steps}
          frontierSize={replay.frontierSize(step)}
          speed={speed}
          onPlayPause={lab.togglePlaying}
          onStep={lab.stepOnce}
          onRestart={lab.restart}
          onFinish={lab.finish}
          onSpeed={setSpeed}
        />
        {state.error !== null && (
          <p className="error" role="alert">
            {state.error}
          </p>
        )}
        <p className="result" role="status">
          {over ? summary(algorithm, run) : ''}
        </p>
        <Metrics runs={runs} selected={algorithm} />
      </section>
      <div className="side">
        <MapPanel lab={lab} state={state} maxSide={engine.maxSide} />
        <SearchPanel
          lab={lab}
          state={state}
          heuristic={engine.defaultHeuristic(state.movement)}
          maxCells={engine.maxSide ** 2}
        />
        <AboutPanel engineVersion={engine.version} />
      </div>
    </>
  );
}
