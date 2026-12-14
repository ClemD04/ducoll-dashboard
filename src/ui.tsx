import { type CSSProperties, type ReactNode, useState } from "react";
import { ABSENT, day, type Check, type Fact, type Hue } from "./data";
import { Diagram } from "./Diagram";

/** Une tuile du bento. `span` : largeur sur 12 colonnes. `hue` : dégradé de couleur, sinon verre sombre. */
export function Tile(p: {
  title?: string; note?: ReactNode; source?: string; children?: ReactNode; span?: 3 | 4 | 5 | 6 | 7 | 8 | 12;
  hue?: Hue; action?: ReactNode; className?: string; as?: "section" | "li";
}) {
  const As = p.as ?? "section";
  return (
    <As className={`tile ${p.className ?? ""}`} data-hue={p.hue} style={{ "--span": p.span ?? 6 } as CSSProperties}>
      {(p.title || p.action) && <div className="tile-head">{p.title && <h2>{p.title}</h2>}{p.action}</div>}
      {p.note && <p className="note">{p.note}</p>}
      {p.children}
      {p.source && <p className="source">Source: {p.source}</p>}
    </As>
  );
}

export function Facts({ items, cols }: { cols?: boolean; items: { label: string; value: string; detail?: ReactNode; source?: string }[] }) {
  return (
    <dl className={cols ? "facts cols" : "facts"}>
      {items.map((i) => (
        <div key={i.label} title={i.source && `Source: ${i.source}`}>
          <dt>{i.label}</dt>
          <dd className={i.value === ABSENT ? "absent" : undefined}>{i.value}</dd>
          {i.detail && <dd className="detail">{i.detail}</dd>}
        </div>
      ))}
    </dl>
  );
}

export const fact = (label: string, f: Fact, fmt: (v: number | null) => string, detail?: ReactNode) =>
  ({ label, value: fmt(f.value), source: f.source, detail });

export interface Col<T> { head: string; cell: (r: T) => ReactNode; num?: boolean }
export function Table<T>({ rows, cols, caption, total }: { rows: T[]; cols: Col<T>[]; caption?: string; total?: ReactNode[] }) {
  return (
    <div className="scroll-x" tabIndex={0} role="group" aria-label={caption ?? "Table"}>
      <table>
        {caption && <caption>{caption}</caption>}
        <thead><tr>{cols.map((c) => <th key={c.head} scope="col" className={c.num ? "num" : undefined}>{c.head}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>{cols.map((c) => <td key={c.head} className={c.num ? "num" : undefined}>{c.cell(r)}</td>)}</tr>
          ))}
        </tbody>
        {total && <tfoot><tr>{total.map((c, i) => <td key={i} className={cols[i].num ? "num" : undefined}>{c}</td>)}</tr></tfoot>}
      </table>
    </div>
  );
}

export function DataDetails({ children, label = "Show the data" }: { children: ReactNode; label?: string }) {
  return <details className="data"><summary>{label}</summary>{children}</details>;
}

/** Sélecteur en pilule. */
export function Pills<T extends string | number>({ value, options, onChange, label }: {
  value: T; options: { id: T; label: ReactNode }[]; onChange: (v: T) => void; label: string;
}) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => <button key={o.id} type="button" aria-pressed={value === o.id} onClick={() => onChange(o.id)}>{o.label}</button>)}
    </div>
  );
}

export function Checks({ checks }: { checks: Check[] }) {
  if (!checks.length) return null;
  return (
    <ul className="checks">
      {checks.map((c) => (
        <li key={c.title}>
          <span className={`chip ${c.level}`}>{c.level === "manque" ? "Missing data" : "Mismatch"}</span>
          <strong>{c.title}</strong>
          <p>{c.detail}</p>
          <p className="source">Source: {c.source}</p>
        </li>
      ))}
    </ul>
  );
}

export function TabChecks({ checks, tab }: { checks: Check[]; tab: string }) {
  const own = checks.filter((c) => c.tab === tab);
  if (!own.length) return null;
  return <Tile title="To check with the team" span={12}><Checks checks={own} /></Tile>;
}

/** Un schéma du rapport. Le visionneur est dans `Diagram.tsx`. */
export function Exhibit({ file, date, parts = [], alt }: { file?: string; date?: string; parts?: string[]; alt: string }) {
  const [part, setPart] = useState(0);
  if (!file) return <p className="note">Diagram not found in the Exhibits folder at export time.</p>;
  return (
    <figure className={parts[part] ? "exhibit in-parts" : "exhibit"}>
      {parts.length > 0 && <Pills label="Choose a part of the diagram" value={part} onChange={setPart} options={[...parts.map((_, i) => ({ id: i, label: `Part ${i + 1}` })), { id: parts.length, label: "Whole diagram" }]} />}
      <Diagram key={part} file={parts[part] ?? file} alt={parts[part] ? `${alt}, part ${part + 1} of ${parts.length}` : alt} />
      {date && <figcaption>Diagram of {day(date)}, shown in inverted colours. Its figures are frozen: if they differ, the workbook prevails.</figcaption>}
    </figure>
  );
}
