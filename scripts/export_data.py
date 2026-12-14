#!/usr/bin/env python3
"""Exporte les chiffres du classeur Excel vers dashboard/public/data/.

Le classeur est ouvert en lecture seule et n'est jamais enregistré.
Les valeurs sont cherchées par libellé (pas par adresse de cellule), pour
résister aux lignes ajoutées ou déplacées. Une valeur introuvable est exportée
à null et listée dans meta.missing : rien n'est inventé.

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

warnings.filterwarnings("ignore", module="openpyxl")

DASH = Path(__file__).resolve().parents[1]
ROOT = DASH.parent
OUT = DASH / "public" / "data"
EXHIBITS_OUT = DASH / "public" / "exhibits"
WORKBOOK = ROOT / "Warehouse_Project_Master_Copy_Day4.xlsm"
LAYOUT = ROOT / "Exhibits" / "exhibit_3_layout" / "warehouse_layout_v4.json"
# option télescopique : positions aux quais et fourchette de prix, jamais mélangées à l'offre de base
OPTION_LAYOUT = ROOT / "Conveyor option" / "warehouse_layout_v3.json"
OPTION_PRICES = ROOT / "Conveyor option" / "Conveyor_common_base.xlsx"
EXHIBITS = {
    "1": "exhibit_1_flow/exhibit_1_flow.svg",
    "2a": "exhibit_2a_swimlane_reception/exhibit_2a_swimlane_reception_long.svg",
    "2b": "exhibit_2b_swimlane_storage/exhibit_2b_swimlane_storage_long.svg",
    "2c": "exhibit_2c_swimlane_preparation/exhibit_2c_swimlane_preparation_long.svg",
    "2d": "exhibit_2d_swimlane_shipping/exhibit_2d_swimlane_shipping_long.svg",
    "2e": "exhibit_2e_swimlane_administration/exhibit_2e_swimlane_administration_long.svg",
    "3": "exhibit_3_layout/exhibit_3_layout_v4.svg",
    "4": "exhibit_4_map/exhibit_4_map.svg",
    "5": "exhibit_5_kpi_dashboard/exhibit_5_kpi_dashboard.svg",
}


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


def monthly(book: Book, label: str):
    for row in book.rows("Flows C-Party"):
        if row[0].value and norm(row[0].value).startswith(norm(label)):
            return [c.value for c in row[1:13]]
    book.missing.append(f"Flows C-Party: {label}")
    return [None] * 12


def temps(book: Book):
    """Intérimaires des mois de pointe : heures de manutention par mois, et part au-delà de l'équipe permanente."""
    row = {norm(r[0].value): [c.value for c in r[2:14]] for r in book.rows("Personnel Costs") if r[0].value}
    f = lambda l: book.find("Personnel Costs", l)
    return {
        "hours": f("Temp hours per year"), "cost": f("TEMPORARY STAFF COST PER YEAR (€)"),
        "monthly_needed": row.get(norm("Handler hours needed"), [None] * 12),
        "monthly_temps": row.get(norm("Temp hours needed"), [None] * 12), "source": "Personnel Costs",
    }


