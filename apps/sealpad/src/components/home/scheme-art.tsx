/** What each signature rests on: a lattice of points, a tree of hashes, the stroke of a pen. */
export function Lattice() {
  const dots = [];
  for (let r = 0; r < 9; r++)
    for (let c = 0; c < 9; c++) {
      const depth = 0.45 + r * 0.085;
      dots.push(<circle key={`${r}-${c}`} cx={160 + (c - 4) * 31 * depth + (r - 4) * 3} cy={38 + r * r * 1.9 + r * 10} r={1.8 + 4.6 * depth * depth} fill="url(#pearl)" />);
    }
  return (
    <svg viewBox="0 0 320 270" aria-hidden="true">
      <defs>
        <radialGradient id="pearl" cx="0.35" cy="0.3" r="0.75">
          <stop offset="0" stopColor="#fff" /><stop offset="0.35" stopColor="#b9d2ff" /><stop offset="1" stopColor="#1b3fae" />
        </radialGradient>
        <radialGradient id="ember" cx="0.35" cy="0.3" r="0.75">
          <stop offset="0" stopColor="#fff" /><stop offset="0.35" stopColor="#ff9c7d" /><stop offset="1" stopColor="#d62c08" />
        </radialGradient>
      </defs>
      {dots}
      <path d="M158 92 L186 131" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
      <circle cx="157" cy="85" r="8" fill="url(#ember)" /><circle cx="189" cy="136" r="12" fill="url(#ember)" />
    </svg>
  );
}

export function HashTree() {
  const rows = [1, 2, 4, 8];
  const at = (row: number, i: number) => [((i + 0.5) * 300) / rows[row]! + 10, 40 + row * 62] as const;
  return (
    <svg viewBox="0 0 320 270" aria-hidden="true">
      <defs>
        <radialGradient id="drop" cx="0.35" cy="0.3" r="0.75">
          <stop offset="0" stopColor="#fff" /><stop offset="0.4" stopColor="#ffc9b8" /><stop offset="1" stopColor="#a31b00" />
        </radialGradient>
      </defs>
      {rows.slice(1).flatMap((n, k) => Array.from({ length: n }, (_, i) => {
        const [x, y] = at(k + 1, i);
        const [px, py] = at(k, i >> 1);
        return <path key={`${k}-${i}`} d={`M${px} ${py}C${px} ${py + 34} ${x} ${y - 34} ${x} ${y}`} fill="none" stroke="#fff" strokeOpacity="0.75" strokeWidth="2.5" />;
      }))}
      {rows.flatMap((n, k) => Array.from({ length: n }, (_, i) => {
        const [x, y] = at(k, i);
        return <circle key={`${k}-${i}`} cx={x} cy={y} r={27 - k * 5} fill="url(#drop)" />;
      }))}
    </svg>
  );
}

export function PenStroke() {
  return (
    <svg viewBox="0 0 320 270" aria-hidden="true">
      <defs>
        <linearGradient id="ink" x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0" stopColor="#fff" /><stop offset="0.5" stopColor="#8ff0d3" /><stop offset="1" stopColor="#067a63" />
        </linearGradient>
      </defs>
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d="M30 176c38-92 84-128 92-98 9 34-66 124-34 128 30 4 60-96 86-96 20 0-18 70 6 72 22 2 32-52 52-52 16 0-4 42 14 44 14 1 24-14 44-22" stroke="#04443c" strokeOpacity="0.35" strokeWidth="19" transform="translate(5 9)" />
        <path d="M30 176c38-92 84-128 92-98 9 34-66 124-34 128 30 4 60-96 86-96 20 0-18 70 6 72 22 2 32-52 52-52 16 0-4 42 14 44 14 1 24-14 44-22" stroke="url(#ink)" strokeWidth="18" />
        <path d="M33 169c38-88 80-120 86-94" stroke="#fff" strokeOpacity="0.8" strokeWidth="3.5" />
      </g>
    </svg>
  );
}
