// Christmas: a string of lights that follows a wave, with bulbs on it and ornaments strung on it.
// Shared by the Music room and the Visual Novel pages. Only shown under the Christmas theme (christmas-pages.css).
const STRAND_H = 40;
export const strandY = (p) => 12 + 6 * Math.sin((p / 100) * Math.PI * 3);
const BULB_COLOURS = ["#ffd27a", "#ff6b8a", "#f3ecff", "#7fd6a8"];

export function XmasStrand({ names = [], className = "", bulbs = true }) {
  const pts = [];
  for (let p = 0; p <= 100; p += 2) pts.push(`${p},${strandY(p).toFixed(2)}`);
  const bulbPoints = Array.from({ length: 17 }, (_, i) => i * 6.25);
  const hang = names.map((n, i) => [n, ((i + 0.5) / names.length) * 100]);
  return (
    <div className={`xmas-strand-box ${className}`} aria-hidden="true">
      <svg viewBox={`0 0 100 ${STRAND_H}`} preserveAspectRatio="none"><polyline points={pts.join(" ")} /></svg>
      {bulbs && bulbPoints.map((p, i) => (
        <span key={p} className="xmas-strand-bulb" style={{ left: `${p}%`, top: `${strandY(p).toFixed(2)}px`, background: BULB_COLOURS[i % BULB_COLOURS.length] }} />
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
