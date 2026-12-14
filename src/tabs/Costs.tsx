import { useState, type CSSProperties } from "react";
import { ConveyorPanel } from "./ConveyorPanel";
import { ACCENT, ACTIVITIES, clear, eur, MIX, num, pct, sum, type Activity, type Data, type Num } from "../data";
import { Bars, DotNumber } from "../charts";
import { costParts, offer } from "../shared";
import { Facts, Table, TabChecks, Tile } from "../ui";

export function Costs({ data: d }: { data: Data }) {
  const [all, setAll] = useState(false);
  const c = d.costs, total = c.total.value ?? 0, fp = d.footprint;
  const inv = sum(d.inventory.map((e) => e.cost)), parts = costParts(d);
  const acts = (Object.keys(ACTIVITIES) as Activity[]).map((a) => {
    const t = d.tasks.filter((x) => x.activity === a);
    return { key: a, name: ACTIVITIES[a].label, color: ACTIVITIES[a].color, value: sum(t.map((x) => x.cost)) };
  }).filter((a) => a.value > 0).sort((a, b) => b.value - a.value);
  const tasks = [...d.tasks].sort((a, b) => (b.cost ?? 0) - (a.cost ?? 0));
  const pers = c.personnel.value ?? 1;
  const surf = [["Docks", "quay"], ["Storage and picking", "storage"], ["Specific areas", "specific"], ["Offices", "admin"], ["Total", "total"]] as const;
  const m2 = (v: Num) => (v === 0 ? "on a mezzanine" : num(v)), r = d.racks;

  return (
    <>
      <h1>{eur(c.total.value)} a year, {pct(parts[0].value / total)} of it for staff</h1>
      <div className="bento">
        <Tile title="Annual cost" span={8} hue="graph" source="Total Cost, Task Costs, Equipment & Inventory Costs">
          <div className="hero-line"><DotNumber text={eur(c.total.value)} /></div>
          <div className="segments" aria-hidden="true">{parts.map((p) => <i key={p.key} title={p.name} style={{ "--n": p.value, background: p.color } as CSSProperties} />)}</div>
          <ul className="parts">
            {parts.map((p) => <li key={p.key}><i style={{ background: p.color }} /><span>{p.name}</span><small>{pct(p.value / total, 1)}</small><b>{eur(p.value)}</b></li>)}
          </ul>
        </Tile>
        <Tile title="Cost per pallet shipped" span={4} hue="lime" source="Total Cost, Pricing">
          <p className="big">{eur(c.per_outbound_pallet.value, 2)}</p>
          <p className="note">total cost ÷ pallets shipped</p>
          <div className="push"><Facts items={offer(d)} /></div>
        </Tile>
        <Tile title="Permanent staff cost by activity" span={6} source="Personnel Cost Calculator">
          <Bars label="Staff cost by activity" fmt={(v) => eur(v)} rows={acts.map((a) => ({ ...a, detail: pct(a.value / pers) }))} />
        </Tile>
        <Tile title="Rent by type of forklift" span={6} source={`${fp.source}, Warehouse Rent`}
          note={`Rent is paid per whole cell, at ${eur(fp.rent_per_m2.value)} per m² per year. With reach trucks, the warehouse fits in ${num(fp.tall.sections)} cell instead of ${num(fp.standard.sections)}. The ${num(fp.offices.value)} m² of offices sit on a mezzanine: the cost of its structure is not in the workbook.`}>
          <div className="cells">
            {([["Standard forklift", fp.standard, MIX[3]], ["Reach truck, selected", fp.tall, ACCENT]] as const).map(([name, s, color]) => {
              const n = s.sections ?? 0, cell = (s.rent ?? 0) / n / (fp.rent_per_m2.value ?? 1);
              return (
                <div key={name}>
                  <span aria-hidden="true">{Array.from({ length: n }, (_, k) => (
                    <i key={k} style={{ "--c": color, "--f": `${Math.max(0, Math.min(1, (s.total ?? 0) / cell - k)) * 100}%` } as CSSProperties} />))}</span>
                  <p>{name}<b>{eur(s.rent)} per year</b></p>
                </div>
              );
            })}
          </div>
          <Table rows={[...surf]} cols={[
            { head: "Area (m²)", cell: (s) => s[0] }, { head: "Standard", num: true, cell: (s) => m2(fp.standard[s[1]]) },
            { head: "Reach truck", num: true, cell: (s) => m2(fp.tall[s[1]]) },
          ]} />
        </Tile>
        <Tile title={all ? "Staff cost, all tasks" : "The ten most expensive tasks"} span={12} source="Personnel Cost Calculator, Chosen Tasks">
          <Table rows={all ? tasks : tasks.slice(0, 10)} cols={[
            { head: "Task", cell: (t) => clear(t.name) },
            { head: "Activity", cell: (t) => <span className="key"><i style={{ background: ACTIVITIES[t.activity].color }} />{ACTIVITIES[t.activity].label}</span> },
            { head: "Hours per year", num: true, cell: (t) => num(t.hours) }, { head: "Cost per year", num: true, cell: (t) => eur(t.cost) },
            { head: "Share of permanent staff cost", num: true, cell: (t) => pct((t.cost ?? 0) / pers, 1) },
          ]} />
          <button type="button" className="link" onClick={() => setAll(!all)}>{all ? "Show only the top ten" : `Show all ${tasks.length} tasks`}</button>
        </Tile>
        <Tile title="Consumables" span={7} source="Equipment & Inventory Costs">
          <Table rows={d.inventory} cols={[
            { head: "Item", cell: (x) => clear(x.name) }, { head: "Quantity per year", num: true, cell: (x) => num(x.quantity) },
            { head: "Unit price", num: true, cell: (x) => eur(x.price, x.price < 0.1 ? 3 : 2) }, { head: "Cost per year", num: true, cell: (x) => eur(x.cost) },
          ]} total={["Total", "", "", eur(inv)]} />
          {c.resale.value != null && <p className="note">Reselling the {num(d.inputs.freed_pallets.value)} freed 100×120 pallets brings back {eur(-c.resale.value)} a year, so the net cost is {eur(inv + c.resale.value)}.</p>}
        </Tile>
        <Tile title="IT systems" span={5} source="Systems Costs">
          <Table rows={d.systems} cols={[
            { head: "System", cell: (s) => <>{clear(s.name)}{!s.counted && <small> (counted with the forklifts)</small>}</> },
            { head: "Cost per year", num: true, cell: (s) => eur(s.cost) },
          ]} total={["Total without forklifts", eur(c.systems.value)]} />
        </Tile>
        <Tile title="Racks" span={12} source="Equipment & Inventory Costs, Storage or Picking Calc, Conveyor Conclusion"
          note={`${num(r.bays.value)} bays give ${num(r.places.value)} pallet places for a peak need of ${num(r.needed.value)}. The racks are not included in the rent. The gravity lanes feed the picking belts, which still save ${eur(d.picking.belt_saving.value)} a year once the lanes are paid.`}>
          <Table rows={r.items} cols={[
            { head: "Item", cell: (x) => clear(x.name) }, { head: "Pallet places", num: true, cell: (x) => num(x.units) }, { head: "Price per place", num: true, cell: (x) => eur(x.price) },
            { head: "Service life", num: true, cell: (x) => `${num(x.life)} years` }, { head: "Maintenance", num: true, cell: (x) => pct(x.maintenance) }, { head: "Cost per year", num: true, cell: (x) => eur(x.cost) },
          ]} total={["Total", "", "", "", "", eur(r.cost.value)]} />
        </Tile>
        {d.telescopic && <ConveyorPanel option={d.telescopic} />}
        <TabChecks checks={d.checks} tab="costs" />
      </div>
    </>
  );
}
