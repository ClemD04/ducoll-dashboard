#!/usr/bin/env python3
"""Exporte les chiffres du classeur Excel vers dashboard/public/data/.

Le classeur est ouvert en lecture seule et n'est jamais enregistré.
Les valeurs sont cherchées par libellé (pas par adresse de cellule), pour
résister aux lignes ajoutées ou déplacées. Une valeur introuvable est exportée
à null et listée dans meta.missing : rien n'est inventé.
Les résultats enregistrés peuvent être vides ou périmés : recalc.py refait le
calcul en mémoire, avec les formules du classeur.

Usage : python scripts/export_data.py [chemin/vers/classeur.xlsm]
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import math
import re
import shutil
import sys
import unicodedata
import warnings
from pathlib import Path

import openpyxl

from exhibits import png_without_title, svg_without_title
from recalc import Recalc

warnings.filterwarnings("ignore", module="openpyxl")

DASH = Path(__file__).resolve().parents[1]
ROOT = DASH.parent
OUT = DASH / "public" / "data"
EXHIBITS_OUT = DASH / "public" / "exhibits"
WORKBOOK = ROOT / "Ducoll_Bid_Details.xlsm"
LAYOUT = ROOT / "Exhibits" / "exhibit_3_layout" / "warehouse_layout_v8.json"
# option télescopique : les convoyeurs et le texte du rapport, jamais mélangés à l'offre de base
OPTION_LAYOUT = ROOT / "Conveyor option" / "warehouse_layout_v3.json"
OPTION_TEXT = ROOT / "Conveyor option" / "Conveyor_option_report_text.md"
# les schémas du rapport : une clé du site, puis un fichier par partie, dans Exhibits/.
# Les exhibits finaux (dossier Final) portent le numéro du rapport dans leur nom ; on prend le SVG de Final/SVG s'il existe, sinon le PNG.
# La carte et les KPI gardent leur ancien fichier : leur numéro du rapport est dans config/exhibits.json.
EXHIBITS = {
    "1": ["Final/exhibit_02_flow"],
    "2a": ["Final/exhibit_03_reception_part1", "Final/exhibit_04_reception_part2", "Final/exhibit_05_reception_part3"],
    "2b": ["Final/exhibit_06_storage_part1", "Final/exhibit_07_storage_part2"],
    "2c": ["Final/exhibit_08_preparation_part1", "Final/exhibit_09_preparation_part2"],
    "2d": ["Final/exhibit_10_shipping_part1", "Final/exhibit_11_shipping_part2"],
    "2e": ["Final/exhibit_12_administration"],
    "3": ["Final/exhibit_13_layout"],
    "4": ["exhibit_4_map/exhibit_4_map"],
    "5": ["exhibit_5_kpi_dashboard/exhibit_5_kpi_dashboard"],
    "6a": ["Final/exhibit_14_org_chart"],
    "6b": ["Final/exhibit_15_timetable"],
}


def exhibit_source(rel: str) -> Path | None:
    """Le fichier d'un schéma : SVG d'abord (Final/SVG pour les finaux), PNG sinon."""
    p = ROOT / "Exhibits" / rel
    for c in (p.parent / "SVG" / f"{p.name}.svg", p.with_suffix(".svg"), p.with_suffix(".png")):
        if c.exists():
            return c
    return None


# noms d'activité de la feuille Chosen Tasks, vers ceux du site
ACTIVITY = {"Reception": "Receiving", "Storage": "Storage", "Preparation": "Preparation", "Shipping": "Shipping", "Admin": "Administration"}


def norm(s) -> str:
    s = unicodedata.normalize("NFKD", str(s)).encode("ascii", "ignore").decode()
    s = s.lower().replace("recieved", "received")
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


def is_num(v) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool)


class Book:
    def __init__(self, path: Path):
        self.wb = openpyxl.load_workbook(path, data_only=True, keep_vba=False)
        self.missing: list[str] = []
        # les feuilles « Ardalan's » sont des brouillons : rien n'en vient
        calc = Recalc(openpyxl.load_workbook(path, keep_vba=False), self.wb)
        calc.run(skip=[s for s in self.wb.sheetnames if s.startswith("Ardalan")])
        self.recalculated = len(calc.changed)
        # une cellule qu'on n'a pas su recalculer est traitée comme absente, jamais lue périmée
        for ref in calc.unknown:
            sheet, cell = ref.rsplit("!", 1)
            self.wb[sheet][cell].value = None

    def rows(self, sheet: str):
        if sheet not in self.wb.sheetnames:
            self.missing.append(f"sheet “{sheet}”")
            return []
        return list(self.wb[sheet].iter_rows())

    def find(self, sheet: str, label: str, value_col: str = "B", label_col: str = "A", prefix: bool = False):
        """Valeur numérique de la colonne value_col, sur la ligne dont le libellé correspond."""
        if sheet not in self.wb.sheetnames:
            self.missing.append(f"{sheet}: {label}")
            return {"value": None, "source": f"{sheet}"}
        ws, want = self.wb[sheet], norm(label)
        for cell in ws[label_col]:
            if cell.value is None:
                continue
            got = norm(cell.value)
            if got == want or (prefix and got.startswith(want)):
                v = ws[f"{value_col}{cell.row}"].value
                if is_num(v):
                    return {"value": v, "source": f"{sheet}!{value_col}{cell.row}"}
        self.missing.append(f"{sheet}: {label}")
        return {"value": None, "source": sheet}

    def table(self, sheet: str, header: str, end=lambda r: r[0] is None) -> list[dict]:
        """Lignes sous la ligne d'en-tête dont la première cellule vaut header."""
        rows = [[c.value for c in r] for r in self.rows(sheet)]
        for i, r in enumerate(rows):
            if r and r[0] is not None and norm(r[0]) == norm(header):
                out = []
                for body in rows[i + 1:]:
                    if end(body):
                        break
                    out.append({str(h): v for h, v in zip(r, body) if h is not None})
                return out
        self.missing.append(f"{sheet}: table “{header}”")
        return []


