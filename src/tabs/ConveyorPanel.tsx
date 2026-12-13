import { eur, num, pct, type TelescopicOption } from "../data";
import { Facts, Table, Tile } from "../ui";

/** L'équipe annonce un ordre de grandeur, pas un montant à l'euro près. */
const round = (v: number, step: number) => Math.round(v / step) * step;
const about = (v: number) => (v < 0 ? `a loss of about ${eur(round(-v, 500))}` : `a gain of about ${eur(round(v, 500))}`);

/** Les convoyeurs télescopiques, présentés à part : ils n'entrent dans aucun chiffre du reste du site. */
export function ConveyorPanel({ option: o }: { option: TelescopicOption }) {
  const cases = [...o.range, { price: o.price, saving: o.saving }].sort((a, b) => a.price - b.price), best = cases[0], worst = cases[cases.length - 1];
  const fewer = o.handlers.base == null ? null : o.handlers.base - o.handlers.option;
  return (
    <Tile title="Telescopic conveyor option (not in the base offer)" span={12} className="option" source={o.source}
      action={<a className="link" href="#3d">See it in the 3D view</a>}
      note={`${o.count} telescopic conveyors would unload the ${num(o.bulk_boxes)} bulk boxes that arrive each year, at docks ${o.scene.items.map((i) => i.door).join(", ")}. The result depends on their price, which no supplier publishes.`}>
      <div className="duo">
        <Facts items={[
          { label: "Potential result per year", value: `${eur(round(worst.saving, 500))} to ${eur(round(best.saving, 500))}`, detail: `from ${about(worst.saving)} to ${about(best.saving)}` },
          { label: "People", value: fewer == null ? num(null) : `${num(fewer)} fewer handlers`, detail: `${num(o.handlers.base)} to ${num(o.handlers.option)}` },
          { label: "Equipment per year", value: eur(o.equipment), detail: `at ${eur(o.price)} per conveyor, already taken off the result` },
        ]} />
        <Table rows={cases} cols={[
          { head: "Price per conveyor", cell: (r) => <>{eur(r.price)}{r.price === o.price && <small> (our placeholder)</small>}</> }, { head: "Result per year", num: true, cell: (r) => eur(round(r.saving, 500)) },
        ]} />
      </div>
      <p className="option-warning"><strong>Based on our own assumptions: price, time saved, layout.</strong> We count {pct(o.time_saved)} less unloading time, which is the seller’s claim.
        {" "}The conveyors stop paying off above about {eur(round(o.limits.price, 5000))} each{o.limits.time != null && <>, or below about {pct(round(o.limits.time, 0.05))} of time saved</>}.
        {" "}A quote from a custom conveyor manufacturer is needed before we rely on it.</p>
      {o.belts_saving != null && <p className="note">The picking belts are another matter: they are already in the base offer and save about {eur(round(o.belts_saving, 100))} a year once paid for.</p>}
    </Tile>
  );
}
