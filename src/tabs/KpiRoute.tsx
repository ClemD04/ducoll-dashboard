import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ACTIVITIES, exhibitName, hour, num, withUnit, type Activity, type Data, type Kpi } from "../data";
import { DotNumber } from "../charts";
import { DataDetails, Table, Tile } from "../ui";

/** Les étapes du trajet d'une palette, et ce qu'on y mesure. Un indicateur ajouté dans kpi.json sans étape va à la fin. */
const STAGES: { act: Activity; label: string; ids: string[] }[] = [
  { act: "Receiving", label: "Reception", ids: ["trucks_per_quay", "ean", "dock_to_stock"] },
  { act: "Storage", label: "Storage", ids: ["stock_accuracy", "destroyed"] },
  { act: "Preparation", label: "Preparation", ids: ["picking", "order_accuracy"] },
  { act: "Shipping", label: "Shipping and delivery", ids: ["otd3", "otd5"] },
];

const dec = (v: number) => (Number.isInteger(v) ? 0 : 1);
export const target = (k: Kpi) => (k.target == null ? "monitor" : `${k.op}\u00a0${withUnit(num(k.target, dec(k.target)), k.unit)}`);

const FIELD = 200, COLS = 25;
/** Un champ de 200 points : même échelle pour tous les pourcentages, on peut donc les comparer. `lit` : la part à retenir. */
function Field({ lit, label }: { lit: number; label: string }) {
  // les points allumés sont dispersés, toujours aux mêmes places
  const on = new Map(Array.from({ length: lit }, (_, i) => [(i * 83 + 37) % FIELD, i]));
  return (
    <svg className="field" viewBox={`0 0 ${COLS} ${FIELD / COLS}`} role="img" aria-label={label}>
      {Array.from({ length: FIELD }, (_, i) => <circle key={i} cx={(i % COLS) + 0.5} cy={Math.floor(i / COLS) + 0.5} r={on.has(i) ? 0.42 : 0.26} className={on.has(i) ? "on" : undefined} style={{ animationDelay: `${on.has(i) ? 500 + on.get(i)! * 70 : (i % COLS) * 14}ms` }} />)}
    </svg>
  );
}

/** Des objets comptés un par un : boîtes d'une heure, palettes d'un mois. `fill` peut s'arrêter au milieu du dernier. */
function Units({ total, fill, cols, label, beat = 24 }: { total: number; fill: number; cols: number; label: string; beat?: number }) {
  return (
    <div className="units" role="img" aria-label={label} style={{ "--cols": cols } as CSSProperties}>
      {Array.from({ length: total }, (_, i) => <i key={i} style={{ "--f": `${Math.max(0, Math.min(1, fill - i)) * 100}%`, animationDelay: `${i * beat}ms` } as CSSProperties} />)}
    </div>
  );
}

/** Une heure de déchargement au choix, et l'heure limite de rangement. */
function Delay({ hours, from, to }: { hours: number; from: number; to: number }) {
  const [at, setAt] = useState(from + 2), end = to + hours, n = end - from, x = (h: number) => `${((h - from) / n) * 100}%`;
  const clock = (h: number) => `${String(Math.floor(h)).padStart(2, "0")}:${h % 1 ? "30" : "00"}`;
  return (
    <div className="delay">
      <p className="delay-say">Unloaded at <b>{clock(at)}</b>, in stock by <b>{clock(at + hours)}</b></p>
      <div className="delay-line">
        <span className="delay-window" style={{ left: 0, width: x(to) }}>Reception</span>
        <i style={{ left: x(at), width: `${(hours / n) * 100}%` }} />
      </div>
      <input type="range" aria-label="Unloading time" aria-valuetext={`${clock(at)}, in stock by ${clock(at + hours)}`} min={from} max={to} step={0.5} value={at} onChange={(e) => setAt(+e.target.value)} style={{ width: `calc(${x(to)} + 16px)` }} />
      <div className="delay-hours" aria-hidden="true">{Array.from({ length: n / 2 + 1 }, (_, i) => from + i * 2).map((h) => <span key={h} style={{ left: x(h) }}>{hour(h)}</span>)}</div>
    </div>
  );
}

