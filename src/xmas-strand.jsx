// Christmas: a string of lights that follows a wave, with bulbs on it and ornaments strung on it.
// Shared by the Music room and the Visual Novel pages. Only shown under the Christmas theme (christmas-pages.css).
const STRAND_H = 40;
export const strandY = (p) => 12 + 6 * Math.sin((p / 100) * Math.PI * 3);
const BULB_COLOURS = ["#ffd27a", "#ff6b8a", "#f3ecff", "#d9a441"];

export function XmasStrand({ names = [], className = "", bulbs = true }) {
  const pts = [];
  for (let p = 0; p <= 100; p += 2) pts.push(`${p.toFixed(1)} ${strandY(p).toFixed(2)}`);
  const bulbPoints = Array.from({ length: 17 }, (_, i) => i * 6.25);
  const hang = names.map((n, i) => [n, ((i + 0.5) / names.length) * 100]);
  return (
    <div className={`xmas-strand-box ${className}`} aria-hidden="true">
      <svg className="xmas-wire" viewBox={`0 0 100 ${STRAND_H}`} preserveAspectRatio="none"><path d={`M${pts.join(" L")}`} /></svg>
      {bulbs && bulbPoints.map((p, i) => (
        <span
          key={p}
          className="xmas-bulb"
          style={{
            "--x": p,
            "--half": "3.5px",
            "--size": "7px",
            "--c": BULB_COLOURS[i % BULB_COLOURS.length],
            "--dur": `${(2 + (i % 5) * 0.35).toFixed(2)}s`,
            "--delay": `${(-((i * 0.37) % 3)).toFixed(2)}s`,
            bottom: `${(STRAND_H - strandY(p) - 3.5).toFixed(2)}px`,
          }}
        />
      ))}
      {hang.map(([n, p]) => (
        <span key={n} className="xmas-strand-orn" style={{ left: `${p}%`, top: `${(strandY(p) - 13).toFixed(2)}px`, backgroundImage: `url(/christmas/deco/${n})` }} />
      ))}
    </div>
  );
}

// A row of small ornaments (file names from /christmas/deco), placed inside an element.
export function XmasOrnRow({ names, className = "" }) {
  return (
    <span className={`xmas-row ${className}`} aria-hidden="true">
      {names.map((n) => <span key={n} className="xmas-row-o" style={{ backgroundImage: `url(/christmas/deco/${n})` }} />)}
    </span>
  );
}

// Soft decoration for a whole visual-novel player page: a few slow snowflakes drifting down, and a faint light
// sweep across the page. Fixed positions (no randomness) so the page looks the same each time it opens.
const SOFT_FLAKES = [
  [6, 5, 16, 0], [15, 4, 21, -7], [24, 6, 18, -3], [33, 4, 24, -11], [42, 5, 19, -5], [51, 7, 22, -14],
  [60, 4, 17, -9], [69, 5, 23, -2], [78, 6, 20, -12], [87, 4, 18, -6], [93, 5, 25, -16], [11, 3, 26, -4],
];
export function XmasSoftSnow() {
  return (
    <span className="xmas-vn-soft" aria-hidden="true">
      <span className="xmas-vn-soft-glow" />
      {SOFT_FLAKES.map(([x, size, dur, delay]) => (
        <span key={x} className="xmas-vn-soft-flake" style={{ left: `${x}%`, width: `${size}px`, height: `${size}px`, animationDuration: `${dur}s, ${dur * 0.4}s`, animationDelay: `${delay}s, ${delay * 0.5}s` }} />
      ))}
    </span>
  );
}
