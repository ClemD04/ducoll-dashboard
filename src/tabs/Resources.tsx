import type { CSSProperties } from "react";
import { clear, eur, exhibitName, MIX, MONTHS_LONG, num, PAIR, pct, sum, type Data } from "../data";
import { Crew, DotNumber, Monthly } from "../charts";
import { fact, Facts, Table, Tile } from "../ui";

/** Ce que fait chaque métier, repris du texte de l'organigramme du rapport. Les effectifs viennent du classeur. */
const ROLE: Record<string, string> = {
  supervisor: "Run both shifts, planning, KPIs, non-compliance, maintenance",
  handler: "Unloading, palletizing, put-away support, wrapping",
  driver: "Put-away, destocking, replenishment",
  picker: "Picking (belt for tier A, trolleys for the rest), loading, shipping",
  admin: "Receipts, packing lists, billing, inventory",
};

/** L'organigramme : les superviseurs en haut, les quatre équipes en dessous. */
function OrgChart({ d }: { d: Data }) {
  const color = (id: string) => MIX[d.staff.findIndex((s) => s.id === id) % MIX.length];
  const box = (id: string) => {
    const s = d.staff.find((x) => x.id === id);
    return s && (
      <li key={id} style={{ "--c": color(id) } as CSSProperties}>
        <b>{s.label}</b><span className="org-n">{num(s.employees)}</span><small>{ROLE[id]}</small>
      </li>
    );
  };
  const ops = d.staff.filter((s) => ["handler", "driver", "picker"].includes(s.id));
  return (
    <figure className="org">
      <ul className="org-top">{box("supervisor")}</ul>
      <ul className="org-teams">{["handler", "driver", "picker", "admin"].map(box)}</ul>
      <figcaption>
        Warehouse operations: {num(sum(ops.map((s) => s.employees)))} people ({ops.map((s) => num(s.employees)).join(" + ")}). Office: {num(d.staff.find((s) => s.id === "admin")?.employees)}. Supervision: {num(d.staff.find((s) => s.id === "supervisor")?.employees)}.
        {" "}Two shifts: {num(d.opening.people_avg.value)} people per shift on an average day, {num(d.opening.people_peak.value)} on the busiest day with lent handlers.
      </figcaption>
    </figure>
  );
}

export function Resources({ data: d }: { data: Data }) {
  const o = d.opening, f = d.forklift;
  const t = d.pool, peak = t.monthly_needed.reduce<number>((k, v, i, a) => ((v ?? 0) > (a[k] ?? 0) ? i : k), 0);
  const own = t.monthly_needed.map((v, i) => (v == null ? null : v - (t.monthly_pool[i] ?? 0)));
  return (
    <>
      <h1>{num(d.staffTotal)} permanent employees, {num(f.count)} forklifts and {num(sum(d.equipment.map((e) => e.units)))} pieces of equipment to run the site</h1>
      <div className="bento">
        <Tile title="Permanent employees by role" span={7} hue="violet" source="Personnel Costs. Headcount rounded to whole people.">
          <div className="hero-line"><DotNumber text={num(d.staffTotal)} /><p className="note">One line per person,<br />one group per role</p></div>
          <Crew staff={d.staff} tall />
          <Table rows={d.staff} cols={[
            { head: "Role", cell: (s) => <span className="key"><i style={{ background: MIX[d.staff.indexOf(s) % MIX.length] }} />{s.label}</span> }, { head: "Employees", num: true, cell: (s) => num(s.employees) }, { head: "Hours per year", num: true, cell: (s) => num(s.hours) },
            { head: "Cost per employee", num: true, cell: (s) => eur(s.salary) }, { head: "Cost per year", num: true, cell: (s) => eur(s.cost) },
          ]} total={["Total", num(d.staffTotal), num(d.staffHours), "", eur(d.costs.personnel.value)]} />
        </Tile>
        <Tile title="Handlers lent by our other sites in peak months" span={5} source="Personnel Costs, Opening Hours"
          note={`Handler hours per month. We use no agency staff: handlers from our other sites cover what the ${num(d.staff.find((s) => s.id === "handler")?.employees)} permanent handlers cannot. The busiest month is ${MONTHS_LONG[peak]}.`}>
          <Monthly kind="stack" unit="hours" height={230} series={[{ name: "Permanent handlers", color: PAIR[0], values: own }, { name: "Lent by our other sites", color: PAIR[1], values: t.monthly_pool }]} />
          <Facts items={[
            fact("Hours lent per year", t.hours, (v) => (v == null ? num(v) : `about ${num(v)} h`)), fact("Cost per year", t.cost, eur),
            fact("People per shift, average day", o.people_avg, num, "permanent staff"), fact("People per shift, busiest day", o.people_peak, num, "lent handlers included"),
          ]} />
        </Tile>
        <Tile title="Organisation chart" span={12} source={`Personnel Costs, Opening Hours. Same chart as ${exhibitName(d.exhibits["6a"]).toLowerCase()} of the report, with the headcount of the final workbook`}>
          <OrgChart d={d} />
        </Tile>
        <Tile title="Reach trucks" source={f.source} span={12} hue="blue"
          note={`${num(f.count)} ${f.model.replace(/ \(.*/, "")}, for ${num(f.hours)} driving hours per year.`}>
          <Facts cols items={[
            { label: "Purchase price", value: eur(f.price) }, { label: "Depreciation per year", value: eur(f.yearly_price) },
            { label: "On-board terminal per year", value: eur(f.onboard) }, { label: "Maintenance per year", value: eur(f.maintenance) },
            { label: "Second battery per year", value: eur(f.battery) }, { label: "Cost per truck per year", value: eur(f.per_unit) },
          ]} />
        </Tile>
        <Tile title="Equipment" source="Equipment & Inventory Costs" span={12}>
          <Table rows={d.equipment} cols={[
            { head: "Item", cell: (e) => clear(e.name) }, { head: "Quantity", num: true, cell: (e) => num(e.units) },
            { head: "Unit price", num: true, cell: (e) => eur(e.price) }, { head: "Service life", num: true, cell: (e) => `${num(e.life)} years` },
            { head: "Maintenance", num: true, cell: (e) => (e.maintenance ? pct(e.maintenance) : "not counted") },
            { head: "Hours per year", num: true, cell: (e) => (e.hours == null ? "not counted" : num(e.hours)) }, { head: "Cost per year", num: true, cell: (e) => eur(e.cost) },
          ]} total={["Total", num(sum(d.equipment.map((e) => e.units))), "", "", "", "", eur(sum(d.equipment.map((e) => e.cost)))]} />
        </Tile>
      </div>
    </>
  );
}
