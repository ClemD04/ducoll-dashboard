import type { CSSProperties } from "react";
import { clear, eur, FIRST, MONTHS, num, pct, sum, type Data } from "../data";
import { DotNumber, Monthly } from "../charts";
import { fact, Facts, Table, TabChecks, Tile } from "../ui";

export function Resources({ data: d }: { data: Data }) {
  const o = d.opening, f = d.forklift;
  const peak = o.monthly_people.reduce<number>((k, v, i, a) => ((v ?? 0) > (a[k] ?? 0) ? i : k), 0);
  return (
    <>
      <h1>{num(d.staffTotal)} employees, {num(f.count)} forklifts and {num(sum(d.equipment.map((e) => e.units)))} pieces of equipment to run the site</h1>
      <div className="bento">
        <Tile title="Employees by role" span={7} hue="violet" source="Personnel Costs. Headcount rounded to whole people.">
          <div className="hero-line"><DotNumber text={num(d.staffTotal)} /><p className="note">One line per person,<br />one group per role</p></div>
          <div className="crew tall" aria-hidden="true">
            {d.staff.map((s) => <span key={s.id} title={s.label} style={{ "--n": s.employees ?? 0 } as CSSProperties}>{Array.from({ length: s.employees ?? 0 }, (_, k) => <i key={k} />)}</span>)}
          </div>
          <Table rows={d.staff} cols={[
            { head: "Role", cell: (s) => s.label }, { head: "Employees", num: true, cell: (s) => num(s.employees) }, { head: "Hours per year", num: true, cell: (s) => num(s.hours) },
            { head: "Cost per employee", num: true, cell: (s) => eur(s.salary) }, { head: "Cost per year", num: true, cell: (s) => eur(s.cost) },
          ]} total={["Total", num(d.staffTotal), num(d.staffHours), "", eur(d.costs.personnel.value)]} />
        </Tile>
        <Tile title="People per shift" span={5} source="Opening Hours"
          note={`Peak in ${["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][peak]}. Peaks are planned with temporary staff.`}>
          <Monthly kind="stack" unit="people" height={230} peak={peak} series={[{ name: "People per shift", color: FIRST, values: o.monthly_people }]} />
          <Facts items={[
            fact("Average per shift", o.people_avg, num), fact("Peak per shift", o.people_peak, num),
            { label: "Working days in the peak month", value: num(o.monthly_days[peak]), detail: MONTHS[peak], source: "Opening Hours" },
          ]} />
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
            { head: "Hours per year", num: true, cell: (e) => num(e.hours) }, { head: "Cost per year", num: true, cell: (e) => eur(e.cost) },
          ]} total={["Total", num(sum(d.equipment.map((e) => e.units))), "", "", "", "", eur(sum(d.equipment.map((e) => e.cost)))]} />
        </Tile>
        <TabChecks checks={d.checks} tab="resources" />
      </div>
    </>
  );
}
