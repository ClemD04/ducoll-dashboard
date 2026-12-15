export type Num = number | null;
export interface Fact { value: Num; source: string; label?: string }
export type Activity = "Receiving" | "Storage" | "Preparation" | "Shipping" | "Administration" | "Other";
export interface Task {
  name: string; activity: Activity; unit: string; units: number; seconds: number;
  hours: number; cost: Num; roles: Record<string, number>;
}
export interface Staff { id: string; label: string; hours: Num; employees: Num; salary: Num; cost: Num }
export interface Equipment { name: string; hours: Num; units: number; price: number; life: number; maintenance: number; cost: number }
export interface Surface { quay: Num; storage: Num; specific: Num; admin: Num; sections: Num; rent: Num; total: Num }
export interface Check { tab: TabId; level: "manque" | "ecart"; title: string; detail: string; source: string }
export interface Kpi {
  id: string; name: string; definition: string; op: "≥" | "≤" | "≈" | null; target: Num;
  unit: string; basis: string; baseline: Fact | null;
}
export type TabId = "cover" | "overview" | "flows" | "operations" | "resources" | "costs" | "network" | "kpi" | "3d";

export interface Data {
  meta: { exportedAt: string; workbook: string; layout: string; workbookModified: string | null; recalculated: number; missing: string[] };
  inputs: Record<string, Fact>;
  flows: Record<"trucks_in" | "trucks_out" | "pallets_in" | "bulk_boxes_in" | "homogeneous_out" | "picked_boxes_out", Num[]> & { source: string };
  tasks: Task[]; staff: Staff[]; staffTotal: number; staffHours: number;
  opening: Record<"days" | "hours_per_day" | "people_avg" | "people_peak" | "staff" | "work_hours" | "forklifts", Fact>;
  /** Mois de pointe : manutentionnaires prêtés par nos autres sites, en plus de l'équipe permanente. */
  pool: { hours: Fact; cost: Fact; monthly_needed: Num[]; monthly_pool: Num[]; source: string };
  /** Les tapis servent les références de classe A. Les chariots servent toutes les autres. */
  picking: { belt_boxes: Fact; belt_references: Fact; belt_share: Fact; belt_saving: Fact; tiers: { tier: string; references: Num; boxes: Num; method: string }[]; source: string };
  timetable: { activity: string; start: number; end: number; hours: Num }[];
  promise: { days: number; kind: string; share: number }[];
  equipment: Equipment[];
  inventory: { name: string; quantity: number; price: number; cost: number }[];
  /** Racks achetés : absents du loyer. Les couloirs à gravité servent les références de classe A, au pied des tapis. */
  racks: Record<"bays" | "places" | "needed" | "stored" | "picking" | "gravity" | "cost", Fact> & { items: { name: string; units: number; price: number; life: number; maintenance: number; cost: number }[] };
  forklift: { model: string; price: number; hours: number; count: number; yearly_price: Num; onboard: Num; battery: Num; maintenance: Num; per_unit: Num; cost: Num; source: string };
  systems: { name: string; cost: number; counted: boolean }[];
  costs: Record<"personnel" | "equipment_inventory" | "forklifts" | "systems" | "rent" | "pool" | "resale" | "total" | "price" | "overhead" | "ebit" | "overhead_share" | "ebit_share" | "markup" | "per_outbound_pallet", Fact>;
  footprint: { standard: Surface; tall: Surface; selected: string | null; offices: Fact; rent_per_m2: Fact; source: string };
  quays: Record<"needed" | "inbound" | "outbound" | "lane" | "pitch" | "trucks_design_day" | "reception_hours" | "dock_hours" | "area", Fact>;
  storage: Record<"pallet_width" | "pallet_length" | "pallet_height" | "mass_pallets" | "mass_area" | "yard_eur" | "yard_wide" | "yard_per_stack", Fact>;
  network: { department: string; hours: number; population: number }[];
  networkStats: { mean_hours: number; population: number; farthest: { department: string; hours: number }; source: string };
  kpi: { list: Kpi[]; demo: { month: string; values: Record<string, number>; series: Record<string, number[]> } };
  checks: Check[];
  /** `parts` : les morceaux d'une swimlane, plus lisibles que le schéma entier. `numbers` : les numéros dans le rapport, un par partie (un seul pour tout le schéma, parfois). */
  exhibits: Record<string, ExhibitFile>;
  telescopic: TelescopicOption | null;
  /** Heures limites de commande : normales, urgentes, et départ du dernier camion. */
  cutoff: Record<"normal" | "urgent" | "last_truck" | "office_closes", Fact> & { source: string };
}

