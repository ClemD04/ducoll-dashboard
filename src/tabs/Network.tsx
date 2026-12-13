import { useState } from "react";
import map from "@svg-maps/france.departments";
import type { CSSProperties } from "react";
import { ACCENT, num, pct, type Data } from "../data";
import { DataDetails, fact, Facts, Table, Tile } from "../ui";

// Le fond de carte écrit « Ville de Paris », le classeur « Paris ».
const key = (s: string) => s.replace("Ville de ", "").normalize("NFD").replace(/[^a-zA-Z]/g, "").toLowerCase();
const STEPS = [2, 4, 6, 8, Infinity];
const RAMP = ["#d3dcff", "#a3b5ff", "#7890fb", "#4f6ae0", "#3a4bb0"];
const LABELS = ["under 2 h", "2 to 4 h", "4 to 6 h", "6 to 8 h", "8 h or more"];
const VOID = "#24242c";
// Plus c'est proche, plus c'est clair. Le site lui-même porte l'accent.
const bin = (h: number) => (h === 0 ? -1 : STEPS.findIndex((s) => h < s));
const tone = (h: number) => (h === 0 ? ACCENT : RAMP[bin(h)]);
const hm = (h: number) => { const t = Math.round(h * 60); return `${Math.floor(t / 60)} h ${String(t % 60).padStart(2, "0")} min`; };

export function Network({ data: d }: { data: Data }) {
  const [sel, setSel] = useState<string | null>(null);
  const rows = new Map(d.network.map((r) => [key(r.department), r]));
  const cur = sel ? rows.get(sel) : null;
  const curName = sel && map.locations.find((l) => key(l.name) === sel)?.name;
  const s = d.networkStats, urgent = d.promise.find((p) => p.kind === "urgent"), normal = d.promise.find((p) => p.kind === "normal");
  const cycle = [
    { d: "D", t: "The customer places the order" }, { d: "D+1", t: "The order reaches Ducoll and the warehouse" },
    { d: "D+2", t: "Preparation, loading and departure in the evening" },
    ...(urgent ? [{ d: `D+${urgent.days}`, t: `Delivery of urgent orders, ${pct(urgent.share)} of shipments` }] : []),
    ...(normal ? [{ d: `D+${normal.days}`, t: `Delivery of normal orders, ${pct(normal.share)} of shipments` }] : []),
  ];
  return (
    <>
      <h1>From Essonne, the {d.network.length} most populated departments are at most {hm(s.farthest.hours)} away by road</h1>
      <div className="bento">
        <Tile title="Driving time from Essonne" span={8} hue="blue" source={s.source}>
          <div className="map-wrap">
            <svg viewBox={map.viewBox} className="map" role="group" aria-label="Map of France with driving times" onPointerLeave={() => setSel(null)}>
              {map.locations.map((l) => {
                const k = key(l.name), r = rows.get(k);
                return <path key={l.id} d={l.path} fill={r ? tone(r.hours) : VOID} className={sel === k ? "on" : undefined}
                  onPointerEnter={() => setSel(k)} onClick={() => setSel(k)}>
                  <title>{l.name}{r ? `, ${hm(r.hours)}` : ", not in the model"}</title>
                </path>;
              })}
            </svg>
            <ul className="legend">
              <li><i style={{ background: ACCENT }} />warehouse site</li>
              {LABELS.map((l, i) => <li key={l}><i style={{ background: RAMP[i] }} />{l} ({d.network.filter((r) => bin(r.hours) === i).length})</li>)}
              <li><i style={{ background: VOID, boxShadow: "0 0 0 1px #6d6d78" }} />not in the model</li>
            </ul>
          </div>
          <p className="readout" aria-live="polite">
            {cur ? <><b>{cur.department}</b>: {cur.hours === 0 ? "warehouse site" : hm(cur.hours)}, {num(cur.population)} inhabitants</>
              : curName ? <><b>{curName}</b>: not among the {d.network.length} departments in the model</> : "Hover over a department to read its driving time."}
          </p>
        </Tile>
        <div className="stack" style={{ "--span": 4 } as CSSProperties}>
          <Tile title="Coverage" source="Driving Times French Department">
            <p className="big">{hm(s.mean_hours)}</p>
            <p className="note">average driving time, weighted by population</p>
            <Facts items={[
              { label: "Longest drive", value: hm(s.farthest.hours), detail: s.farthest.department },
              { label: "Population of the departments in the model", value: `${num(s.population / 1e6, 1)}M` },
              fact("Customers to serve", d.inputs.customers, num),
            ]} />
          </Tile>
          <Tile title="From order to delivery" source="Timetable and exhibit 4">
            <ol className="cycle">{cycle.map((c) => <li key={c.d} className={c.t.startsWith("Delivery") ? "end" : undefined}><b>{c.d}</b><span>{c.t}</span></li>)}</ol>
          </Tile>
        </div>
      <Tile title="Driving time by department" span={12}>
        <DataDetails label={`Show the ${d.network.length} departments`}>
          <Table rows={d.network} cols={[
            { head: "Department", cell: (r) => r.department }, { head: "Driving time", num: true, cell: (r) => hm(r.hours) },
            { head: "Population", num: true, cell: (r) => num(r.population) },
          ]} />
        </DataDetails>
        <p className="source">Base map: @svg-maps/france.departments, CC BY 4.0 licence.</p>
      </Tile>
      </div>
    </>
  );
}
