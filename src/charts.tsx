import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { ACCENT, compact, MIX, MONTHS, num, type Num } from "./data";
import { DataDetails, Table } from "./ui";

/** Largeur réelle du conteneur : le SVG est dessiné à l'échelle 1, le texte garde sa taille. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    if (ref.current) o.observe(ref.current);
    return () => o.disconnect();
  }, []);
  return [ref, w] as const;
}

/** Mois survolé ou choisi au clavier. */
function useMonth(L: number, band: number) {
  const [hover, setHover] = useState<number | null>(null);
  const events = {
    tabIndex: 0,
    onPointerMove: (e: PointerEvent<SVGSVGElement>) => {
      const i = Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left - L) / band);
      setHover(i >= 0 && i < 12 ? i : null);
    },
    onPointerLeave: () => setHover(null), onBlur: () => setHover(null),
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      e.preventDefault();
      const right = e.key === "ArrowRight";
      setHover((h) => Math.max(0, Math.min(11, (h ?? (right ? -1 : 12)) + (right ? 1 : -1))));
    },
  };
  return [hover, events] as const;
}

export function ticks(max: number, n = 4) {
  const raw = max / n, p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => s >= raw)!;
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step);
}

type Pt = [number, number];
/** Courbe lissée sans dépassement : elle ne monte jamais plus haut que les points. */
function smooth(p: Pt[], start = "M") {
  return p.map(([x, y], i) => {
    if (!i) return `${start}${x} ${y}`;
    const [a, b] = p[i - 1], m = (a + x) / 2;
    return `C${m} ${b} ${m} ${y} ${x} ${y}`;
  }).join("");
}

export interface Series { name: string; color: string; values: Num[] }

export function Legend({ series }: { series: { name: string; color: string }[] }) {
  return <ul className="legend">{series.map((s) => <li key={s.name}><i style={{ background: s.color }} />{s.name}</li>)}</ul>;
}

function Tip({ x, width, title, rows }: { x: number; width: number; title: string; rows: { name: string; color?: string; value: string }[] }) {
  return (
    <div className="tip" style={x > width / 2 ? { right: width - x + 14 } : { left: x + 14 }}>
      <p>{title}</p>
      {rows.map((r) => <div key={r.name}><span><i style={{ background: r.color ?? "transparent" }} />{r.name}</span><b>{r.value}</b></div>)}
    </div>
  );
}

function monthTable(series: Series[], digits: number) {
  return (
    <DataDetails>
      <Table rows={MONTHS.map((m, i) => ({ m, i }))} cols={[
        { head: "Month", cell: (r) => r.m },
        ...series.map((s) => ({ head: s.name, num: true, cell: (r: { i: number }) => num(s.values[r.i], digits) })),
      ]} />
    </DataDetails>
  );
}