def telescopic_option(book: Book, staff: list[dict], layout: dict):
    """Option télescopique, calculée avec les hypothèses de Bulk Unloading et les salaires chargés de Personnel Costs.
    None si le plan v3 est absent : c'est lui qui donne les quais."""
    if not OPTION_LAYOUT.exists():
        return None
    b = lambda l, **k: book.find("Bulk Unloading", l, **k)["value"]
    handler, picker = (next(s for s in staff if s["id"] == i) for i in ("handler", "picker"))
    per_person = book.find("Personnel Costs", "Manual Laborer", "C")["value"]
    hours, cut, price = b("Handler hours / year"), b("Time saved by the telescopic conveyor (% of task time)"), b("Price of one telescopic conveyor, installed (€)")
    life, upkeep, crew = b("Depreciation period (years)"), b("Maintenance + energy (% of price / year)"), b("Handlers per telescopic conveyor (one dock)")
    boxes = b("Bulk boxes received / year (today)")
    if None in (hours, cut, price, life, upkeep, crew, per_person, handler["salary"]):
        return None
    wage, rate = handler["salary"] / per_person, 1 / life + upkeep
    count = lambda c: math.ceil(math.ceil(hours * (1 - c) / per_person) / crew)
    net = lambda c, p: hours * c * wage - count(c) * p * rate
    n = count(cut)
    prices = []
    if OPTION_PRICES.exists():
        ws = openpyxl.load_workbook(OPTION_PRICES, data_only=True, read_only=True)["Bulk unloading"]
        rows = [r[0] for r in ws.iter_rows(values_only=True)]
        at = next((i for i, v in enumerate(rows) if isinstance(v, str) and v.startswith("SENSITIVITY")), None)
        prices = [v for v in rows[at + 1:] if is_num(v)] if at is not None else []
    people = math.ceil((handler["hours"] - hours * cut) / per_person)
    # les tapis de picking, eux, sont déjà dans l'offre : ce qu'ils rapportent une fois payés
    sc = lambda l: book.find("Strategic Choices", l)["value"]
    saved, belt = sc("Picking hours saved per year"), sc("Conveyor cost (€/yr)")
    return {
        "scene": json.loads(OPTION_LAYOUT.read_text())["conveyors"]["telescopic"],
        "count": n, "price": price, "time_saved": cut, "bulk_boxes": boxes,
        "equipment": n * price * rate, "saving": net(cut, price),
        "range": [{"price": p, "saving": net(cut, p)} for p in (min(prices), max(prices))] if prices else [],
        "handlers": {"base": handler["employees"], "option": people},
        "limits": {"price": hours * cut * wage / (n * rate), "time": next((c / 1000 for c in range(1, 1000) if net(c / 1000, price) >= 0 and c / 1000 <= cut and all(net(x / 1000, price) >= 0 for x in range(c, int(cut * 1000) + 1))), None)},
        "belts_saving": saved * picker["salary"] / per_person - belt if saved is not None and belt is not None and picker["salary"] else None,
        "source": "Bulk Unloading, Personnel Costs (wages with employer charges), Conveyor_common_base.xlsx for the price range",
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
        "people_peak": oh("People per shift – busiest day (incl. temps)"),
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
    temp = temps(book)
    total = f("Total Cost", "Total Cost")
    costs = {
        "personnel": tc("Personnel Costs"), "consumables": f("Equipment & Inventory Costs", "Total Equipment & Inventory/Yr"),
        "equipment_inventory": tc("Equipment & Inventory Costs"), "forklifts": tc("Forklift Costs"),
        "systems": tc("Systems Costs"), "rent": f("Total Cost", "Footprint Cost"), "total": total,
        "temps": tc("Temporary staff (peak months)"), "resale": tc("Pallet resale credit (freed 100x120)"),
        "price": pr("PRICE – revenue (€/yr)"), "overhead": pr("Overhead (€/yr)"), "ebit": pr("EBIT (€/yr)"),
        "overhead_share": pr("Overhead share"), "ebit_share": pr("EBIT target"), "markup": pr("Markup on cost"),
        "per_outbound_pallet": derived(div(total["value"], inputs["outbound_pallets"]["value"]),
                                       "total cost ÷ pallets shipped"),
    }

    # --- surfaces, quais, stockage
    fc = lambda l, c: f("Footprint Cost Calculator", l, c)["value"]
    sel = next((r[1].value for r in book.rows("Footprint Cost Calculator") if r[0].value == "Selected option"), None)
    surface = lambda col: {"quay": fc("Quay Size", col), "storage": fc("Storage or Picking Size", col),
                           "specific": fc("Specific Areas", col), "admin": fc("Admin Size", col),
                           "sections": fc("Warehouse Sections", col), "rent": fc("Cost/Yr", col)}
    footprint = {"standard": surface("B"), "tall": surface("C"), "selected": sel,
                 "rent_per_m2": f("Warehouse Rent", "Average cost per year per sqm"), "source": "Footprint Cost Calculator"}
    for k in ("standard", "tall"):
        parts = [footprint[k][p] for p in ("quay", "storage", "specific", "admin")]
        footprint[k]["total"] = sum(parts) if all(p is not None for p in parts) else None
    q = lambda l, **k: f("Quay Size Calculator", l, **k)
    # les portes sont partagées : réception le matin, expédition l'après-midi
    quays = {"needed": q("Quays Needed"), "trucks_design_day": q("1st Standard Dev Trucks/Day Peak", prefix=True),
             "reception_hours": q("Supplier Reception Hours/Day"), "dock_hours": q("Dock time/inbound truck"),
             "area": q("Total Quay Area Needed (M2)")}

    sp = lambda l: f("Storage or Picking Calc", l)
    # Day 4 n'a plus de feuille Pallet Dimensions : les cotes viennent du plan, qui cite l'étude de cas
    cotes = re.search(r"(\d+)x(\d+).*?([\d.]+) m high", layout["racks"]["pallet"])
    if not cotes:
        book.missing.append(f"{LAYOUT.name}: pallet size")
    pd = lambda i, unit: {"value": float(cotes[i]) / unit if cotes else None, "source": LAYOUT.name}
    storage = {"pallet_width": pd(1, 100), "pallet_length": pd(2, 100), "pallet_height": pd(3, 1),
               "mass_pallets": sp("Pallet locations in mass storage (cans)"), "mass_area": sp("Mass storage footprint per pallet (m²)")}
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
        "ean": derived(None if relabel is None else 100 * relabel / inputs["bulk_boxes"]["value"],
                       "boxes relabelled ÷ bulk boxes received"),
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
    brief = by_name.get(norm("Picker briefing at fixed workstation"))
    pers = costs["personnel"]["value"]
    if brief and brief["cost"] and pers and brief["cost"] / pers > 0.1 and "line" in brief["unit"]:
        check("costs", "ecart", f"Picker briefing: €{n0(brief['cost'])} per year",
              f"{brief['seconds']} s counted for every order line ({n0(brief['units'])}), which is {n0(brief['hours'])} h "
              f"and {pct(brief['cost'] / pers)} of staff cost. Counted per order, there would be {n0(inputs['orders']['value'])} briefings.",
              "Chosen Tasks")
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
    if not any(re.search(r"\brack", e["name"], re.I) for e in equipment):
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
        ("employees", layout["staff"]["total"], total_staff, 0.5),
        ("picking belts", layout["conveyors"]["belt_modules"]["count"], sum(e["units"] for e in equipment if re.search("belt conveyor", e["name"], re.I)), 0.5),
        ("can pallets at peak", layout["needs_at_peak"]["cans_mass"], storage["mass_pallets"]["value"], 0.5),
        ("pallet height (m)", mass["stack_height_m"] / mass["stack_height"], storage["pallet_height"]["value"], 0.01),
    ]:
        if xl is not None and abs(plan - xl) > tol:
            check("overview", "ecart", f"Layout and workbook differ: {label}",
                  f"{plan:,.10g} in the layout file, {xl:,.10g} in the workbook.", LAYOUT.name)
    s_cost = sum(v["value"] or 0 for k, v in costs.items() if k in ("personnel", "temps", "equipment_inventory", "forklifts", "systems", "rent", "resale"))
    if total["value"] and abs(s_cost - total["value"]) > 1:
        check("costs", "ecart", "The cost items do not add up to the total cost",
              f"Sum €{n0(s_cost)}, total €{n0(total['value'])}.", "Task Costs / Total Cost")

    # au sol, un tapis qui traverse l'allée principale la ferme aux chariots
    belts, aisle = layout["conveyors"]["belt_modules"]["items"], next((z for z in layout["zones"] if z["id"] == "cross_aisle"), None)
    crossing = [b["id"] for b in belts if aisle and b["y0"] < aisle["y1"] and b["y1"] > aisle["y1"]]
    room, need = layout["racks"]["aisle_width"] - max(b["width"] for b in belts), eq["reach_trucks"]["aisle_needed_m"]
    if crossing:
        check("overview", "ecart", "The picking belts close the main aisle",
              f"In the layout, belts {', '.join(crossing)} cross the main aisle and no height is given. At floor level, reach trucks can only go "
              "from the west racks to the east side by the rear aisle."
              + (f" They also need {need} m and do not fit beside a belt, so they cannot refill these {len(crossing)} picking aisles." if room < need else ""),
              LAYOUT.name)

    conveyors = telescopic_option(book, staff, layout)

    # --- exhibits
    EXHIBITS_OUT.mkdir(parents=True, exist_ok=True)
    exhibits = {}
    for k, rel in EXHIBITS.items():
        p = ROOT / "Exhibits" / rel
        if not p.exists():
            book.missing.append(f"exhibit {k}")
            continue
        shutil.copyfile(p, EXHIBITS_OUT / f"exhibit_{k}.svg")
        exhibits[k] = {"file": f"exhibits/exhibit_{k}.svg", "date": dt.date.fromtimestamp(p.stat().st_mtime).isoformat()}

    data = {
        "meta": {
            "exportedAt": dt.datetime.now().astimezone().isoformat(timespec="seconds"),
            "workbook": src.name,
            "workbookModified": book.wb.properties.modified.isoformat() if book.wb.properties.modified else None,
            "workbookSha256": hashlib.sha256(raw).hexdigest(),
            "layout": LAYOUT.name,
            "missing": book.missing,
        },
        "inputs": inputs,
        "flows": {
            "trucks_in": monthly(book, "Trucks received"), "trucks_out": monthly(book, "Trucks for expedition"),
            "pallets_in": monthly(book, "Pallets of boxes received"), "bulk_boxes_in": monthly(book, "Bulk boxes received"),
            "homogeneous_out": monthly(book, "Homogeneous pallets for expedition"),
            "picked_boxes_out": monthly(book, "Palletized (mixed) boxes for expedition"), "source": "Flows C-Party",
        },
        "tasks": tasks, "staff": staff, "staffTotal": total_staff, "staffHours": total_hours,
        "opening": opening, "temps": temp, "timetable": planning, "promise": promise(book),
        "equipment": equipment, "inventory": inventory, "forklift": forklift, "systems": systems,
        "costs": costs, "footprint": footprint, "quays": quays, "storage": storage,
        "network": net, "networkStats": net_stats, "kpi": kpi, "checks": checks, "exhibits": exhibits,
        "telescopic": conveyors,
    }
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "ducoll.json").write_text(json.dumps(data, ensure_ascii=False, indent=1))
    shutil.copyfile(LAYOUT, OUT / "warehouse_layout.json")
    if hashlib.sha256(src.read_bytes()).hexdigest() != data["meta"]["workbookSha256"]:
        raise SystemExit("Le classeur a changé pendant l'export : relancer le script.")
    print(f"Export terminé : {OUT / 'ducoll.json'}")
    print(f"  coût total {total['value']}, effectif {total_staff}, {len(tasks)} tâches, {len(net)} départements")
    print(f"  points à vérifier : {len(checks)}")
    for c in checks:
        print(f"   - {c['title']}")
    if book.missing:
        print("  valeurs introuvables :", *book.missing, sep="\n   - ")


if __name__ == "__main__":
    main()