def derived(value, formula: str):
    return {"value": value, "source": f"calculation: {formula}"}


def div(a, b):
    return a / b if a is not None and b else None


def timetable(book: Book):
    """Le planning du classeur n'est qu'un coloriage : on relit les cellules colorées."""
    ws = book.wb["Timetable"]
    head = next(r for r in ws.iter_rows() if norm(r[0].value or "") == "activity")
    hours = {c.column: c.value.hour for c in head if isinstance(c.value, dt.time)}
    out = []
    for row in ws.iter_rows(min_row=head[0].row + 1):
        if not row[0].value:
            break
        on = [hours[c.column] for c in row if c.column in hours and c.fill.fill_type == "solid"]
        if on:
            declared = row[-1].value
            out.append({"activity": row[0].value, "start": min(on), "end": max(on) + 1, "hours": declared})
    return out


def promise(book: Book):
    for row in book.rows("Timetable"):
        t = row[0].value
        if isinstance(t, str) and "delivery promise" in t.lower():
            m = re.findall(r"D\+(\d+) \((\w+), (\d+)%\)", t)
            return [{"days": int(d), "kind": k, "share": int(p) / 100} for d, k, p in m]
    book.missing.append("Timetable: delivery promise")
    return []


def network(book: Book, site: str):
    ws = book.wb["Driving Times French Department"]
    head = next(r for r in ws.iter_rows() if str(r[0].value or "").startswith("Matrix of driving"))
    col = {c.value: c.column for c in head if c.value}
    pop_col = col["Population"]
    names = [r[0] for r in ws.iter_rows(min_row=head[0].row + 1) if r[0].value]
    site_row = next(c.row for c in names if c.value == site)
    rows = []
    for c in names:
        days = ws.cell(site_row, col[c.value]).value
        rows.append({"department": c.value, "hours": days * 24, "population": ws.cell(c.row, pop_col).value})
    return sorted(rows, key=lambda r: r["hours"])


FLOWS = "Flow Calculator"


def monthly(book: Book, label: str):
    for row in book.rows(FLOWS):
        if row[0].value and norm(row[0].value).startswith(norm(label)):
            return [c.value for c in row[1:13]]
    book.missing.append(f"{FLOWS}: {label}")
    return [None] * 12


def peak_cover(book: Book):
    """Manutentionnaires prêtés par les autres sites aux mois de pointe : heures par mois, et part au-delà de l'équipe permanente."""
    row = {norm(r[0].value): [c.value for c in r[2:14]] for r in book.rows("Personnel Costs") if r[0].value}
    f = lambda l: book.find("Personnel Costs", l)
    for l in ("Handler hours needed", "Pool hours needed"):
        if norm(l) not in row:
            book.missing.append(f"Personnel Costs: {l}")
    return {
        "hours": f("Pool hours per year"), "cost": f("PEAK COVER COST PER YEAR (€)"),
        "monthly_needed": row.get(norm("Handler hours needed"), [None] * 12),
        "monthly_pool": row.get(norm("Pool hours needed"), [None] * 12), "source": "Personnel Costs",
    }


def picking_split(book: Book):
    """Classes ABC : les tapis servent les références de classe A stockées en rack, les chariots servent les autres."""
    sheet = "References_SKU Calculator"
    rows = [r for r in book.table(sheet, "Tier", end=lambda r: r[0] not in ("A", "B", "C"))]
    return {"belt_boxes": book.find("Conveyor Conclusion", "Volume today (boxes / year)"), "belt_references": book.find("Inputs", "References on belts"),
            "belt_share": book.find("Inputs", "Belt share of picked boxes"), "belt_saving": book.find("Conveyor Conclusion", "Net saving today (€ / year)"),
            "tiers": [{"tier": r["Tier"], "references": r["Share of references"], "boxes": r["Share of boxes picked"], "method": r["Picking method"]} for r in rows],
            "source": f"{sheet}, Inputs, Conveyor Conclusion"}


# coquille du texte source : les deux nombres sont inversés (9 900 h demandent 9 personnes, 14 100 h en demandent 12)
TEXT_FIXES = {"which is 12 handlers instead of 9": "which is 9 handlers instead of 12"}


def racking(book: Book):
    """Les racks achetés : le tableau sous le titre « Racking » de la feuille du matériel."""
    sheet = "Equipment & Inventory Costs"
    rows = [[c.value for c in r] for r in book.rows(sheet)]
    at = next((i for i, r in enumerate(rows) if norm(r[0] or "").startswith("racking")), None)
    if at is None:
        book.missing.append(f"{sheet}: Racking")
        return []
    out = []
    for r in rows[at + 2:]:
        if r[0] is None or norm(r[0]).startswith("total"):
            break
        row = {str(h): v for h, v in zip(rows[at + 1], r) if h is not None}
        if not is_num(row["Cost/Yr"]):
            book.missing.append(f"{sheet}: {row['Item']}")
        out.append({"name": row["Item"], "units": row["Units Needed"], "price": row["Unit Price"], "life": row["Life/Yrs"],
                    "maintenance": row["Maintenance %"] or 0, "cost": row["Cost/Yr"]})
    return out


