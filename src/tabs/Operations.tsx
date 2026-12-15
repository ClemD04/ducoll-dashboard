import { useState, type CSSProperties } from "react";
import { ACCENT, ACTIVITIES, clear, eur, exhibitRange, hour, MIX, num, pct, type Activity, type Data, type Layout } from "../data";
import { DataDetails, Exhibit, fact, Facts, Pills, Table, Tile } from "../ui";

const LANES: { id: string; act: Activity; label: string }[] = [
  { id: "2a", act: "Receiving", label: "Reception" }, { id: "2b", act: "Storage", label: "Storage" },
  { id: "2c", act: "Preparation", label: "Preparation" }, { id: "2d", act: "Shipping", label: "Shipping" },
  { id: "2e", act: "Administration", label: "Administration" },
];
const lineColor = (a: string) =>
  /reception|unloading/i.test(a) ? ACTIVITIES.Receiving.color : /replenish/i.test(a) ? ACTIVITIES.Storage.color
  : /picking/i.test(a) ? ACTIVITIES.Preparation.color : /shipping/i.test(a) ? ACTIVITIES.Shipping.color
  : /office/i.test(a) ? ACTIVITIES.Administration.color : /morning/i.test(a) ? MIX[2] : /afternoon/i.test(a) ? MIX[1] : ACCENT;

const METHOD: Record<string, string> = { "Belt conveyor (rack refs); trolley (cans)": "Belt for rack references, trolley for cans" };

/** Une heure limite : un trait sur toute la hauteur du planning, et son nom dans une ligne à part. */
interface Mark { label: string; at: number }

function Gantt({ rows, marks = [] }: { rows: Data["timetable"]; marks?: Mark[] }) {
  const from = Math.min(...rows.map((r) => r.start)), to = Math.max(...rows.map((r) => r.end)), n = to - from;
  const at = (h: number) => `${((h - from) / n) * 100}%`;
  return (
    <div className="scroll-x" tabIndex={0} role="group" aria-label="Daily schedule">
      <div className="gantt">
        <div className="gantt-head"><span /><div>{Array.from({ length: n + 1 }, (_, i) => from + i).map((h) => <span key={h} style={{ left: at(h) }}>{h}</span>)}</div></div>
        {marks.length > 0 && (
          <div className="gantt-row gantt-marks" style={{ "--n": marks.length } as CSSProperties}>
            <span>Order cut-offs</span>
            <div style={{ backgroundSize: `${100 / n}% 100%` }}>
              {marks.map((m, i) => <b key={m.label} style={{ left: at(m.at), top: 4 + i * 22 }}>{m.label} {hour(m.at)}</b>)}
            </div>
          </div>
        )}
        {rows.map((r) => (
          <div className="gantt-row" key={r.activity}>
            <span>{clear(r.activity)}</span>
            <div style={{ backgroundSize: `${100 / n}% 100%` }}>
              <i style={{ left: at(r.start), width: `${((r.end - r.start) / n) * 100}%`, background: lineColor(r.activity) }} />
              <b style={r.end > to - 3 ? { right: `calc(${100 - ((r.start - from) / n) * 100}% + 8px)` } : { left: `calc(${at(r.end)} + 8px)` }}>{r.start === from && r.end === to ? "" : `${hour(r.start)} to ${hour(r.end)}`}</b>
            </div>
          </div>
        ))}
        {marks.length > 0 && <div className="gantt-lines" aria-hidden="true"><span /><div>{marks.map((m) => <i key={m.label} style={{ left: at(m.at) }} />)}</div></div>}
      </div>
    </div>
  );
}

