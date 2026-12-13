"""Décor de la vue 3D : le parc du Bois Chaland (Lisses, Essonne), relu dans OpenStreetMap (© contributeurs, licence ODbL).

Usage : .venv/bin/python scripts/export_surroundings.py [fichier_overpass.json]
Sans fichier, les données sont demandées à l'API Overpass. Résultat : config/surroundings.json, en mètres, dans le repère du plan
(x le long des quais, y vers le fond). Notre entrepôt prend la place de bâtiments existants : ce n'est pas une adresse choisie.
"""
import json, random, sys, urllib.parse, urllib.request
from math import cos, hypot, radians
from pathlib import Path

BBOX = "48.5975,2.425,48.6125,2.452"
CENTER = (48.605, 2.4385)
SITE = (-475.0, 118.0)      # centre de notre bâtiment, en mètres depuis CENTER (est, nord)
BACK = (0.92, 0.392)        # direction « vers le fond » : perpendiculaire à l'A6
PLOT = (-62, 162, -58, 92)  # terrain laissé libre : x0, x1, y0, y1
OURS = (-56, -22)           # bande de nos routes, droites devant les quais : les bâtiments réels y sont coupés
REACH = 720
ROOT = Path(__file__).resolve().parent.parent

def ask():
    b = BBOX
    q = (f'[out:json][timeout:75];(way["building"]({b});way["highway"]({b});way["natural"~"water|wood|scrub|tree_row"]({b});way["power"="line"]({b});'
         f'way["landuse"~"basin|forest"]({b});way["amenity"="parking"]({b});node["natural"="tree"]({b}););out tags geom;')
    r = urllib.request.Request("https://overpass-api.de/api/interpreter", data=urllib.parse.urlencode({"data": q}).encode(), headers={"User-Agent": "map-reader/1.0"})
    return json.loads(urllib.request.urlopen(r, timeout=90).read())

n = hypot(*BACK); by = (BACK[0] / n, BACK[1] / n); bx = (by[1], -by[0])
def place(p):
    e = (p["lon"] - CENTER[1]) * 111320 * cos(radians(CENTER[0])) - SITE[0]
    k = (p["lat"] - CENTER[0]) * 110540 - SITE[1]
    return (50 + e * bx[0] + k * bx[1], 30 + e * by[0] + k * by[1])
def away(p, a, b):
    (ax, ay), (cx, cy) = a, b; L = (cx - ax) ** 2 + (cy - ay) ** 2
    t = 0 if L == 0 else max(0, min(1, ((p[0] - ax) * (cx - ax) + (p[1] - ay) * (cy - ay)) / L))
    return hypot(p[0] - ax - t * (cx - ax), p[1] - ay - t * (cy - ay))
def thin(pts, tol):
    """Retire les points presque alignés (Douglas-Peucker)."""
    if len(pts) < 3: return pts
    far = [away(p, pts[0], pts[-1]) for p in pts]; i = max(range(len(pts)), key=far.__getitem__)
    return [pts[0], pts[-1]] if far[i] < tol else thin(pts[: i + 1], tol)[:-1] + thin(pts[i:], tol)
def area(p): return sum(p[i - 1][0] * p[i][1] - p[i][0] * p[i - 1][1] for i in range(len(p))) / 2
def within(p, ring):
    c = False
    for (ax, ay), (cx, cy) in zip(ring, ring[1:] + ring[:1]):
        if (ay > p[1]) != (cy > p[1]) and p[0] < (cx - ax) * (p[1] - ay) / (cy - ay) + ax: c = not c
    return c
def cut(p, y, up):
    """Garde la partie du polygone au-dessus (ou au-dessous) d'une horizontale."""
    out, ok = [], (lambda q: q[1] >= y) if up else (lambda q: q[1] <= y)
    for a, b in zip(p, p[1:] + p[:1]):
        if ok(a): out.append(a)
        if ok(a) != ok(b): t = (y - a[1]) / (b[1] - a[1]); out.append((a[0] + t * (b[0] - a[0]), y))
    return out
x0, x1, y0, y1 = PLOT
inside = lambda x, y, m=0.0: x0 - m < x < x1 + m and y0 - m < y < y1 + m
near = lambda p, r=REACH: any(hypot(x - 50, y - 30) < r for x, y in p)
def ring(g, tol):
    p = thin([place(q) for q in g], tol)
    if len(p) > 3 and hypot(p[0][0] - p[-1][0], p[0][1] - p[-1][1]) < 0.5: p = p[:-1]
    return p if area(p) > 0 else p[::-1]
r1 = lambda p: [[round(x, 1), round(y, 1)] for x, y in p]

WIDTH = {"motorway": 15.5, "trunk": 11, "motorway_link": 7, "trunk_link": 7, "primary": 9, "secondary": 8, "tertiary": 7.5, "unclassified": 7, "residential": 6.5, "secondary_link": 6, "service": 5}

