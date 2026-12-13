import { clear, eur, num, pct, type ConveyorOption, type Data } from "../data";
import { Facts, Table, Tile } from "../ui";

/** L'option convoyeurs, présentée à part : elle n'entre dans aucun chiffre du reste du site. */
export function ConveyorPanel({ data: d, option: o }: { data: Data; option: ConveyorOption }) {
  // l'équipe annonce un ordre de grandeur, pas un montant à l'euro près
  const about = (v: number | null) => (v == null ? eur(v) : `about ${eur(Math.round(v / 100) * 100)}`);
  const changed = o.roles.filter((r) => r.base !== r.option), t = o.scene.telescopic, b = o.scene.belt_modules;
  return (
    <Tile title="Conveyor option (not in the base offer)" span={12} className="option" source={o.source}
      action={<a className="link" href="#3d">See it in the 3D view</a>}
      note={`${t.count} telescopic conveyors would unload the ${num(o.bulk_boxes)} bulk boxes that arrive each year, at docks ${t.items.map((i) => i.door).join(", ")}. ${b.count} belt modules in the picking aisles would carry the ${num(d.inputs.boxes_picked.value)} boxes picked each year to shipping.`}>
      <div className="duo">
        <Facts items={[
          { label: "Potential saving per year", value: about(o.saving), detail: `total cost of ${about(o.total)} instead of ${eur(d.costs.total.value)}` },
          { label: "People", value: `${num(d.staffTotal - o.staff)} fewer`, detail: `${num(d.staffTotal)} to ${num(o.staff)}` },
          { label: "Equipment per year", value: eur(o.equipment), detail: "already taken off the saving" },
        ]} />
        <Table rows={changed} cols={[
          { head: "Role", cell: (r) => clear(r.label) }, { head: "Base offer", num: true, cell: (r) => num(r.base) }, { head: "With conveyors", num: true, cell: (r) => num(r.option) },
        ]} />
      </div>
      <p className="option-warning"><strong>Based on our own assumptions: price, time saved, layout.</strong> We count {eur(o.price)} per telescopic conveyor and {pct(o.time_saved)} less unloading time, and neither has a solid source.
        {o.limits.time != null && o.limits.price != null && <> On gross salaries, the telescopic conveyors stop paying off below {pct(o.limits.time)} of time saved, or above about {eur(o.limits.price)} each.</>}
        {" "}A quote from a custom conveyor manufacturer is needed before we rely on it.</p>
    </Tile>
  );
}