export interface ExhibitFile { file: string; date: string; parts?: string[]; title: string | null; numbers: string[] }
/** « exhibit 16 » ou « exhibits 3 to 5 » : le numéro du schéma dans le rapport, pas celui de son fichier. */
export const exhibitName = (e: ExhibitFile | undefined, part?: number) => {
  const n = e?.numbers ?? [];
  if (!n.length) return "exhibit";
  if (part != null) return `Exhibit ${n[part] ?? n[0]}`;
  return n.length > 1 ? `Exhibits ${n[0]} to ${n[n.length - 1]}` : `Exhibit ${n[0]}`;
};
/** Plusieurs schémas, « exhibits 3 to 12 » : du plus petit au plus grand numéro. */
export const exhibitRange = (list: (ExhibitFile | undefined)[]) => {
  const n = list.flatMap((e) => e?.numbers ?? []).map(Number).sort((a, b) => a - b);
  return n.length ? `exhibits ${n[0]} to ${n[n.length - 1]}` : "exhibits";
};

/** Les tapis de picking du plan : ils font partie de l'offre de base. */
export interface Belts {
  count: number; /** Part de la capacité annuelle utilisée. */ capacity_use: number; items: { id: string; x_center: number; y0: number; y1: number; width: number }[];
  collector: { path: [number, number][]; width: number; end_station: { x: number; y: number }; gated_crossing: { x: number; y0: number; y1: number } };
}
/** Les convoyeurs télescopiques : une option, masquée au départ. Leur place vient de la porte, dans le plan en cours. */
export interface Telescopic { items: { id: string; door: string; width: number }[] }
/** Une idée à étudier, hors de l'offre : ses chiffres ne se mélangent jamais à ceux du cas de base. */
export interface TelescopicOption {
  scene: Telescopic; count: number; price: number; equipment: number; saving: number; cases: { price: number; saving: number }[]; handlers: { base: Num; option: number }; source: string;
  /** Le texte de l'équipe : les lignes de l'encadré et la section du rapport. */
  text: { title: string | null; warning: string | null; note: string | null; lines: { label: string; text: string }[]; report: string[] };
}

interface Rect { x0: number; y0: number; x1: number; y1: number }
export interface Layout {
  building: { width_x: number; depth_y: number; area_m2: number; ground_area_need_m2: number; clear_height_m: number };
  dock_doors: { id: string; x_center: number; width: number; height: number; default_use: string }[];
  fire_exits: { x: number; y: number }[];
  fire_exit_max_gap_m: number;
  zones: (Rect & { id: string; name: string; area_m2?: number })[];
  staff: { total: number; admin: number; supervisors: number };
  mezzanine: Rect & { z: number };
  racks: {
    /** `bays` compte les travées réelles : une rangée à gravité en a deux dans la profondeur. */
    rows: (Rect & { id: string; ground_level: string; bays: number; kind: "single" | "double" | "gravity" })[]; aisles: { x0: number; x1: number }[]; row_y0: number; row_y1: number;
    bays_per_row: number; bay_width: number; pallets_per_bay_per_level: number; beam_heights: number[]; levels: number; aisle_width: number; capacity_positions: number;
    total_bays: number; spare_bays_not_built: number; gravity_lanes: { references: number; places: number; lane_section_m: number };
  };
  /** Allées de tapis, réservées aux piétons. */
  belt_aisles: { id: string; x0: number; x1: number; width: number }[];
  mass_storage: { lane_blocks: (Rect & { lanes: number; access_from: string })[]; access_aisles: { x0: number; x1: number }[]; capacity_positions: number; lane_depth_pallets: number; stack_height: number };
  conveyors: { belt_modules: Belts };
  operations: { pallets_per_inbound_truck: number; reception_window: string; shipping_window: string };
  /** Les engins du classeur, avec leur nombre. */
  equipment: Record<"reach_trucks" | "manual_pallet_jacks" | "electric_pallet_jack" | "aerial_platform" | "floor_scrubber", { count: number }>;
  outside: { truck_apron: Rect; pallet_yard: Rect & { area_m2: number } };
  needs_at_peak: { rack_storage: number; cans_mass: number; picking_slots: number };
}

