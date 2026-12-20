const entries = [
  ['start', 'start, S'],
  ['goal', 'goal, G'],
  ['wall', 'wall'],
  ['terrain', 'terrain, by weight'],
  ['frontier', 'frontier'],
  ['visited', 'visited'],
  ['path', 'final path'],
] as const;

export function Legend() {
  return (
    <ul className="legend" aria-label="legend">
      {entries.map(([id, name]) => (
        <li key={id}>
          <span className={`swatch swatch-${id}`} aria-hidden="true" />
          {name}
        </li>
      ))}
    </ul>
  );
}