interface Meaning { title: string; text: string; view: ReactNode }
/** Ce que la cible veut dire dans l'entrepôt. Tout vient de la cible et des volumes du classeur. */
function meaning(k: Kpi, d: Data): Meaning | null {
  const i = d.inputs, t = k.target, base = k.baseline?.value ?? null, share = (kind: string) => d.promise.find((p) => p.kind === kind)?.share ?? null;
  const percent = (miss: string, thing: string, things: string, volume: number | null, per: string) => {
    if (t == null) return null;
    const lit = Math.round(FIELD * (1 - t / 100)), most = volume == null ? null : Math.floor(volume * (1 - t / 100) + 1e-9);
    return {
      title: `${num(lit)} ${miss}${lit === 1 ? "" : "s"} in ${FIELD}, no more`,
      text: `Each dot is one ${thing} in ${FIELD}. The bright ${lit === 1 ? "dot is the only miss" : "dots are the misses"} the target allows.${most == null ? "" : ` With ${per === "a month" ? "about " : ""}${num(volume)} ${things} ${per}, that is ${num(most)} at most.`}`,
      view: <Field lit={lit} label={`${lit} bright dots in ${FIELD}`} />,
    };
  };
  const orders = (kind: string) => (i.orders.value != null && share(kind) != null ? Math.round((i.orders.value * share(kind)!) / 12) : null);
  switch (k.id) {
    case "otd3": return percent("late order", "urgent order", "urgent orders", orders("urgent"), "a month");
    case "otd5": return percent("late order", "normal order", "normal orders", orders("normal"), "a month");
    case "order_accuracy": return percent("wrong line", "order line", "order lines", i.order_lines.value == null ? null : i.order_lines.value / 12, "a month");
    case "stock_accuracy": return percent("wrong location", "location", "locations", i.locations.value, "to count");
    case "ean": {
      if (base == null) return null;
      const lit = Math.round((FIELD * base) / 100), all = i.boxes_in.value;
      return { title: `About ${lit} boxes to relabel in ${FIELD}`, text: `Each dot is one box received in ${FIELD}. The bright dots need a new label before storage.${all == null ? "" : ` That is about ${num(Math.round((all * base) / 100 / 100) * 100)} of the ${num(all)} boxes received a year.`}`, view: <Field lit={lit} label={`${lit} bright dots in ${FIELD}`} /> };
    }
    case "dock_to_stock": {
      const w = d.timetable.find((r) => /reception window/i.test(r.activity));
      return t == null || !w ? null : { title: `The last pallet is in stock by ${hour(w.end + t)}`, text: `Reception runs from ${hour(w.start)} to ${hour(w.end)}. Move the unloading time to see the limit.`, view: <Delay hours={t} from={w.start} to={w.end} /> };
    }
    case "picking": return t == null ? null : { title: `One box every ${num(3600 / t)} seconds`, text: `${num(t)} boxes, one picker, one hour.${i.boxes_picked.value == null ? "" : ` The model picks ${num(i.boxes_picked.value)} boxes a year in ${num(d.staff.find((q) => q.id === "picker")?.hours)} hours, or ${num(base, 1)} an hour.`}`, view: <Units total={t} fill={t} cols={Math.ceil(t / 3)} beat={70} label={`${t} boxes`} /> };
    case "destroyed": return t == null || base == null ? null : {
      title: `${num(t - base, 1)} pallet of margin a month`, text: `${num(t)} places, one per pallet. The model fills ${num(base, 1)} of them.${i.inbound_pallets.value == null ? "" : ` About ${num(i.inbound_pallets.value / 12)} pallets come in each month.`}`,
      view: <Units total={t} fill={base} cols={t / 2} beat={40} label={`${num(base, 1)} of ${t} filled`} />,
    };
    case "trucks_per_quay": {
      const q = d.quays.needed.value; if (base == null || q == null) return null;
      return {
        title: `${num(base * q, 1)} trucks a day on ${num(q)} docks`, text: "One column per dock, one block per truck. Inbound trucks come in the morning, outbound trucks in the afternoon.",
        view: <div className="docks" role="img" aria-label={`${num(base, 1)} trucks per dock`}>{Array.from({ length: q }, (_, j) => <span key={j}><Units total={Math.ceil(base)} fill={base} cols={1} beat={120} label="" /><small>D{j + 1}</small></span>)}</div>,
      };
    }
  }
  return null;
}