/** Graphique mensuel : colonnes en capsule ou courbes. Un seul axe. `peak` : mois mis en avant. `miss` : sur une courbe, les mois à marquer d'une croix. */
export function Monthly(p: {
  series: Series[]; kind: "stack" | "line"; unit: string; height?: number; digits?: number;
  min?: number; max?: number; target?: { value: number; label: string }; peak?: number; miss?: (v: number) => boolean;
}) {
  const [ref, w] = useWidth();
  const uid = useId().replace(/[^\w-]/g, "");
  const H = p.height ?? 240, L = 44, R = p.target ? 70 : 8, T = 14, B = 26, d = p.digits ?? 0;
  const band = (w - L - R) / 12, cx = (i: number) => L + band * (i + 0.5);
  const [hover, events] = useMonth(L, band);
  const stacks = MONTHS.map((_, i) => p.series.reduce((s, x) => s + (x.values[i] ?? 0), 0));
  const top = p.max ?? Math.max(p.kind === "stack" ? Math.max(...stacks) : 0, ...p.series.flatMap((s) => s.values.map((v) => v ?? 0)));
  const lo = p.min ?? 0;
  const tk = p.min != null ? Array.from({ length: 5 }, (_, i) => lo + ((top - lo) * i) / 4) : ticks(top);
  const hi = tk[tk.length - 1];
  const y = (v: number) => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
  const bar = Math.min(26, band * 0.62);
  const tipRows = (i: number) => [
    ...p.series.map((s) => ({ name: s.name, color: p.peak === i && p.kind === "stack" ? ACCENT : s.color, value: num(s.values[i], d) })),
    ...(p.kind === "stack" && p.series.length > 1 ? [{ name: "Total", value: num(stacks[i], d) }] : []),
    ...(p.target ? [{ name: p.target.label, value: num(p.target.value, d) }] : []),
  ];
  return (
    <div className="chart">
      {p.series.length > 1 && <Legend series={p.series} />}
      <div ref={ref} className="plot" style={{ height: H }}>
        {w > 0 && (
          <svg width={w} height={H} role="img" aria-label={`${p.series.map((s) => s.name).join(", ")}, per month, in ${p.unit}. Use the left and right arrow keys to read the values.`} {...events}>
            {tk.map((t) => (
              <g key={t}>
                <line x1={L} x2={w - R} y1={y(t)} y2={y(t)} className="rule" />
                <text x={L - 10} y={y(t) + 4} textAnchor="end">{p.min != null ? num(t, Number.isInteger(t) ? 0 : 1) : compact(t)}</text>
              </g>
            ))}
            {MONTHS.map((m, i) => (band > 40 || i % 2 === 0) && <text key={m} x={cx(i)} y={H - 6} textAnchor="middle" className={hover === i || p.peak === i ? "strong" : undefined}>{m}</text>)}
            {p.target && <>
              <line x1={L} x2={w - R} y1={y(p.target.value)} y2={y(p.target.value)} className="target" />
              <text x={w - R + 8} y={y(p.target.value) + 4} className="strong">{p.target.label} {num(p.target.value, Number.isInteger(p.target.value) ? 0 : 1)}</text>
            </>}
            {p.kind === "line" && hover != null && <line x1={cx(hover)} x2={cx(hover)} y1={T} y2={H - B} className="cross" />}
            {p.kind === "stack" ? MONTHS.map((_, i) => {
              let base = 0;
              const x = cx(i) - bar / 2, yTop = y(stacks[i]), h = Math.max(0, y(0) - yTop), id = `${uid}c${i}`;
              return (
                <g key={i} opacity={hover == null || hover === i ? 1 : 0.45}>
                  <rect x={x} y={T} width={bar} height={y(0) - T} rx={bar / 2} className="track" />
                  <clipPath id={id}><rect x={x} y={yTop} width={bar} height={h} rx={Math.min(bar / 2, h / 2)} /></clipPath>
                  <g clipPath={`url(#${id})`}>
                    {p.series.map((s, j) => {
                      const v = s.values[i] ?? 0, y0 = y(base), y1 = y((base += v));
                      return <rect key={s.name} x={x} y={y1} width={bar} height={Math.max(0, y0 - y1 - (j ? 2 : 0))} fill={p.peak === i ? ACCENT : s.color} />;
                    })}
                  </g>
                </g>
              );
            }) : p.series.map((s, j) => {
              const pts = s.values.map((v, i) => [cx(i), y(v ?? lo)] as Pt), id = `${uid}w${j}`;
              return (
                <g key={s.name}>
                  <linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={s.color} stopOpacity=".26" /><stop offset="1" stopColor={s.color} stopOpacity="0" /></linearGradient>
                  {p.series.length === 1 && lo === 0 && <path d={`${smooth(pts)}L${cx(11)} ${y(lo)}L${cx(0)} ${y(lo)}Z`} fill={`url(#${id})`} />}
                  <path d={smooth(pts)} fill="none" stroke={s.color} strokeWidth={2.4} strokeLinecap="round" />
                  {p.miss && pts.map(([x, v], i) => (p.miss!(s.values[i] ?? lo)
                    ? <g key={i} transform={`translate(${x} ${v})`} className="miss"><circle r={8} /><path d="M-3.5-3.5 3.5 3.5M3.5-3.5-3.5 3.5" /></g>
                    : <circle key={i} cx={x} cy={v} r={4} fill={s.color} className="ring" />))}
                  {hover != null && !p.miss?.(s.values[hover] ?? lo) && <circle cx={cx(hover)} cy={y(s.values[hover] ?? lo)} r={4.5} fill={s.color} className="ring" />}
                </g>
              );
            })}
          </svg>
        )}
        {hover != null && <Tip x={cx(hover)} width={w} title={MONTHS[hover]} rows={tipRows(hover)} />}
      </div>
      {monthTable(p.series, d)}
    </div>
  );
}