def main():
    data = json.load(open(sys.argv[1])) if len(sys.argv) > 1 else ask()
    out = {k: [] for k in ("buildings", "roads", "woods", "water", "parking", "rows", "forest", "motorway", "pylons")}
    rows, ways = [], {1: [], -1: []}
    for e in data["elements"]:
        t = e.get("tags", {})
        if e["type"] == "node":
            if t.get("natural") == "tree": rows.append(place(e))
            continue
        g = e.get("geometry")
        if not g: continue
        if "building" in t:
            p = ring(g, 0.8)
            if len(p) < 3 or t["building"] == "roof": continue
            if min(y for _, y in p) < OURS[1] and max(y for _, y in p) > OURS[0]:
                p = max(cut(p, OURS[1], True), cut(p, OURS[0], False), key=lambda q: abs(area(q)) if len(q) > 2 else 0)
            a = abs(area(p)) if len(p) > 2 else 0
            if a < 70 or not near(p) or any(inside(x, y, 3) or (20 < x < 180 and -100 < y < -50) for x, y in p): continue
            if not near(p, 480) and a < 300: continue
            out["buildings"].append(r1(p))
        elif t.get("highway") in WIDTH:
            p, run, k = thin([place(q) for q in g], 0.5), [], t["highway"].split("_")[0]
            if t["highway"] == "motorway": ways[1 if p[-1][0] > p[0][0] else -1] += p
            def flush():
                if len(run) > 1 and near(run): out["roads"].append({"w": WIDTH[t["highway"]], "k": k if "_" not in t["highway"] else "link", "p": r1(thin(run, 0.4))})
            fine = [p[0]]  # on coupe finement au bord de notre terrain
            for a, b in zip(p, p[1:]):
                m = max(1, int(hypot(b[0] - a[0], b[1] - a[1]) // 4)) if away((50, 17), a, b) < 170 else 1
                fine += [(a[0] + (b[0] - a[0]) * i / m, a[1] + (b[1] - a[1]) * i / m) for i in range(1, m + 1)]
            for q in fine:
                if inside(*q): flush(); run = []
                else: run.append(q)
            flush()
        elif t.get("power") == "line":
            p = [place(q) for q in g]
            if near(p): out["pylons"].append(r1(p))
        else:
            kind = "water" if t.get("natural") == "water" or t.get("landuse") == "basin" else "parking" if t.get("amenity") == "parking" else "woods" if t.get("landuse") == "forest" or t.get("natural") in ("wood", "scrub") else "rows"
            if kind == "rows":
                p = [place(q) for q in g]
                for a, b in zip(p, p[1:]):
                    d = hypot(b[0] - a[0], b[1] - a[1]); m = max(1, round(d / 8))
                    rows += [(a[0] + (b[0] - a[0]) * i / m, a[1] + (b[1] - a[1]) * i / m) for i in range(m)]
                continue
            p = ring(g, 1.5)
            if len(p) > 2 and near(p): out[kind].append(r1(p))
    # les routes réelles qui arrivent devant chez nous rejoignent notre route
    for r in out["roads"]:
        for i, j in ((0, 1), (-1, -2)):
            x, y = r["p"][i]
            if x0 < x < x1 and y0 - 6 < y <= y0 + 1 and r["p"][j][1] < y: r["p"].insert(0 if i == 0 else len(r["p"]), [x, -47.0])
    # deux sens de l'A6, pour y faire rouler des véhicules
    for s in (1, -1):
        pts = sorted({round(x / 25): (x, y) for x, y in ways[s]}.values()); out["motorway"].append({"dir": s, "p": r1(thin(pts, 0.6))})

    rnd, grid = random.Random(91), {}
    boxes = [(min(x for x, _ in b) - 2, max(x for x, _ in b) + 2, min(y for _, y in b) - 2, max(y for _, y in b) + 2, b) for b in out["buildings"]]
    segs = {}
    for r in out["roads"]:
        for a, b in zip(r["p"], r["p"][1:]):
            m = int(hypot(b[0] - a[0], b[1] - a[1]) // 12) + 1
            for i in range(m + 1): segs.setdefault((int((a[0] + (b[0] - a[0]) * i / m) // 25), int((a[1] + (b[1] - a[1]) * i / m) // 25)), set()).add((tuple(a), tuple(b), r["w"]))
    def free(x, y, gap):
        if inside(x, y, 2) or OURS[0] + 2 < y < -30 or (60 < x < 160 and -90 < y < -50): return False
        if hypot(x - 50, y - 30) > 640: return False
        cx, cy = int(x // 25), int(y // 25)
        if any(away((x, y), a, b) < w / 2 + 1.6 for i in (-1, 0, 1) for j in (-1, 0, 1) for a, b, w in segs.get((cx + i, cy + j), ())): return False
        if any(a < x < b and c < y < d and (within((x, y), p) or min(away((x, y), u, v) for u, v in zip(p, p[1:] + p[:1])) < 2) for a, b, c, d, p in boxes): return False
        if any(within((x, y), p) for p in out["water"]): return False
        gx, gy = int(x // 10), int(y // 10)
        if any(hypot(x - u, y - v) < gap for i in (-1, 0, 1) for j in (-1, 0, 1) for u, v in grid.get((gx + i, gy + j), ())): return False
        grid.setdefault((gx, gy), []).append((x, y)); return True
    out["rows"] = [[round(x), round(y)] for x, y in rows if free(x, y, 6)]
    for p in out["woods"]:
        xs, ys = [q[0] for q in p], [q[1] for q in p]
        for _ in range(int(abs(area(p)) / 34)):
            x, y = rnd.uniform(min(xs), max(xs)), rnd.uniform(min(ys), max(ys))
            if within((x, y), p) and free(x, y, 6.2): out["forest"].append([round(x), round(y)])
    head = {"_note": "Décor seulement. Tracés : © contributeurs OpenStreetMap, licence ODbL 1.0, parc du Bois Chaland (Lisses, Essonne), tournés et simplifiés par scripts/export_surroundings.py.", "plot": PLOT}
    path = ROOT / "config" / "surroundings.json"
    path.write_text(json.dumps({**head, **out}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print({k: len(v) for k, v in out.items()}, path.stat().st_size // 1024, "Ko")

main()
