import { ACTIVITIES, num, type Data, type Num } from "../data";
import { Legend, Mirror, Monthly } from "../charts";
import { inbound, outbound } from "../shared";
import { Exhibit, Facts, TabChecks, Tile } from "../ui";

export function Flows({ data: d }: { data: Data }) {
  const i = d.inputs, f = d.flows;
  const steps = [
    { act: "Receiving" as const, main: i.inbound_pallets.value, text: "inbound pallets",
      rows: [["Received on pallets", i.pallets_received.value], ["Built from bulk boxes", i.pallets_built.value], ["Bulk boxes", i.bulk_boxes.value]] },
    { act: "Storage" as const, main: i.locations.value, text: "estimated locations",
      rows: [["Into racks", i.to_racks.value], ["Into mass storage (cans)", i.to_mass.value], ["Sent to picking", i.to_picking.value]] },
    { act: "Preparation" as const, main: i.boxes_picked.value, text: "boxes picked",
      rows: [["Orders", i.orders.value], ["Order lines", i.order_lines.value], ["Mixed pallets built", i.mixed_out.value]] },
    { act: "Shipping" as const, main: i.outbound_pallets.value, text: "pallets shipped",
      rows: [["Homogeneous", i.homogeneous_out.value], ["Mixed", i.mixed_out.value], ["Trucks", i.outbound_trucks.value]] },
  ];
  return (
    <>
      <h1>From {num(i.inbound_trucks.value)} inbound trucks to {num(i.outbound_trucks.value)} outbound trucks every year</h1>
      <ol className="flow">
        {steps.map((s) => (
          <Tile as="li" key={s.act} title={ACTIVITIES[s.act].label} hue={ACTIVITIES[s.act].hue}>
            <p className="big">{num(s.main)}</p>
            <p className="note">{s.text}</p>
            <Facts items={s.rows.map(([label, v]) => ({ label: label as string, value: num(v as Num) }))} />
          </Tile>
        ))}
      </ol>
      <p className="source flow-source">Source: Inputs. Annual volumes.</p>
      <div className="bento">
        <Tile title="Inbound pallets per month" span={6} source={`${f.source}. Bulk boxes converted at ${num(i.boxes_per_pallet.value)} boxes per pallet.`}>
          <Monthly kind="stack" unit="pallets" series={inbound(d)} />
        </Tile>
        <Tile title="Pallets shipped per month" span={6} source={`${f.source}. Mixed pallets at ${num(i.boxes_per_mixed_pallet.value)} boxes each.`}>
          <Monthly kind="stack" unit="pallets" series={outbound(d)} />
        </Tile>
        <Tile title="Trucks per month" span={12} hue="pink" source={f.source} note="Inbound trucks above, outbound trucks below."
          action={<Legend series={[{ name: "Inbound", color: ACTIVITIES.Receiving.color }, { name: "Outbound", color: ACTIVITIES.Shipping.color }]} />}>
          <Mirror height={240} unit="trucks" upLabel="Inbound" downLabel="Outbound"
            up={[{ name: "Inbound", color: ACTIVITIES.Receiving.color, values: f.trucks_in }]} down={[{ name: "Outbound", color: ACTIVITIES.Shipping.color, values: f.trucks_out }]} />
        </Tile>
        <Tile title="Annual flow diagram" span={12} note="Exhibit 1 of the report.">
          <Exhibit {...d.exhibits["1"]} alt="Diagram of annual pallet and box flows, from suppliers to carriers" />
        </Tile>
        <TabChecks checks={d.checks} tab="flows" />
      </div>
    </>
  );
}