/** Deux flux en miroir autour des mois : entrées au-dessus, sorties au-dessous, même échelle. */
export function Mirror({ up, down, unit, height = 270, upLabel, downLabel }: {
  up: Series[]; down: Series[]; unit: string; height?: number; upLabel: string; downLabel: string;
}) {
  const [ref, w] = useWidth();
  const L = 44, R = 8, mid = height / 2, gap = 15;
  const band = (w - L - R) / 12, cx = (i: number) => L + band * (i + 0.5);
  const [hover, events] = useMonth(L, band);
  const tot = (s: Series[], i: number) => s.reduce((a, x) => a + (x.values[i] ?? 0), 0);
  const tk = ticks(Math.max(...MONTHS.flatMap((_, i) => [tot(up, i), tot(down, i)])), 2);
  const amp = (mid - gap - 8) / tk[tk.length - 1];
  const bands = (s: Series[], dir: 1 | -1) => {
    const at = (j: number) => MONTHS.map((_, i) => [cx(i), mid + dir * (gap + tot(s.slice(0, j), i) * amp)] as Pt);
    return s.map((x, j) => <path key={x.name} d={`${smooth(at(j + 1))}${smooth(at(j).reverse(), "L")}Z`} fill={x.color} className="sheet" />);
  };
  return (
    <div className="chart">
      <div ref={ref} className="plot" style={{ height }}>
        {w > 0 && (
          <svg width={w} height={height} role="img" aria-label={`${upLabel} above, ${downLabel} below, per month, in ${unit}. Use the left and right arrow keys to read the values.`} {...events}>
            {[-1, 1].map((s) => tk.map((t) => (
              <g key={`${s}${t}`}>
                <line x1={L} x2={w - R} y1={mid + s * (gap + t * amp)} y2={mid + s * (gap + t * amp)} className="rule" />
                {t > 0 && <text x={L - 10} y={mid + s * (gap + t * amp) + 4} textAnchor="end">{compact(t)}</text>}
              </g>
            )))}
            {bands(up, -1)}{bands(down, 1)}
            {MONTHS.map((m, i) => (band > 40 || i % 2 === 0) && <text key={m} x={cx(i)} y={mid + 4} textAnchor="middle" className={hover === i ? "strong" : undefined}>{m}</text>)}
            {hover != null && <><line x1={cx(hover)} x2={cx(hover)} y1={8} y2={mid - gap} className="cross" /><line x1={cx(hover)} x2={cx(hover)} y1={mid + gap} y2={height - 8} className="cross" /></>}
          </svg>
        )}
        {hover != null && <Tip x={cx(hover)} width={w} title={MONTHS[hover]} rows={[
          ...(up.length > 1 ? [{ name: upLabel, value: num(tot(up, hover)) }] : []), ...up.map((s) => ({ name: s.name, color: s.color, value: num(s.values[hover]) })),
          ...(down.length > 1 ? [{ name: downLabel, value: num(tot(down, hover)) }] : []), ...down.map((s) => ({ name: s.name, color: s.color, value: num(s.values[hover]) })),
        ]} />}
      </div>
      {monthTable([...up, ...down], 0)}
    </div>
  );
}

/** Un trait par salarié, une couleur par métier. */
export function Crew({ staff, tall }: { staff: { id: string; label: string; employees: Num }[]; tall?: boolean }) {
  return (
    <div className={tall ? "crew tall" : "crew"} role="img" aria-label={staff.map((s) => `${s.label} ${num(s.employees)}`).join(", ")}>
      {staff.map((s, i) => <span key={s.id} title={`${s.label}: ${num(s.employees)}`} style={{ "--n": s.employees ?? 0, color: MIX[i % MIX.length] } as CSSProperties}>{Array.from({ length: s.employees ?? 0 }, (_, k) => <i key={k} />)}</span>)}
    </div>
  );
}

/** Barre graduée : des traits verticaux, remplis jusqu'à la valeur. */
export function Ticks({ share, color = ACCENT }: { share: number; color?: string }) {
  return <span className="ticks" aria-hidden="true"><i style={{ width: `${Math.max(0, Math.min(1, share)) * 100}%`, "--tick": color } as CSSProperties} /></span>;
}

/** Barres horizontales classées, valeur toujours écrite. */
export function Bars({ rows, fmt, label }: { rows: { name: ReactNode; key: string; value: number; color?: string; detail?: string }[]; fmt: (v: number) => string; label: string }) {
  const max = Math.max(...rows.map((r) => r.value), 1e-9);
  return (
    <ul className="bars" aria-label={label}>
      {rows.map((r) => (
        <li key={r.key}>
          <span className="bars-name">{r.color && <i style={{ background: r.color }} />}{r.name}</span>
          <span className="bars-value">{r.detail && <small>{r.detail}</small>}<b>{fmt(r.value)}</b></span>
          <Ticks share={r.value / max} color={r.color ?? "#fff"} />
        </li>
      ))}
    </ul>
  );
}

/** Demi-cadran gradué, découpé en parts. */
export function Gauge({ parts, value, caption }: { parts: { key: string; value: number; color: string }[]; value: string; caption: string }) {
  const n = 60, total = parts.reduce((s, p) => s + p.value, 0);
  const at = (f: number) => { let acc = 0; return parts.find((p) => (acc += p.value / total) >= f - 1e-9) ?? parts[parts.length - 1]; };
  return (
    <svg className="gauge" viewBox="-150 -142 300 152" aria-hidden="true">
      {Array.from({ length: n + 1 }, (_, i) => {
        const a = Math.PI * (1 + i / n), r = i % 10 === 0 ? 110 : 117;
        return <line key={i} x1={136 * Math.cos(a)} y1={136 * Math.sin(a)} x2={r * Math.cos(a)} y2={r * Math.sin(a)} stroke={at(i / n).color} style={{ animationDelay: `${i * 10}ms` }} />;
      })}
      <text y={-26} className="gauge-value">{value}</text><text y={-2} className="gauge-caption">{caption}</text>
    </svg>
  );
}