export function Operations({ data: d, layout: l }: { data: Data; layout: Layout }) {
  const [lane, setLane] = useState(LANES[0]);
  const tasks = d.tasks.filter((t) => t.activity === lane.act);
  const hours = tasks.reduce((s, t) => s + t.hours, 0), cost = tasks.reduce((s, t) => s + (t.cost ?? 0), 0);
  const open = d.timetable[0], p = d.picking, belt = l.conveyors.belt_modules, c = d.cutoff;
  const marks = ([["Normal orders", c.normal.value], ["Urgent orders", c.urgent.value]] as const).flatMap(([label, at]) => (at == null ? [] : [{ label, at }]));
  return (
    <>
      <h1>Reception in the morning, shipping in the afternoon, on the same {num(d.quays.needed.value)} docks</h1>
      <div className="bento">
      <Tile title="Daily schedule" span={12} source={`Timetable, ${c.source}`}
        note={`Monday to Friday, ${hour(open.start)} to ${hour(open.end)}. The two shifts overlap for one hour to hand over.${c.normal.value != null && c.urgent.value != null ? ` Orders received by ${hour(c.normal.value)} (normal) or ${hour(c.urgent.value)} (urgent) are picked and shipped the same day${c.last_truck.value != null ? `, on the last truck at ${hour(c.last_truck.value)}` : ""}.` : ""}`}>
        <Gantt rows={d.timetable} marks={marks} />
        <DataDetails label="Show the report diagram"><Exhibit e={d.exhibits["6b"]} alt="Daily timetable, Monday to Friday" /></DataDetails>
      </Tile>
      <Tile title="Process by activity" span={12} hue={ACTIVITIES[lane.act].hue} action={
        <Pills label="Choose an activity" value={lane.id} onChange={(id) => setLane(LANES.find((l) => l.id === id)!)}
          options={LANES.map((l) => ({ id: l.id, label: <><i style={{ background: ACTIVITIES[l.act].color }} />{l.label}</> }))} />}>
        <div className="act-line">
          <p className="big">{tasks.length}<span>tasks</span></p>
          <p className="big">{num(hours)} <small>h</small><span>of work per year</span></p>
          <p className="big">{eur(cost)}<span>of staff cost per year</span></p>
        </div>
        <Exhibit key={lane.id} e={d.exhibits[lane.id]} alt={`Swimlane diagram by role, ${lane.label} activity`} />
        <DataDetails label={`Show the ${tasks.length} tasks`}>
          <Table rows={[...tasks].sort((a, b) => b.hours - a.hours)} cols={[
            { head: "Task", cell: (t) => clear(t.name) },
            { head: "Unit", cell: (t) => clear(t.unit) },
            { head: "Units per year", num: true, cell: (t) => num(t.units) },
            { head: "Seconds per unit", num: true, cell: (t) => num(t.seconds) },
            { head: "Hours per year", num: true, cell: (t) => num(t.hours) },
            { head: "Staff cost", num: true, cell: (t) => eur(t.cost) },
          ]} />
        </DataDetails>
        <p className="source">Source: Chosen Tasks, Personnel Cost Calculator. Tasks grouped by activity from Key Task Info and {exhibitRange(LANES.map((x) => d.exhibits[x.id]))}.</p>
      </Tile>
      <Tile title="Order picking: one belt for tier A, trolleys for the rest" span={12} hue="amber" source={p.source}
        note="Tier A is the small group of references picked most often. Tier A references, cans included, are on the belt; tiers B and C are picked with trolleys. The split is our assumption: the case gives no figures per reference.">
        <div className="duo">
          <Facts items={[
            fact("Boxes picked per year", d.inputs.boxes_picked, num),
            fact("On the belt", p.belt_boxes, num, `${pct(p.belt_share.value ?? 0)} of the boxes, ${num(p.belt_references.value)} references`),
            { label: "Belt capacity used", value: pct(belt.capacity_use, 1), detail: "peak months may need a second picker on the belt" },
            { label: "With trolleys", value: num(d.inputs.boxes_picked.value == null || p.belt_boxes.value == null ? null : d.inputs.boxes_picked.value - p.belt_boxes.value), detail: "all other references" },
            fact("Saved by the belt", p.belt_saving, eur, "per year, after the cost of the belt and of the gravity lanes"),
            fact("Gravity lanes beside the belt", d.racks.gravity, (v) => `${num(v)} places`, "refilled from the rear by the reach trucks"),
          ]} />
          <Table rows={p.tiers} cols={[
            { head: "Tier", cell: (t) => t.tier }, { head: "References", num: true, cell: (t) => pct(t.references ?? 0) }, { head: "Boxes picked", num: true, cell: (t) => pct(t.boxes ?? 0) },
            { head: "Method", cell: (t) => METHOD[t.method] ?? t.method },
          ]} />
        </div>
      </Tile>
      </div>
    </>
  );
}