/** Le petit script en tête de page (`vite.config.ts`) a déjà demandé ces fichiers : on reprend ses réponses, une seule fois. */
const early = (globalThis as { early?: Record<string, Promise<Response>> }).early ?? {};

export async function load(): Promise<{ data: Data; layout: Layout }> {
  const get = async (f: string) => {
    const asked = early[f]; delete early[f];
    const r = await (asked ?? fetch(`${import.meta.env.BASE_URL}data/${f}`, { cache: "no-store" }));
    if (!r.ok) throw new Error(`${f} (${r.status})`);
    return r.json();
  };
  const [data, layout] = await Promise.all([get("ducoll.json"), get("warehouse_layout.json")]);
  return { data, layout };
}

export const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Teintes de tuile, voir `.tile[data-hue]` dans styles.css. */
export type Hue = "blue" | "orange" | "amber" | "green" | "violet" | "pink" | "graph" | "lime";

/** Une couleur par activité, la même dans tous les onglets et sur le plan. Palette validée sur fond #101013. */
export const ACTIVITIES: Record<Activity, { label: string; color: string; hue: Hue }> = {
  Receiving: { label: "Reception", color: "#e8662e", hue: "orange" },
  Storage: { label: "Storage", color: "#4f78f5", hue: "blue" },
  Preparation: { label: "Preparation", color: "#bf8f0e", hue: "amber" },
  Shipping: { label: "Shipping", color: "#23a87c", hue: "green" },
  Administration: { label: "Administration", color: "#9a7bf0", hue: "violet" },
  Other: { label: "No activity", color: "#8b8b96", hue: "graph" },
};
/** Accent de l'interface : sélection, cible, valeur à retenir. Jamais une activité. */
export const ACCENT = "#e8ff1f";
/** Un graphique à une seule série. */
export const FIRST = "#ffffff";
/** Un graphique à deux séries : deux teintes franches, jamais deux nuances de gris. */
export const PAIR = ["#5cc8ff", "#ffc53d"] as const;
/** Des catégories qui ne sont pas des activités : postes de coût, métiers, équipes. Toujours avec une légende. */
export const MIX = [ACCENT, "#ff5c9a", "#35c4f0", "#ff8a3d", "#a67bff"] as const;

const nf = (d: number) => new Intl.NumberFormat("en-GB", { maximumFractionDigits: d, minimumFractionDigits: d });
export const ABSENT = "not in the workbook";
export const num = (v: Num | undefined, d = 0) => (v == null ? ABSENT : nf(d).format(v));
export const eur = (v: Num | undefined, d = 0) => (v == null ? ABSENT : `${v < 0 ? "−" : ""}€${nf(d).format(Math.abs(v))}`);
export const pct = (v: number, d = 0) => `${nf(d).format(v * 100)}%`;
export const compact = (v: number) =>
  Math.abs(v) >= 1e6 ? `${nf(1).format(v / 1e6)}M` : Math.abs(v) >= 1e4 ? `${nf(0).format(v / 1e3)}k` : nf(0).format(v);
