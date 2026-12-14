import type { ReactNode } from "react";
import { eur, type TelescopicOption } from "../data";
import { DataDetails, Table, Tile } from "../ui";

/** L'équipe annonce un ordre de grandeur, pas un montant à l'euro près. */
const round = (v: number, step: number) => Math.round(v / step) * step;
/** Le texte de l'équipe, avec les montants et les pourcentages écrits comme dans le reste du site. */
const site = (s: string) => s.replace(/([\d,]+) EUR\b/g, "€$1").replace(/(\d) %/g, "$1%");
const line = (s: string): ReactNode[] => site(s).split(/\*\*(.+?)\*\*/).map((t, i) => (i % 2 ? <strong key={i}>{t}</strong> : t));
const first = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Un bloc du rapport : un paragraphe, ou une phrase suivie d'une liste à tirets. */
function Block({ text }: { text: string }) {
  const rows = text.split("\n"), lead = rows.filter((r) => !r.startsWith("- ")), items = rows.filter((r) => r.startsWith("- "));
  return <>{lead.length > 0 && <p>{line(lead.join(" "))}</p>}{items.length > 0 && <ul>{items.map((r) => <li key={r}>{line(r.slice(2))}</li>)}</ul>}</>;
}

/** Les convoyeurs télescopiques, présentés à part : ils n'entrent dans aucun chiffre du reste du site. */
export function ConveyorPanel({ option: o }: { option: TelescopicOption }) {
  const t = o.text;
  return (
    <Tile title={t.title ?? "Telescopic conveyor option (not in the base offer)"} span={12} className="option" source={o.source}
      action={<a className="link" href="#3d">See it in the 3D view</a>}>
      <div className="duo">
        <dl className="facts option-lines">{t.lines.map((l) => <div key={l.label}><dt>{l.label}</dt><dd className="detail">{first(site(l.text))}</dd></div>)}</dl>
        <Table rows={o.cases} cols={[
          { head: "Price per conveyor", cell: (r) => <>{eur(r.price)}{r.price === o.price && <small> (our placeholder)</small>}</> }, { head: "Result per year", num: true, cell: (r) => eur(round(r.saving, 500)) },
        ]} />
      </div>
      {t.warning && <p className="option-warning"><strong>{t.warning}</strong></p>}
      {t.note && <p className="note">{first(site(t.note))}</p>}
      <DataDetails label="Read the report text"><div className="report">{t.report.map((b) => <Block key={b} text={b} />)}</div></DataDetails>
    </Tile>
  );
}