export function KpiRoute({ data: d }: { data: Data }) {
  const list = d.kpi.list, known = STAGES.flatMap((s) => s.ids);
  const stages = STAGES.map((s, i) => ({ ...s, kpis: [...s.ids.flatMap((id) => list.filter((k) => k.id === id)), ...(i === STAGES.length - 1 ? list.filter((k) => !known.includes(k.id)) : [])] }));
  const [id, setId] = useState("otd3");
  const k = list.find((x) => x.id === id) ?? list[0], stage = stages.find((s) => s.kpis.includes(k))!, m = meaning(k, d);
  // sur téléphone, la ligne défile : on l'ouvre sur l'étape choisie
  const line = useRef<HTMLDivElement>(null);
  useEffect(() => { const box = line.current, on = box?.querySelector<HTMLElement>("[data-on]"); if (box && on) box.scrollLeft = on.offsetLeft - box.offsetLeft; }, []);
  const head = k.target ?? k.baseline?.value ?? null;
  return (
    <Tile title="Where we measure, from the dock to the customer" span={12} hue={ACTIVITIES[stage.act].hue} className="route-tile" note="Choose an indicator to see what its target means in the warehouse."
      source={`targets proposed by the team (${exhibitName(d.exhibits["5"]).toLowerCase()}), volumes and model values from the workbook`}>
      <div className="scroll-x" ref={line}>
        <ol className="route">
          {stages.map((s) => (
            <li key={s.act} data-on={s === stage || undefined}>
              <h3>{s.label}</h3>
              <ul>{s.kpis.map((x) => <li key={x.id}><button type="button" aria-pressed={x === k} onClick={() => setId(x.id)}><span>{x.name}</span><b>{target(x)}</b></button></li>)}</ul>
            </li>
          ))}
        </ol>
      </div>
      <div className="means" key={k.id} aria-live="polite">
        <div className="means-kpi">
          <h3>{k.name}</h3>
          {head != null && <p className="means-value">{k.target != null && <span>{k.op}</span>}<DotNumber text={num(head, dec(head))} /><span>{k.unit}</span></p>}
          <p className="note">{k.definition}{k.target == null && ". No target: this is the model value"}</p>
          <dl className="means-facts">
            <div title={k.baseline?.source && `Source: ${k.baseline.source}`}><dt>Model value</dt><dd>{k.baseline?.value != null ? withUnit(num(k.baseline.value, 1), k.unit) : "not calculated"}</dd></div>
            <div><dt>Basis</dt><dd>{k.basis}</dd></div>
          </dl>
        </div>
        {m && <div className="means-view"><p className="means-title">{m.title}</p>{m.view}<p className="note">{m.text}</p></div>}
      </div>
      <DataDetails label={`Show the ${list.length} indicators in a table`}>
        <Table rows={list} cols={[
          { head: "KPI", cell: (x) => <b>{x.name}</b> }, { head: "Definition", cell: (x) => x.definition },
          { head: "Target", num: true, cell: target },
          { head: "Model value", num: true, cell: (x) => x.baseline?.value != null ? <span title={x.baseline.source}>{withUnit(num(x.baseline.value, 1), x.unit)}</span> : "not calculated" },
          { head: "Basis", cell: (x) => x.basis },
        ]} />
      </DataDetails>
    </Tile>
  );
}