def order_cutoff(book: Book):
    """Heures limites de commande (feuille Order Cutoff Calculator) : commandes normales, urgentes, dernier camion."""
    g = lambda l: book.find("Order Cutoff Calculator", l)
    return {"normal": g("Normal cut-off"), "urgent": g("Urgent cut-off"), "last_truck": g("Last truck leaves"),
            "office_closes": g("Office closes"), "source": "Order Cutoff Calculator"}


def option_text(book: Book, racks: dict):
    """Le texte écrit par l'équipe : les lignes de l'encadré, et la section du rapport. Il est repris tel quel,
    sauf les coquilles de TEXT_FIXES et le gain des tapis de picking, relu dans le classeur."""
    if not OPTION_TEXT.exists():
        book.missing.append(OPTION_TEXT.name)
        return None
    raw = OPTION_TEXT.read_text()
    for wrong, right in TEXT_FIXES.items():
        raw = raw.replace(wrong, right)
    belts = book.find("Conveyor Conclusion", "Net saving today (€ / year)")["value"]
    if belts is not None:
        raw = re.sub(r"(net saving is about |already in the base offer, about )[\d,]+( EUR per year)", lambda m: f"{m[1]}{round(belts):,.0f}{m[2]}", raw)
    # le texte date du classeur du 14 déc. : le nombre de références et les places à gravité sont relus
    refs = book.find("Inputs", "References on belts")["value"]
    if refs is not None:
        raw = re.sub(r"\b\d+( tier-A references\b|( references)(?=, [\d,]+ boxes a year))", lambda m: f"{round(refs)}{m[1]}", raw)
    lanes = next((r for r in racks["items"] if re.search("gravity", r["name"], re.I)), None)
    if lanes and lanes["cost"] is not None:
        raw = re.sub(r"[\d,]+ gravity-lane places \([\d,]+ EUR per year\)", f"{round(lanes['units']):,} gravity-lane places ({round(lanes['cost']):,} EUR per year)", raw)
    sections = {norm(t): body.strip() for t, body in re.findall(r"^## (.+)\n([\s\S]*?)(?=^## |\Z)", raw, re.M)}
    panel = next((v for k, v in sections.items() if k.startswith("dashboard panel")), "")
    lines = dict(re.findall(r"^- ([^:\n]+): (.+)$", panel, re.M))
    report = [b.strip() for b in sections.get("report section", "").split("\n\n") if b.strip()]
    prices = re.search(r"\(([\d,]+) to ([\d,]+) EUR per conveyor\)", panel)
    if not lines or not report or not prices:
        book.missing.append(f"{OPTION_TEXT.name}: dashboard panel")
        return None
    return {"title": lines.pop("Title", None), "warning": lines.pop("Warning line", None), "note": lines.pop("Note", None),
            "lines": [{"label": k, "text": v} for k, v in lines.items()], "report": report,
            "prices": sorted(int(p.replace(",", "")) for p in prices.groups())}


def telescopic_option(book: Book, staff: list[dict], layout: dict, racks: dict):
    """Option télescopique, recalculée avec les hypothèses de Bulk Unloading et les salaires chargés de Personnel Costs.
    Le texte vient du rapport. Les convoyeurs vont aux portes du plan en cours : les coordonnées du plan v3 sont ignorées."""
    text = option_text(book, racks)
    if not OPTION_LAYOUT.exists() or not text:
        return None
    b = lambda l, **k: book.find("Bulk Unloading", l, **k)["value"]
    handler = next(s for s in staff if s["id"] == "handler")
    per_person = book.find("Personnel Costs", "Manual Laborer", "C")["value"]
    hours, cut, price = b("Handler hours / year"), b("Time saved by the telescopic conveyor (% of task time)"), b("Price of one telescopic conveyor, installed (€)")
    life, upkeep, crew = b("Depreciation period (years)"), b("Maintenance + energy (% of price / year)"), b("Handlers per telescopic conveyor (one dock)")
    if None in (hours, cut, price, life, upkeep, crew, per_person, handler["salary"]):
        return None
    wage, rate = handler["salary"] / per_person, 1 / life + upkeep
    n = math.ceil(math.ceil(hours * (1 - cut) / per_person) / crew)
    net = lambda p: hours * cut * wage - n * p * rate
    doors = {d["id"] for d in layout["dock_doors"]}
    items = [{"id": t["id"], "door": t["door"], "width": t["width"]} for t in json.loads(OPTION_LAYOUT.read_text())["conveyors"]["telescopic"]["items"] if t["door"] in doors]
    return {
        "scene": {"items": items}, "text": {k: v for k, v in text.items() if k != "prices"}, "count": n, "price": price,
        "equipment": n * price * rate, "saving": net(price),
        "cases": [{"price": p, "saving": net(p)} for p in sorted({*text["prices"], price})],
        "handlers": {"base": handler["employees"], "option": math.ceil((handler["hours"] - hours * cut) / per_person)},
        "source": f"{OPTION_TEXT.name}. Results recalculated from Bulk Unloading and Personnel Costs",
    }


