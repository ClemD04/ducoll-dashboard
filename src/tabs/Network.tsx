import { Component, lazy, Suspense, useState, type ReactNode } from "react";
import map from "@svg-maps/france.departments";
import type { CSSProperties } from "react";
import { ACCENT, num, pct, type Data } from "../data";
import { bin, hm, key, LABELS, RAMP, tone, VOID } from "../map/scale";
import { DataDetails, fact, Facts, Table, Tile } from "../ui";

const FranceMap = lazy(() => import("../map/FranceMap"));

/** Pendant le chargement, ou sans carte graphique, on garde la carte à plat. */
class Fallback extends Component<{ children: ReactNode; flat: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e: Error) { console.warn("3D map unavailable:", e.message); }
  render() { return this.state.failed ? this.props.flat : this.props.children; }
}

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
  const flat = (
    <svg viewBox={map.viewBox} className="map" role="group" aria-label="Map of France with driving times" onPointerLeave={() => setSel(null)}>
      {map.locations.map((l) => {
        const k = key(l.name), r = rows.get(k);
        return <path key={l.id} d={l.path} fill={r ? tone(r.hours) : VOID} className={sel === k ? "on" : undefined} onPointerEnter={() => setSel(k)} onClick={() => setSel(k)}>
          <title>{l.name}{r ? `, ${hm(r.hours)}` : ", not in the model"}</title>
        </path>;
      })}
    </svg>
  );
  return (
    <>
      <h1>From Essonne, the {d.network.length} most populated departments are at most {hm(s.farthest.hours)} away by road</h1>
      <div className="bento">
        <Tile title="Driving time from Essonne" span={8} hue="blue" source={s.source}>
          <Fallback flat={flat}><Suspense fallback={flat}><FranceMap data={d} onFocus={setSel} /></Suspense></Fallback>
          <ul className="legend map-legend">
            <li><i style={{ background: ACCENT }} />warehouse site</li>
            {LABELS.map((l, i) => <li key={l}><i style={{ background: RAMP[i] }} />{l} ({d.network.filter((r) => bin(r.hours) === i).length})</li>)}
            <li><i style={{ background: VOID, boxShadow: "0 0 0 1px #6d6d78" }} />not in the model</li>
          </ul>
          <p className="readout" aria-live="polite">
            {cur ? <><b>{cur.department}</b>: {cur.hours === 0 ? "warehouse site" : hm(cur.hours)}, {num(cur.population)} inhabitants</>
              : curName ? <><b>{curName}</b>: not among the {d.network.length} departments in the model</> : "Point at a department to read its driving time, select it to follow its trip, drag to turn the map."}
          </p>
          <p className="note">Colour shows the driving time, height shows the population. The curves link each department to the site: they are not the real roads.</p>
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
