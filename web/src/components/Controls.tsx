/** steps a second, slow enough to follow and fast enough for the largest grid. */
export const speeds = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000] as const;

interface ControlsProps {
  playing: boolean;
  step: number;
  steps: number;
  frontierSize: number;
  /** an index into `speeds` */
  speed: number;
  onPlayPause(): void;
  onStep(): void;
  onRestart(): void;
  onFinish(): void;
  onSpeed(speed: number): void;
}

export function Controls({
  playing,
  step,
  steps,
  frontierSize,
  speed,
  onPlayPause,
  onStep,
  onRestart,
  onFinish,
  onSpeed,
}: ControlsProps) {
  const rate = `${speeds[speed]} steps/s`;
  return (
    <div className="controls" role="group" aria-label="replay controls">
      <button type="button" className="primary" onClick={onPlayPause}>
        {playing ? 'pause' : 'play'}
      </button>
      <button type="button" onClick={onStep} disabled={step >= steps}>
        step
      </button>
      <button type="button" onClick={onRestart} disabled={step === 0}>
        restart
      </button>
      <button type="button" onClick={onFinish} disabled={step >= steps}>
        finish
      </button>
      <label>
        <span>speed</span>
        <input
          type="range"
          min={0}
          max={speeds.length - 1}
          value={speed}
          aria-valuetext={rate}
          onChange={(event) => onSpeed(Number(event.currentTarget.value))}
        />
        <output className="rate">{rate}</output>
      </label>
      <output className="progress" aria-live="off">
        step {step} of {steps} · frontier {frontierSize} · visited {step}
      </output>
    </div>
  );
}