const GLYPHS: Record<string, string> = {
  "0": "01110 10001 10011 10101 11001 10001 01110", "1": "00100 01100 00100 00100 00100 00100 01110", "2": "01110 10001 00001 00010 00100 01000 11111",
  "3": "11111 00010 00100 00010 00001 10001 01110", "4": "00010 00110 01010 10010 11111 00010 00010", "5": "11111 10000 11110 00001 00001 10001 01110",
  "6": "00110 01000 10000 11110 10001 10001 01110", "7": "11111 00001 00010 00100 01000 01000 01000", "8": "01110 10001 10001 01110 10001 10001 01110",
  "9": "01110 10001 10001 01111 00001 00010 01100", "€": "00111 01000 11110 01000 11110 01000 00111", ",": "00 00 00 00 01 01 10", ".": "0 0 0 0 0 0 1", "-": "000 000 000 111 000 000 000", " ": "0 0 0 0 0 0 0",
};
const LETTERS: Record<string, string> = {
  A: "01110 10001 10001 11111 10001 10001 10001", B: "11110 10001 10001 11110 10001 10001 11110", C: "01110 10001 10000 10000 10000 10001 01110",
  D: "11110 10001 10001 10001 10001 10001 11110", E: "11111 10000 10000 11110 10000 10000 11111", F: "11111 10000 10000 11110 10000 10000 10000",
  G: "01110 10001 10000 10111 10001 10001 01110", H: "10001 10001 10001 11111 10001 10001 10001", I: "111 010 010 010 010 010 111",
  J: "00111 00010 00010 00010 00010 10010 01100", K: "10001 10010 10100 11000 10100 10010 10001", L: "10000 10000 10000 10000 10000 10000 11111",
  M: "10001 11011 10101 10101 10001 10001 10001", N: "10001 11001 10101 10101 10011 10001 10001", O: "01110 10001 10001 10001 10001 10001 01110",
  P: "11110 10001 10001 11110 10000 10000 10000", Q: "01110 10001 10001 10001 10101 10010 01101", R: "11110 10001 10001 11110 10100 10010 10001",
  S: "01111 10000 10000 01110 00001 00001 11110", T: "11111 00100 00100 00100 00100 00100 00100", U: "10001 10001 10001 10001 10001 10001 01110",
  V: "10001 10001 10001 10001 10001 01010 00100", W: "10001 10001 10001 10101 10101 11011 10001", X: "10001 10001 01010 00100 01010 10001 10001",
  Y: "10001 10001 01010 00100 00100 00100 00100", Z: "11111 00001 00010 00100 01000 10000 11111",
};
function matrix(text: string) {
  let x = 0;
  const dots: { c: number; r: number; on: boolean }[] = [];
  for (const ch of text.replace(/\s/g, " ")) {
    const g = (GLYPHS[ch] ?? LETTERS[ch.normalize("NFD")[0].toUpperCase()] ?? GLYPHS[" "]).split(" ").filter(Boolean);
    g.forEach((row, r) => [...row].forEach((v, k) => dots.push({ c: x + k, r, on: v === "1" })));
    x += g[0].length + 1;
  }
  return { dots, cols: x - 1 };
}

/** Nombre en matrice de points, comme un afficheur de quai. */
export function DotNumber({ text }: { text: string }) {
  const { dots, cols } = matrix(text);
  return (
    <svg className="dots" viewBox={`0 0 ${cols} 7`} style={{ "--cols": cols } as CSSProperties} role="img" aria-label={text}>
      {dots.map((d) => <circle key={`${d.c}-${d.r}`} cx={d.c + 0.5} cy={d.r + 0.5} r={0.37} className={d.on ? "on" : undefined} style={{ animationDelay: `${d.c * 9}ms` }} />)}
    </svg>
  );
}

/** Titre de la page de garde : un grand tableau de points éteints, le mot s'y allume. `--pas` est la taille d'un point. */
export function DotBoard({ text }: { text: string }) {
  const { dots, cols } = matrix(text);
  return (
    <span className="board" style={{ "--cols": cols, "--dec": cols % 2 ? 0 : 0.5 } as CSSProperties}>
      <svg viewBox={`0 0 ${cols} 7`} role="img" aria-label={text}>
        {dots.filter((d) => d.on).map((d) => <circle key={`${d.c}-${d.r}`} cx={d.c + 0.5} cy={d.r + 0.5} r={0.4} style={{ animationDelay: `${250 + d.c * 22 + d.r * 14}ms` }} />)}
      </svg>
    </span>
  );
}