/** Valeur suivie de son unité : le signe % est collé, les autres unités sont séparées. */
export const withUnit = (v: string, unit: string) => (unit === "%" ? `${v}%` : `${v} ${unit}`);
export const hour = (h: number) => `${String(h).padStart(2, "0")}:00`;
export const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
export const sum = (a: Num[]) => a.reduce<number>((s, v) => s + (v ?? 0), 0);

const CLEAR: Record<string, string> = {
  "Morning shift (8 h)": "Morning shift",
  "Afternoon shift (8 h)": "Afternoon shift",
  "Supplier reception window": "Supplier reception",
  "Replenishment of picking zone": "Picking replenishment",
  "Picking & wrapping": "Picking and wrapping",
  "Customer shipping window (loading)": "Loading of shipments",
  "Office: orders, admin, KPIs": "Office: orders, KPIs",
  "Pallet Jack/Order Picker": "Pallet jack / order picker",
  "Fixed Terminal": "Fixed terminal",
  "Portable Terminal": "Portable terminal",
  "Electric Pallet Jack": "Electric pallet jack",
  "Stretch Wrapper": "Stretch wrapper",
  "Nacelle": "Aerial work platform",
  "Box picking <10 kg with trolley and one pallet": "Box picking under 10 kg, with a trolley",
  "Box picking 10–20 kg with trolley and one pallet": "Box picking 10 to 20 kg, with a trolley",
  "Box picking >20 kg with trolley and one pallet": "Box picking over 20 kg, with a trolley",
  "Mop Machine": "Floor scrubber",
  "Pallet Swapper": "Pallet swapper",
  "Belt conveyor – picking per order": "Picking belt",
  "Gravity lanes for tier-A pick faces (rear refill)": "Gravity lanes for tier A, refilled from the rear",
  "Pallets": "New EUR pallets",
  "Stretch Wrap": "Stretch wrap",
  "Barcode syst/month": "Barcode system",
  "WMS/month": "WMS (warehouse management system)",
  "Forklift embarqued system / forklift/month": "Forklift on-board terminal",
  // Tâches et unités : fautes de frappe et calques du français, corrigés à l'affichage seulement.
  "Driver reception, control of transport documents": "Driver check-in and transport document check",
  "Driver assistance for docking": "Helping drivers dock",
  "Verification that deliveries received match deliveries expected": "Checking that deliveries received match deliveries expected",
  "Supervision of reception": "Reception supervision",
  "Unloading pallets 80 x 120 with pallet truck": "Unloading 80×120 pallets with a pallet truck",
  "Unloading pallets 100 x 120 with pallet truck": "Unloading 100×120 pallets with a pallet truck",
  "Manual unloading and palletizing of less than 10 kg bulk boxes": "Manual unloading and palletizing of bulk boxes under 10 kg",
  "Manual unloading and palletizing of 10 kg to 20 kg bulk boxes": "Manual unloading and palletizing of bulk boxes, 10 to 20 kg",
  "Manual unloading and palletizing of more than 20 kg bulk boxes": "Manual unloading and palletizing of bulk boxes over 20 kg",
  "Quantitative control of pallets by bar code reading": "Pallet count by barcode scan",
  "Quantitative control of packages with bar code reading": "Box count by barcode scan",
  "Date control (best-before date) to the pallet with barcode reading": "Best-before date check per pallet by barcode scan",
  "Quality Control Level 1": "Quality control, level 1",
  "Labeling of received pallets (label sticking on the right pallet)": "Labelling of received pallets",
  "Supply of pallets": "Pallet supply",
  "Filming made pallets": "Wrapping of built pallets",
  "Claim for inssuance with the carrier (file writing)": "Filing a claim with the carrier",
  "Carrier signature and acquittal": "Carrier signature and discharge",
  "Entering receptions in a computer system on expected interfaced reception": "Entering receptions in the system against expected deliveries",
  "Validation of receptions in a computer system": "Validating receptions in the system",
  "Issue of the entry journal": "Issuing the goods-in log",
  "Inform shipper in case of anomaly": "Informing the shipper of anomalies",
  "Getting instruction from on-board terminal": "Getting instructions from the on-board terminal",
  "Transfer of  standard pallets to mass zones": "Transfer of standard pallets to mass storage",
  "Destocking of standard pallets to picking zone": "Moving standard pallets from storage to picking",
  "Validation of movement by on-board terminal": "Confirming moves on the on-board terminal",
  "Destocking of standard pallets in racks to expedition area": "Moving standard pallets from racks to shipping",
  "Destocking of standard pallets in mass zone to expedition area": "Moving standard pallets from mass storage to shipping",
  "Picker briefing at fixed workstation": "Picker briefing at the fixed terminal",
  "Loading picking trolley with one pallet": "Loading the picking trolley with one pallet",
  "Box picking <10 kg – belt conveyor, picking per order": "Box picking under 10 kg, onto the belt",
  "Box picking 10–20 kg – belt conveyor, picking per order": "Box picking 10 to 20 kg, onto the belt",
  "Box picking >20 kg – belt conveyor, picking per order": "Box picking over 20 kg, onto the belt",
  "Moving picked orders to shipping dock areas": "Moving picked orders to the shipping docks",
  "Barcode scanning control of homogeneous pallet preparations": "Barcode check of homogeneous pallets",
  "Printing Bill of Lading": "Printing the bill of lading",
  "Sorting orders by delivery route/shippement/truck": "Sorting orders by delivery route, shipment and truck",
  "Labeling outbound pallets or roll cages": "Labelling outbound pallets or roll cages",
  "Loading trucks using standard material handling equipment": "Loading trucks with standard handling equipment",
  "Providing delivery notes (BL) and carrier handover confirmation": "Issuing delivery notes and confirming carrier handover",
  "Cross-checked / disputed inventories": "Joint and disputed stock counts",
  "Billing of service provider operations": "Billing of the provider's operations",
  "Pallet swap 100x120 to 80x120 at reception": "Pallet swap from 100×120 to 80×120 at reception",
  "Supply of MT 80x120 pallets to transfer station": "Supply of empty 80×120 pallets to the transfer station",
  "Stacking and loading excess 100x120 pallets for resale": "Stacking and loading surplus 100×120 pallets for resale",
  "EAN 128 Compliance check (1st box/line)": "EAN 128 compliance check (first box of each line)",
  "Relabeling of non EAN 128 boxes": "Relabelling of boxes without EAN 128",
  "Final scan mixed pallets at loading": "Final scan of mixed pallets at loading",
  "order lines": "order line",
  "pallet removeds": "pallet removed",
  "pallet recieved  80x120": "80×120 pallet received",
  "pallet recieved  100x 120": "100×120 pallet received",
  "box<10 kg recieved": "box received, under 10 kg",
  "box 10 à 20 kg recieved": "box received, 10 to 20 kg",
  "box plus de 20 kg recieved": "box received, over 20 kg",
  "recieved pallets": "pallet received",
  "box recieved": "box received",
  "assembled pallet": "built pallet",
  "recieved and exiting pallets": "inbound or outbound pallet",
  "exiting-pallets equivalent": "outbound pallet equivalent",
  "Stored and exiting pallets": "stored or outbound pallet",
  "exiting pallets": "outbound pallet",
  "pallets prepared with boxes": "mixed pallet",
  "box prepared": "box picked",
  "pallets + Rolls": "pallet or roll cage",
  "homogenous pallet sent": "homogeneous pallet shipped",
  "expedition": "shipment",
  "pallet sent": "pallet shipped",
  "references": "SKU",
  "pallets location (ground and rack)": "pallet location (ground and rack)",
  "pallet entered": "inbound pallet",
  "pallets entered": "inbound pallet",
  "pallet converted 100x120": "100×120 pallet swapped",
  "freed pallet 100x120": "freed 100×120 pallet",
  "handling unit validated (mixed)": "mixed handling unit validated",
};
/** Libellé du classeur, rendu lisible. Un libellé inconnu reste tel quel. */
export const clear = (s: string) => CLEAR[s.trim()] ?? s.trim();
