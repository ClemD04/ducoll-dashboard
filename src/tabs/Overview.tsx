import type { CSSProperties } from "react";
import { eur, MIX, num, pct, sum, type Data, type Layout } from "../data";
import { Crew, DotNumber, Gauge, Legend, Mirror, Ticks } from "../charts";
import { Plan } from "../Plan";
import { Checks, fact, Facts, Tile } from "../ui";
import { costParts, inbound, offer, outbound } from "../shared";

export function Overview({ data: d, layout }: { data: Data; layout: Layout }) {
  const c = d.costs, o = d.opening, i = d.inputs, need = d.footprint.tall.total ?? 0, area = layout.building.area_m2;
  const up = inbound(d), down = outbound(d), parts = costParts(d), total = c.total.value ?? 0;
  return (
    <>
      <h1>{num(need)} m² in a {num(area)} m² cell, {num(d.quays.needed.value)} docks and {num(d.staffTotal)} permanent employees to ship {num(i.outbound_pallets.value)} pallets a year</h1>
      <div className="bento">
        <Tile title="Pallets shipped per year" span={8} hue="blue" action={<Legend series={[{ name: "Received on pallets, homogeneous", color: up[0].color }, { name: "Palletized bulk, mixed", color: up[1].color }]} />} source={`Inputs for the totals, ${d.flows.source} for the months`}>
          <div className="hero-line">
            <DotNumber text={num(i.outbound_pallets.value)} />
            <p className="note"><b>{num(i.inbound_pallets.value)}</b> inbound pallets<br />Inbound above, outbound below</p>
          </div>
          <Mirror up={up} down={down} unit="pallets" upLabel="Inbound" downLabel="Outbound" />
        </Tile>
        <Tile title="Annual cost" span={4} hue="graph" source="Total Cost, Equipment & Inventory Costs">
          <Gauge parts={parts} value={eur(total)} caption="per year" />
          <ul className="parts">
            {parts.map((p) => <li key={p.key}><i style={{ background: p.color }} /><span>{p.name}</span><small>{pct(p.value / total)}</small><b>{eur(p.value)}</b></li>)}
          </ul>
        </Tile>

        <Tile title="Cost per pallet shipped" span={3} hue="lime" className="kpi">
          <p className="big">{eur(c.per_outbound_pallet.value, 2)}</p>
          <p className="note">{eur(total)} ÷ {num(i.outbound_pallets.value)} pallets</p>
        </Tile>
        <Tile title="Building area" span={3} className="kpi">
          <p className="big">{num(need)} <small>m²</small></p>
          <p className="note">{pct(need / area)} of a {num(area)} m² cell. The {num(d.footprint.offices.value)} m² of offices sit on a mezzanine and take no floor space.</p>
          <Ticks share={need / area} />
        </Tile>
        <Tile title="Permanent employees" span={3} className="kpi">
          <p className="big">{num(d.staffTotal)}</p>
          <p className="note">One line per person, by role. In peak months, handlers lent by our other sites add about {num(d.pool.hours.value)} h per year.</p>
          <Crew staff={d.staff} />
          <Legend series={d.staff.map((s, i) => ({ name: s.label, color: MIX[i % MIX.length] }))} />
        </Tile>
        <Tile title="Docks" span={3} className="kpi">
          <p className="big">{num(d.quays.needed.value)}</p>
          <p className="note">{num(sum([i.inbound_trucks.value, i.outbound_trucks.value]))} trucks per year. All docks are shared: reception in the morning, shipping in the afternoon. One door every {num(d.quays.pitch.value, 1)} m, with a {num(d.quays.lane.value, 1)} m lane behind it.</p>
          <div className="doors" aria-hidden="true">{layout.dock_doors.map((x) => <i key={x.id} />)}</div>
        </Tile>

        <Tile title="Warehouse layout" span={8}><Plan layout={layout} /></Tile>
        <div className="stack" style={{ "--span": 4 } as CSSProperties}>
          <Tile title="The offer" hue="pink">
            <Facts items={offer(d)} />
          </Tile>
          <Tile title="The site">
            <Facts items={[
              fact("Opening hours", o.hours_per_day, (v) => `${num(v)} h per day`, `${num(o.days.value)} days per year, Monday to Friday`),
              { label: "Reach trucks", value: num(d.forklift.count), detail: d.forklift.model.replace(/ \(.*/, ""), source: d.forklift.source },
              { label: "Inbound trucks", value: num(i.inbound_trucks.value), source: "Inputs" },
              { label: "Outbound trucks", value: num(i.outbound_trucks.value), source: "Inputs" },
              fact("Customers to serve", i.customers, num),
            ]} />
          </Tile>
        </div>

        <Tile title="To check with the team" span={12} note={`${d.checks.length} points found automatically in the workbook at export time.`}>
          <Checks checks={d.checks} />
        </Tile>
      </div>
    </>
  );
}