def main() -> None:
    if len(sys.argv) > 1:
        src = Path(sys.argv[1]).expanduser().resolve()
    else:
        src = WORKBOOK
    raw = src.read_bytes()
    book = Book(src)
    f = book.find
    activities_cfg = json.loads((DASH / "config" / "activities.json").read_text())
    kpi = json.loads((DASH / "config" / "kpi.json").read_text())
    layout = json.loads(LAYOUT.read_text())

    inp = lambda label, **k: f("Inputs", label, **k)
    inputs = {
        "boxes_per_pallet": inp("Boxes per received/shipped homogeneous pallet"),
        "boxes_per_mixed_pallet": inp("Boxes per mixed (picked) pallet"),
        "skus": inp("Number of SKUs", prefix=True),
        "cans_share": inp("Share of pallet flow in mass storage (cans)"),
        "customers": inp("Total Customers"),
        "inbound_trucks": inp("Inbound trucks / year"),
        "pallets_received": inp("Pallets of boxes received / year"),
        "bulk_boxes": inp("Bulk boxes received / year"),
        "pallets_built": inp("Pallets built from bulk boxes / year"),
        "inbound_pallets": inp("Total inbound pallets / year"),
        "homogeneous_out": inp("Homogeneous pallets shipped / year"),
        "boxes_picked": inp("Boxes picked (mixed pallets) / year"),
        "mixed_out": inp("Mixed pallets built / year"),
        "outbound_pallets": inp("Total outbound pallets / year"),
        "outbound_trucks": inp("Outbound trucks / year"),
        "orders": inp("Orders / year"),
        "order_lines": inp("Order lines / year"),
        "to_racks": inp("Inbound pallets to racks / year"),
        "to_mass": inp("Inbound pallets to mass zone (cans) / year"),
        "out_racks": inp("Homogeneous pallets out from racks / year"),
        "out_mass": inp("Homogeneous pallets out from mass zone / year"),
        "to_picking": inp("Pallets destocked to picking zone / year"),
        "locations": inp("Pallet locations (est.)"),
        "pallets_per_truck": inp("Pallets/Truck"),
        "bulk_boxes_per_truck": inp("Bulk Boxes/Truck"),
        "freed_pallets": inp("Received pallets 100x120 / year"),
        "boxes_in": inp("Total inbound boxes / year"),
        "kpi_dashboards": inp("KPI dashboards per year"),
    }

    # --- tâches, heures et coût de personnel par activité
    known = {norm(r["Task"]): r["Activity"] for r in book.table("Key Task Info", "Source row (Warehouse tasks)") if r.get("Task")}
    known[norm("Claim for inssuance with the carrier (file writing)")] = known.get(
        norm("Claim for issuance with the carrier (file writing)"))
    pcost = {norm(r["Task"]): r["Personnel Cost/Yr"] for r in book.table("Personnel Cost Calculator", "Task")}
    role_cols = {"Manual Laborer": "handler", "Driver": "driver", "Packer": "picker", "Admin.control": "admin", "Supervisor": "supervisor"}
    tasks = []
    for r in book.table("Chosen Tasks", "Task"):
        name = r["Task"].strip()
        activity = ACTIVITY.get(str(r.get("Activity") or "").strip()) or known.get(norm(name)) or activities_cfg.get(name)
        if not activity:
            book.missing.append(f"activity of the task “{name}”")
        hours = r["Units/Yr"] * r["Seconds/Unit"] / 3600
        tasks.append({
            "name": name, "activity": activity or "Other", "unit": r["Unit"], "units": r["Units/Yr"],
            "seconds": r["Seconds/Unit"], "hours": hours, "cost": pcost.get(norm(name)),
            "roles": {k: r[c] for c, k in role_cols.items() if r[c]},
        })
    by_name = {norm(t["name"]): t for t in tasks}

    # --- personnel
    staff_labels = [("handler", "Handlers", "Manual Laborer"), ("driver", "Forklift drivers", "Driver"),
                    ("picker", "Order pickers", "Packer"), ("admin", "Admin and control", "Admin/Control"),
                    ("supervisor", "Supervisors", "Supervisor")]
    staff = []
    for rid, label, excel in staff_labels:
        g = lambda c: f("Personnel Costs", excel, c)["value"]
        staff.append({"id": rid, "label": label, "hours": g("B"), "employees": g("D"), "salary": g("E"), "cost": g("F")})
    total_staff = sum(s["employees"] or 0 for s in staff)
    total_hours = sum(s["hours"] or 0 for s in staff)

    oh = lambda label, **k: f("Opening Hours", label, **k)
    opening = {
        "days": oh("Opening days per year", prefix=True),
        "hours_per_day": oh("Daily opening hours"),
        "people_avg": oh("People per shift – average day (permanent)"),
        "people_peak": oh("People per shift – busiest day (incl. pooled staff)"),
        "staff": oh("Permanent operational staff (people)"),
        "work_hours": oh("Hours of work per year"),
        "forklifts": oh("Forklifts needed", prefix=True),
    }

    # --- matériel et consommables
    equipment = [{
        "name": r["Equipment"], "hours": r["Hours/Yr"], "units": r["Units Needed"], "price": r["Unit Price"],
        "life": r["Life/Yrs"], "maintenance": r["Maintenance %"] or 0, "cost": r["Cost/Yr"],
    } for r in book.table("Equipment & Inventory Costs", "Equipment")]
    inventory = [{
        "name": r["Item"], "quantity": r["Quantity/Yr"], "price": r["Unit Price"], "cost": r["Cost/Yr"],
    } for r in book.table("Equipment & Inventory Costs", "Item")]
    fl = book.wb["Forklift Cost Calculator"]
    tot = next(r for r in fl.iter_rows() if r[5].value and is_num(r[6].value) and is_num(r[7].value)
               and not r[0].value and not r[2].value)
    chosen = next((r for r in fl.iter_rows(min_row=2, max_row=2)), None)
    forklift = {
        "model": chosen[0].value, "price": chosen[1].value, "hours": tot[5].value, "count": tot[6].value,
        "yearly_price": f("Forklift Cost Calculator", "Yearly Price/Forklift")["value"],
        "onboard": f("Forklift Cost Calculator", "Onboard system/forklift/yr")["value"],
        "battery": f("Forklift Cost Calculator", "Second battery/forklift/yr")["value"],
        "maintenance": f("Forklift Cost Calculator", "Maintenance/Forklift/yr")["value"],
        "per_unit": f("Forklift Cost Calculator", "Total/Yr/Forklift")["value"],
        "cost": f("Forklift Cost Calculator", "Total/Yr")["value"],
        "source": "Forklift Cost Calculator",
    }
    sys_rows = [r for r in book.table("Systems Costs", "IT systems cost")]
    systems = [{"name": r["IT systems cost"], "cost": r["Yearly Cost"],
                "counted": not re.search("forklift", r["IT systems cost"], re.I)} for r in sys_rows]

    # --- coûts
    tc = lambda l: f("Task Costs", l)
    pr = lambda l, **k: f("Pricing", l, **k)
    pool = peak_cover(book)
    total = f("Total Cost", "Total Cost")
    costs = {
        "personnel": tc("Personnel Costs"), "consumables": f("Equipment & Inventory Costs", "Total Equipment & Inventory/Yr"),
        "equipment_inventory": tc("Equipment & Inventory Costs"), "forklifts": tc("Forklift Costs"),
        "systems": tc("Systems Costs"), "rent": f("Total Cost", "Footprint Cost"), "total": total,
        "pool": tc("Peak cover (pooled staff)"), "resale": tc("Pallet resale credit (freed 100x120)"),
        "price": pr("PRICE – revenue (€/yr)"), "overhead": pr("Overhead (€/yr)"), "ebit": pr("EBIT (€/yr)"),
        "overhead_share": pr("Overhead share"), "ebit_share": pr("EBIT target"), "markup": pr("Markup on cost"),
        "per_outbound_pallet": derived(div(total["value"], inputs["outbound_pallets"]["value"]),
                                       "total cost ÷ pallets shipped"),
    }

    # --- surfaces, quais, stockage
    fc = lambda l, c, **k: f("Footprint Cost Calculator", l, c, **k)["value"]
    sel = next((r[1].value for r in book.rows("Footprint Cost Calculator") if r[0].value == "Selected option"), None)
    surface = lambda col: {"quay": fc("Quay Size", col), "storage": fc("Storage or Picking Size", col),
                           "specific": fc("Specific Areas", col), "admin": fc("Admin Size", col, prefix=True),
                           "sections": fc("Warehouse Sections", col), "rent": fc("Cost/Yr", col)}
    footprint = {"standard": surface("B"), "tall": surface("C"), "selected": sel,
                 "offices": f("Admin & Spec Areas Calc", "Offices"),
                 "rent_per_m2": f("Warehouse Rent", "Average cost per year per sqm"), "source": "Footprint Cost Calculator"}
    for k in ("standard", "tall"):
        parts = [footprint[k][p] for p in ("quay", "storage", "specific", "admin")]
        footprint[k]["total"] = sum(parts) if all(p is not None for p in parts) else None
    q = lambda l, **k: f("Quay Size Calculator", l, **k)
    # les portes sont partagées : réception le matin, expédition l'après-midi
    quays_in, quays_out = q("Quays Needed Inbound", prefix=True), q("Quays Needed Outbound")
    quays = {"needed": max((quays_in, quays_out), key=lambda x: x["value"] or 0), "inbound": quays_in, "outbound": quays_out,
             "trucks_design_day": q("1st Standard Dev Inbound Trucks/Day Peak", prefix=True),
             "lane": q("Length of Quay (M)"), "pitch": inp("Dock door pitch, centre to centre", prefix=True),
             "reception_hours": q("Supplier Reception Hours/Day"), "dock_hours": q("Dock time/inbound truck"),
             "area": q("Total Quay Area Needed (M2)")}

    sp = lambda l, **k: f("Storage or Picking Calc", l, **k)
    rack_costs = racking(book)
    racks = {"bays": sp("Rack bays", prefix=True), "places": sp("Rack pallet places installed", prefix=True), "needed": sp("Rack pallet places needed", prefix=True),
             "stored": sp("Stored pallets in racks", prefix=True), "picking": sp("Picking places", prefix=True), "gravity": sp("Gravity-lane places", prefix=True),
             "items": rack_costs, "cost": derived(sum(r["cost"] or 0 for r in rack_costs), "racks + gravity lanes (Equipment & Inventory Costs)")}
    # la feuille appelle « Length » le petit côté de la palette : on prend le petit et le grand
    side = [f("Pallet Dimensions", l) for l in ("Length", "Width")]
    side = sorted(side, key=lambda x: x["value"]) if all(x["value"] is not None for x in side) else side
    storage = {"pallet_width": side[0], "pallet_length": side[1], "pallet_height": f("Pallet Dimensions", "Height"),
               "mass_pallets": sp("Total Pallets Mass Storage"), "mass_area": sp("Mass Storage Footprint/Pallet (M2)")}
    # cour à palettes : stock de palettes vides, palettes 100×120 en trop, et nombre de palettes par pile (lu dans le libellé)
    sheet = "Admin & Spec Areas Calc"
    storage |= {"yard_eur": f(sheet, "Pallets on Hand"), "yard_wide": f(sheet, "Excess 100x120 for resale"), "yard_per_stack": {"value": None, "source": sheet}}
    for row in book.rows(sheet):
        if m := re.fullmatch(r"stacks of (\d+)", norm(row[0].value or "")):
            storage["yard_per_stack"] = {"value": int(m[1]), "source": f"{sheet}!A{row[0].row}"}
    if storage["yard_per_stack"]["value"] is None:
        book.missing.append(f"{sheet}: Stacks of")
    planning = timetable(book)

    net = network(book, "Essonne")
    pop = sum(r["population"] for r in net)
    net_stats = {"mean_hours": sum(r["hours"] * r["population"] for r in net) / pop,
                 "population": pop, "farthest": net[-1], "source": "Driving Times French Department, Essonne row × 24"}

    # --- références calculées pour les KPI
    pick_hours = next(s["hours"] for s in staff if s["id"] == "picker")
    destroyed = by_name.get(norm("Destruction management"), {}).get("units")
    relabel = by_name.get(norm("Relabeling of non EAN 128 boxes"), {}).get("units")
    trucks = (inputs["inbound_trucks"]["value"] or 0) + (inputs["outbound_trucks"]["value"] or 0)
    base = {
        "picking": derived(div(inputs["boxes_picked"]["value"], pick_hours),
                           "boxes picked ÷ order picker hours (Personnel Costs)"),
        "destroyed": derived(div(destroyed, 12), "pallets destroyed per year ÷ 12 (Chosen Tasks)"),
        "trucks_per_quay": derived(div(div(trucks, opening["days"]["value"]), quays["needed"]["value"]),
                                   "(inbound + outbound trucks) ÷ opening days ÷ quays"),
        "ean": derived(None if relabel is None or not inputs["boxes_in"]["value"] else 100 * relabel / inputs["boxes_in"]["value"],
                       "boxes relabelled ÷ all boxes received"),
    }
    for k in kpi["list"]:
        k["baseline"] = base.get(k["id"])

    # --- contrôles de cohérence : chaque point n'apparaît que si l'écart existe vraiment
    checks = []
    def check(tab, level, title, detail, source):
        checks.append({"tab": tab, "level": level, "title": title, "detail": detail, "source": source})
    n0 = lambda v: f"{v:,.0f}"
    n1 = lambda v: f"{v:,.1f}"
    pct = lambda v: f"{100 * v:.0f}%"

    if costs["price"]["value"] is None:
        check("costs", "manque", "No price in the workbook", "The Pricing sheet gives no price.", "Pricing")
    if opening["staff"]["value"] is not None and opening["staff"]["value"] != total_staff:
        check("resources", "ecart", f"Headcount: {total_staff} or {n0(opening['staff']['value'])} employees",
              f"Personnel Costs gives {total_staff} people, Opening Hours {n0(opening['staff']['value'])}.", "Personnel Costs / Opening Hours")
    if opening["forklifts"]["value"] != forklift["count"]:
        check("resources", "ecart", f"Forklifts: {forklift['count']:.0f} or {opening['forklifts']['value']:.0f}",
              f"Forklift Cost Calculator costs {forklift['count']:.0f}, Opening Hours states "
              f"{opening['forklifts']['value']:.0f}. The cost and the layout use {forklift['count']:.0f}.",
              "Forklift Cost Calculator / Opening Hours")
    window = next((t["hours"] for t in planning if norm(t["activity"]) == "supplier reception window"), None)
    used, per_truck, design = (quays[k]["value"] for k in ("reception_hours", "dock_hours", "trucks_design_day"))
    if window and used and per_truck and design and window != used:
        redo = math.ceil(per_truck * design / window)
        if redo != quays["needed"]["value"]:
            check("overview", "ecart", f"Docks: {n0(quays['needed']['value'])} or {redo}",
                  f"The dock calculation uses {n0(used)} reception hours per day, the Timetable gives {n0(window)}. "
                  f"With {n0(window)} hours, the same formula gives {redo} docks.", "Quay Size Calculator / Timetable")
    dash = by_name.get(norm("Creation of KPI dashboards"))
    nd = inputs["kpi_dashboards"]["value"]
    if dash and nd and dash["units"] > 10 * nd:
        check("costs", "ecart", f"KPI dashboards: {n0(dash['units'])} per year instead of {n0(nd)}",
              f"The task is counted per shipment (€{n0(dash['cost'])} per year), while the Inputs sheet plans "
              f"{n0(nd)} monthly dashboards.", "Chosen Tasks / Inputs")
    tr, tm = by_name.get(norm("Transfer of standard pallets to racks")), by_name.get(norm("Transfer of standard pallets to mass zones"))
    if tr and tm:
        extra_r, extra_m = tr["units"] - inputs["to_racks"]["value"], tm["units"] - inputs["to_mass"]["value"]
        h = (extra_r * tr["seconds"] + extra_m * tm["seconds"]) / 3600
        if h > 100:
            check("costs", "ecart", "Outbound pallets may be counted twice",
                  f"Transfers to racks and mass storage count both inbound and outbound pallets. Outbound pallets also have their own "
                  f"tasks for leaving storage. Possible gap: {n0(h)} driver hours per year.", "Chosen Tasks")
    target = next(k for k in kpi["list"] if k["id"] == "picking")["target"]
    bp = base["picking"]["value"]
    if bp and abs(target - bp) / bp > 0.1:
        check("kpi", "ecart", f"Picking productivity: target {n0(target)}, model {n1(bp)} boxes/h",
              "The exhibit 5 target and the workbook differ by more than 10%. "
              "The model value is boxes picked ÷ order picker hours.", "Personnel Costs / exhibit 5")
    if not rack_costs:
        check("costs", "manque", "The racks have no cost",
              f"The layout has {n0(layout['racks']['capacity_positions'])} rack positions. "
              "No row of the workbook carries their cost.", "Equipment & Inventory Costs")
    refs = f("References_SKU Calculator", "Total References")["value"]
    if refs and refs != inputs["skus"]["value"]:
        check("flows", "ecart", f"SKUs: {n0(refs)} or {n0(inputs['skus']['value'])}",
              f"The area calculation uses {n0(refs)} SKUs, the Inputs sheet {n0(inputs['skus']['value'])}.",
              "References_SKU Calculator / Inputs")
    ops, eq = layout["operations"], layout["equipment"]
    mass = layout["mass_storage"]
    for label, plan, xl, tol in [
        ("inbound trucks per year", ops["inbound_trucks_year"], inputs["inbound_trucks"]["value"], 0.5),
        ("outbound trucks per year", ops["outbound_trucks_year"], inputs["outbound_trucks"]["value"], 0.5),
        ("pallets per truck", ops["pallets_per_inbound_truck"], inputs["pallets_per_truck"]["value"], 0.5),
        ("dock doors", len(layout["dock_doors"]), quays["needed"]["value"], 0.5),
        ("forklifts", eq["reach_trucks"]["count"], forklift["count"], 0.5),
        ("dock door pitch (m)", layout["dock_doors"][1]["x_center"] - layout["dock_doors"][0]["x_center"], quays["pitch"]["value"], 0.01),
        ("dock lane length (m)", next(z["y1"] - z["y0"] for z in layout["zones"] if z["id"] == "quays"), quays["lane"]["value"], 0.01),
        ("pallet jacks", eq["manual_pallet_jacks"]["count"], next((e["units"] for e in equipment if e["name"].startswith("Pallet Jack")), None), 0.5),
        ("employees", layout["staff"]["total"], total_staff, 0.5),
        ("picking belts", layout["conveyors"]["belt_modules"]["count"], sum(e["units"] for e in equipment if re.search("belt conveyor", e["name"], re.I)), 0.5),
        ("can pallets at peak", layout["needs_at_peak"]["cans_mass"], storage["mass_pallets"]["value"], 0.5),
        ("rack bays", layout["racks"]["total_bays"], racks["bays"]["value"], 0.5),
        ("rack places", layout["racks"]["capacity_positions"], racks["places"]["value"], 0.5),
        ("rack places needed at peak", layout["needs_at_peak"]["rack_storage"] + layout["needs_at_peak"]["picking_slots"], racks["needed"]["value"], 0.5),
        ("gravity lane places", layout["racks"]["gravity_lanes"]["places"], racks["gravity"]["value"], 0.5),
        ("ground area (m²)", layout["building"]["ground_area_need_m2"], footprint["tall"]["total"], 1),
        ("belt aisle width (m)", layout["belt_aisles"][0]["width"], inp("Pick aisle width per belt module (m)")["value"], 0.01),
        ("pallet height (m)", mass["stack_height_m"] / mass["stack_height"], storage["pallet_height"]["value"], 0.01),
    ]:
        if xl is not None and abs(plan - xl) > tol:
            check("overview", "ecart", f"Layout and workbook differ: {label}",
                  f"{plan:,.10g} in the layout file, {xl:,.10g} in the workbook.", LAYOUT.name)
    s_cost = sum(v["value"] or 0 for k, v in costs.items() if k in ("personnel", "pool", "equipment_inventory", "forklifts", "systems", "rent", "resale"))
    if total["value"] and abs(s_cost - total["value"]) > 1:
        check("costs", "ecart", "The cost items do not add up to the total cost",
              f"Sum €{n0(s_cost)}, total €{n0(total['value'])}.", "Task Costs / Total Cost")

    # au sol, le collecteur longe les racks : il ferme l'entrée des allées qu'il longe
    belt = layout["conveyors"]["belt_modules"]["collector"]
    (xa, ya), (xb, _) = belt["path"][:2]
    walking = [a["x0"] for a in layout["belt_aisles"]]
    closed = [a for a in layout["racks"]["aisles"] + layout["mass_storage"]["access_aisles"]
              if a["x1"] > xa and a["x0"] < xb + belt["width"] / 2 and a["x0"] not in walking]
    rear = next(z for z in layout["zones"] if z["id"] == "rear_aisle")
    width, need = rear["y1"] - rear["y0"], eq["reach_trucks"]["aisle_needed_m"]
    if closed and ya < layout["racks"]["row_y0"]:
        check("overview", "ecart", f"The collector belt closes the front of {len(closed)} truck aisles",
              f"It runs along the racks at y = {ya:g} m and the layout gives no height. At floor level, reach trucks can only enter the aisles at "
              f"x = {', '.join(f'{(a['x0'] + a['x1']) / 2:.1f}' for a in closed)} m from the rear aisle"
              + (f", which is {width:.1f} m wide. The truck needs {need} m." if width < need else "."), LAYOUT.name)

    conveyors = telescopic_option(book, staff, layout, racks)
    shown = f("Conveyor Conclusion", "Net saving today (€ / year)", "C")["value"]
    if conveyors and shown is not None and abs(shown - conveyors["saving"]) > 1:
        check("costs", "ecart", "Telescopic option: two results", f"Conveyor Conclusion gives €{n0(shown)} a year, our calculation €{n0(conveyors['saving'])}.", "Conveyor Conclusion / Bulk Unloading")

    # --- exhibits
    EXHIBITS_OUT.mkdir(parents=True, exist_ok=True)
    # les copies d'un export précédent partent : un schéma retiré du dossier ne doit pas rester en ligne
    for old in EXHIBITS_OUT.glob("exhibit_*"):
        old.unlink()
    conf = json.loads((DASH / "config" / "exhibits.json").read_text())
    exhibits = {}
    for k, rels in EXHIBITS.items():
        found = [exhibit_source(r) for r in rels]
        if None in found:
            book.missing.append(f"exhibit {k}")
            continue
        files, titles, numbers = [], [], []
        for i, p in enumerate(found, 1):
            # le titre dessiné est retiré de la copie : le site l'affiche lui-même, avec le numéro du rapport
            name = f"exhibit_{k}{f'_part{i}' if len(found) > 1 else ''}{p.suffix}"
            if p.suffix == ".svg":
                titles.append(svg_without_title(p, EXHIBITS_OUT / name))
            else:
                png_without_title(p, EXHIBITS_OUT / name)
                # un PNG n'a pas son titre en texte : il est recopié dans config/exhibits.json
                titles.append(conf.get("titles", {}).get(p.stem))
            files.append(f"exhibits/{name}")
            # les finaux ont un numéro du rapport à deux chiffres (exhibit_02_flow) ; exhibit_4_map est l'ancien numéro
            n = re.match(r"exhibit_(\d{2})_", p.name)
            if n:
                numbers.append(str(int(n[1])))
        exhibits[k] = {"file": files[0], "date": dt.date.fromtimestamp(max(p.stat().st_mtime for p in found)).isoformat(),
                       "title": titles[0], "numbers": numbers or conf["numbers"].get(k, [])}
        if len(files) > 1:
            exhibits[k]["parts"] = files

    data = {
        "meta": {
            "exportedAt": dt.datetime.now().astimezone().isoformat(timespec="seconds"),
            "workbook": src.name,
            "workbookModified": book.wb.properties.modified.isoformat() if book.wb.properties.modified else None,
            "workbookSha256": hashlib.sha256(raw).hexdigest(),
            "layout": LAYOUT.name,
            "recalculated": book.recalculated,
            "missing": book.missing,
        },
        "inputs": inputs,
        "flows": {
            "trucks_in": monthly(book, "Nbr of trucks received"), "trucks_out": monthly(book, "Nbr of trucks for expedition"),
            "pallets_in": monthly(book, "Nbr of paletts of boxes received"), "bulk_boxes_in": monthly(book, "Nbr of bulk boxes received"),
            "homogeneous_out": monthly(book, "Nbr of homegeneous palettes for expedition"),
            "picked_boxes_out": monthly(book, "Nbr of palettized boxes for expedition"), "source": FLOWS,
        },
        "tasks": tasks, "staff": staff, "staffTotal": total_staff, "staffHours": total_hours,
        "opening": opening, "pool": pool, "racks": racks, "picking": picking_split(book), "timetable": planning, "promise": promise(book),
        "equipment": equipment, "inventory": inventory, "forklift": forklift, "systems": systems,
        "costs": costs, "footprint": footprint, "quays": quays, "storage": storage,
        "network": net, "networkStats": net_stats, "kpi": kpi, "checks": checks, "exhibits": exhibits,
        "telescopic": conveyors, "cutoff": order_cutoff(book),
    }
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "ducoll.json").write_text(json.dumps(data, ensure_ascii=False, indent=1))
    shutil.copyfile(LAYOUT, OUT / "warehouse_layout.json")
    if hashlib.sha256(src.read_bytes()).hexdigest() != data["meta"]["workbookSha256"]:
        raise SystemExit("Le classeur a changé pendant l'export : relancer le script.")
    print(f"Export terminé : {OUT / 'ducoll.json'}")
    print(f"  cellules recalculées : {book.recalculated}, prix {costs['price']['value']}, surface {footprint['tall']['total']}")
    print(f"  coût total {total['value']}, effectif {total_staff}, {len(tasks)} tâches, {len(net)} départements")
    print(f"  points à vérifier : {len(checks)}")
    for c in checks:
        print(f"   - {c['title']}")
    if book.missing:
        print("  valeurs introuvables :", *book.missing, sep="\n   - ")


if __name__ == "__main__":
    main()
