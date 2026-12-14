"""Recalcule en mémoire les cellules du classeur dont la valeur enregistrée manque ou est périmée.

Un classeur enregistré par un script garde ses formules, mais perd ou n'actualise pas leurs résultats.
On relit donc chaque formule et on la calcule à partir des autres cellules. Le fichier n'est jamais modifié.

Seules les fonctions courantes sont traitées (voir FUNCTIONS). Une formule qui en utilise une autre garde
sa valeur enregistrée, à condition qu'aucune cellule dont elle dépend n'ait changé. Sinon elle est listée
dans `unknown` : on ne publie pas une valeur dont on n'est pas sûr.
"""
from __future__ import annotations

import math
import re
from decimal import ROUND_DOWN, ROUND_HALF_UP, ROUND_UP, Decimal

from openpyxl.formula import Tokenizer
from openpyxl.utils import range_boundaries

REF = re.compile(r"^(?:(?:'((?:[^']|'')+)'|([^'!]+))!)?\$?([A-Z]{1,3})\$?(\d+)(?::\$?([A-Z]{1,3})\$?(\d+))?$")


# les références de tableau Excel : Tableau[[#Totals],[Colonne]], Tableau[Colonne] et Tableau[[Colonne 1]:[Colonne 2]]
TOTAL = re.compile(r"^(\w+)\[\[#Totals\],\[([^\]]+)\]\]$")
COLUMNS = re.compile(r"^(\w+)\[(?:([^\[\]#]+)|\[([^\[\]#]+)\]:\[([^\[\]#]+)\])\]$")


class Unsupported(Exception):
    pass


class Missing:
    """Un résultat d'erreur à l'intérieur d'un tableau, par exemple un texte que SEARCH ne trouve pas."""


MISSING = Missing()


def flat(args):
    for a in args:
        if isinstance(a, list):
            yield from flat(a)
        else:
            yield a


def numbers(args):
    return [v for v in flat(args) if isinstance(v, (int, float)) and not isinstance(v, bool)]


def rounder(mode):
    # passage par repr : 2,675 reste 2,675, comme dans Excel
    def run(v, digits=0):
        unit = Decimal(1).scaleb(-int(digits))
        return float((Decimal(repr(round(float(v), 10))) / unit).quantize(Decimal(1), rounding=mode) * unit)
    return run


def grid(v):
    """Toute valeur vue comme un tableau de lignes."""
    return v if isinstance(v, list) else [[v]]


def spread(run, *args):
    """Applique un calcul case par case. Une ligne, une colonne ou une valeur seule est répétée, comme dans Excel."""
    if not any(isinstance(a, list) for a in args):
        return run(*args)
    gs = [grid(a) for a in args]
    h, w = max(len(g) for g in gs), max(len(g[0]) for g in gs)
    if any(len(g) not in (1, h) or len(g[0]) not in (1, w) for g in gs):
        raise Unsupported("tableaux de tailles différentes")
    return [[run(*(g[i if len(g) > 1 else 0][j if len(g[0]) > 1 else 0] for g in gs)) for j in range(w)] for i in range(h)]


def wildcard(pattern):
    parts = re.split(r"([*?])", str(pattern))
    return re.compile("".join({"*": ".*", "?": "."}.get(p, re.escape(p)) for p in parts), re.I | re.S)


def search(what, text):
    m = wildcard(what).search(str("" if text is None else text))
    return m.start() + 1 if m else MISSING


def sumproduct(*args):
    gs = [grid(a) for a in args]
    if len({(len(g), len(g[0])) for g in gs}) != 1:
        raise Unsupported("SUMPRODUCT")
    if any(v is MISSING for v in flat(args)):
        raise Unsupported("erreur dans SUMPRODUCT")
    num = lambda v: v if isinstance(v, (int, float)) and not isinstance(v, bool) else 0
    return sum(math.prod(num(g[i][j]) for g in gs) for i in range(len(gs[0])) for j in range(len(gs[0][0])))


def xlookup(what, keys, values, absent=None, mode=0):
    keys, values = grid(keys), grid(values)
    if mode not in (None, 0, 2) or len(keys) != len(values) or len(keys[0]) != 1 or isinstance(what, list):
        raise Unsupported("XLOOKUP")
    hit = wildcard(what).fullmatch if mode == 2 else None
    for (k,), row in zip(keys, values):
        if hit(str(k or "")) if hit else compare("=", k, what):
            return row[0] if len(row) == 1 else [row]
    if absent is None:
        raise Unsupported(f"XLOOKUP : {what} introuvable")
    return absent


def index(table, row, col=None):
    table = grid(table)
    if col is None:
        row, col = (row, 1) if len(table) > 1 else (1, row)
    rows = table if not row else [table[int(row) - 1]]
    out = rows if not col else [[r[int(col) - 1]] for r in rows]
    return out[0][0] if len(out) == 1 and len(out[0]) == 1 else out


def mmult(a, b):
    a, b = grid(a), grid(b)
    if len(a[0]) != len(b):
        raise Unsupported("MMULT")
    return [[sum((x or 0) * (b[k][j] or 0) for k, x in enumerate(row)) for j in range(len(b[0]))] for row in a]


def text(v, shape):
    shapes = {"#,##0": ",.0f", "0": ".0f", "0.0": ".1f", "0%": ".0%"}
    if shape not in shapes:
        raise Unsupported(f"TEXT {shape}")
    return format(Decimal(repr(round(v or 0, 10))).quantize(Decimal(1), rounding=ROUND_HALF_UP) if shape in ("#,##0", "0") else v or 0, shapes[shape])


def compare(op, a, b):
    """Comparaison d'Excel : sans tenir compte des majuscules, une case vide vaut zéro ou un texte vide."""
    if a is None:
        a = "" if isinstance(b, str) else 0
    if b is None:
        b = "" if isinstance(a, str) else 0
    if isinstance(a, str) and isinstance(b, str):
        a, b = a.casefold(), b.casefold()
    return OPS[op](a, b)


def operate(op, a, b):
    if a is MISSING or b is MISSING:
        raise Unsupported("erreur dans un tableau")
    if op == "&":
        return shown(a) + shown(b)
    return compare(op, a, b) if LEVEL[op] == 1 else OPS[op](0 if a is None else a, 0 if b is None else b)


def shown(v):
    return "" if v is None else str(int(v)) if isinstance(v, float) and v.is_integer() else f"{v:.15g}" if isinstance(v, float) else str(v)


FUNCTIONS = {
    "SUM": lambda *a: sum(numbers(a)), "MAX": lambda *a: max(numbers(a), default=0), "MIN": lambda *a: min(numbers(a), default=0),
    "AVERAGE": lambda *a: sum(numbers(a)) / len(numbers(a)), "SQRT": lambda v: math.sqrt(v or 0),
    "SUMPRODUCT": sumproduct, "_XLFN.XLOOKUP": xlookup, "INDEX": index, "MMULT": mmult, "TEXT": text,
    "ROWS": lambda a: len(grid(a)), "COUNTBLANK": lambda a: sum(v in (None, "") for v in flat([a])),
    "SEARCH": lambda what, where: spread(search, what, where),
    "ISNUMBER": lambda a: spread(lambda v: isinstance(v, (int, float)) and not isinstance(v, bool), a),
    "ROUNDUP": rounder(ROUND_UP), "ROUNDDOWN": rounder(ROUND_DOWN), "ROUND": rounder(ROUND_HALF_UP),
}
OPS = {
    "+": lambda a, b: a + b, "-": lambda a, b: a - b, "*": lambda a, b: a * b, "/": lambda a, b: a / b, "^": lambda a, b: a ** b,
    "=": lambda a, b: a == b, "<>": lambda a, b: a != b, "<": lambda a, b: a < b, ">": lambda a, b: a > b, "<=": lambda a, b: a <= b, ">=": lambda a, b: a >= b,
}
LEVEL = {"=": 1, "<>": 1, "<": 1, ">": 1, "<=": 1, ">=": 1, "&": 2, "+": 3, "-": 3, "*": 4, "/": 4, "^": 5}


def same(a, b) -> bool:
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        return math.isclose(a, b, rel_tol=1e-9, abs_tol=1e-9)
    return a == b


class Recalc:
    def __init__(self, formulas, values):
        self.formulas, self.values = formulas, values
        self.done: dict = {}
        self.changed: dict = {}
        self.unknown: list[str] = []
        self.tables = {t.name: (ws.title, t.ref) for ws in formulas for t in ws.tables.values()}
        self.totals = {t.name: t.totalsRowCount or 0 for ws in formulas for t in ws.tables.values()}
        # une formule matricielle remplit plusieurs cases : chacune renvoie à la première et à sa position
        self.spills: dict = {}
        for ws in formulas:
            for row in ws.iter_rows():
                for c in row:
                    ref = getattr(c.value, "ref", None)
                    if ref and hasattr(c.value, "text"):
                        for i, r in enumerate(self.block(ws.title, ref)):
                            for j, name in enumerate(r):
                                self.spills[(ws.title, name)] = (c.coordinate, i, j)
        self.arrays: dict = {}

    def formula(self, sheet, cell):
        v = self.formulas[sheet][cell].value
        if (sheet, cell) in self.spills:
            v = self.formulas[sheet][self.spills[(sheet, cell)][0]].value.text
        return v if isinstance(v, str) and v.startswith("=") else None

    def value(self, sheet, cell):
        key = (sheet, cell)
        if key in self.done:
            if self.done[key] is Unsupported:
                raise Unsupported(f"référence circulaire en {sheet}!{cell}")
            return self.done[key]
        saved, formula = self.values[sheet][cell].value, self.formula(sheet, cell)
        if formula is None:
            self.done[key] = saved
            return saved
        self.done[key] = Unsupported
        try:
            new = self.spilled(sheet, cell, formula) if key in self.spills else Parser(self, sheet, formula).run()
        except (Unsupported, TypeError, ZeroDivisionError, ValueError, IndexError):
            new = saved
            if saved is None or self.depends_on_change(sheet, formula):
                self.unknown.append(f"{sheet}!{cell}")
        self.done[key] = new
        if not same(new, saved):
            self.changed[key] = (saved, new)
        return new

    def spilled(self, sheet, cell, formula):
        first, i, j = self.spills[(sheet, cell)]
        if (sheet, first) not in self.arrays:
            self.arrays[(sheet, first)] = grid(Parser(self, sheet, formula).run(array=True))
        v = self.arrays[(sheet, first)][i][j]
        if v is MISSING:
            raise Unsupported("erreur dans un tableau")
        return 0 if v is None else v

    def columns(self, table, first, last):
        """Les cellules d'une ou plusieurs colonnes d'un tableau Excel, sans l'en-tête ni le total."""
        if table not in self.tables:
            raise Unsupported(table)
        sheet, ref = self.tables[table]
        rows = self.block(sheet, ref)
        heads = [self.formulas[sheet][c].value for c in rows[0]]
        if first not in heads or last not in heads:
            raise Unsupported(f"{table}[{first}]")
        a, b = heads.index(first), heads.index(last)
        return sheet, [r[a:b + 1] for r in rows[1:len(rows) - self.totals[table]]]

    def cells(self, ref, sheet):
        m = REF.match(ref)
        if not m:
            raise Unsupported(ref)
        sheet = (m[1] or m[2] or sheet).replace("''", "'")
        if sheet not in self.formulas.sheetnames:
            raise Unsupported(ref)
        first = f"{m[3]}{m[4]}"
        return (sheet, [[first]] if not m[5] else self.block(sheet, f"{first}:{m[5]}{m[6]}"), not m[5])

    def total(self, table, column):
        if table not in self.tables:
            raise Unsupported(table)
        sheet, ref = self.tables[table]
        rows = self.block(sheet, ref)
        for head, last in zip(rows[0], rows[-1]):
            if self.formulas[sheet][head].value == column:
                return sheet, last
        raise Unsupported(column)

    def block(self, sheet, ref):
        c0, r0, c1, r1 = range_boundaries(ref)
        ws = self.formulas[sheet]
        return [[ws.cell(r, c).coordinate for c in range(c0, c1 + 1)] for r in range(r0, r1 + 1)]

    def depends_on_change(self, sheet, formula) -> bool:
        """Vrai si une cellule citée par la formule a changé, ou si une référence est illisible."""
        for t in Tokenizer(formula).items:
            if t.type != "OPERAND" or t.subtype != "RANGE":
                continue
            if "[" in t.value:
                name = t.value.split("[")[0]
                if name not in self.tables:
                    return True
                where, rows = self.tables[name][0], self.block(*self.tables[name])
            else:
                try:
                    where, rows, _ = self.cells(t.value, sheet)
                except Unsupported:
                    return True
            for cell in (c for r in rows for c in r):
                if self.done.get((where, cell)) is Unsupported:
                    continue
                self.value(where, cell)
                if (where, cell) in self.changed:
                    return True
        return False

    def run(self, skip=()):
        for ws in self.formulas:
            if ws.title in skip:
                continue
            for row in ws.iter_rows():
                for c in row:
                    if self.formula(ws.title, c.coordinate):
                        self.value(ws.title, c.coordinate)
        for (sheet, cell), (_, new) in self.changed.items():
            self.values[sheet][cell].value = new
        return self


class Parser:
    """Calcul direct d'une formule, par priorité des opérateurs."""

    def __init__(self, calc: Recalc, sheet: str, formula: str):
        self.calc, self.sheet = calc, sheet
        self.items = [t for t in Tokenizer(formula).items if t.type != "WHITE-SPACE"]
        self.at = 0

    def peek(self):
        return self.items[self.at] if self.at < len(self.items) else None

    def next(self):
        self.at += 1
        return self.items[self.at - 1]

    def run(self, array=False):
        out = self.expr(0)
        if isinstance(out, list) and len(out) == 1 and len(out[0]) == 1:
            out = out[0][0]
        if self.peek() is not None or out is MISSING or (isinstance(out, list) and not array):
            raise Unsupported("formule")
        return 0 if out is None else out

    def expr(self, floor):
        left = self.unary()
        while (t := self.peek()) is not None and t.type == "OPERATOR-INFIX":
            level = LEVEL.get(t.value)
            if level is None:
                raise Unsupported(t.value)
            if level <= floor:
                break
            self.next()
            right = self.expr(level)
            left = spread(lambda a, b, op=t.value: operate(op, a, b), left, right)
        return left

    def unary(self):
        t = self.next()
        if t.type == "OPERATOR-PREFIX":
            v = self.unary()
            return -v if t.value == "-" else v
        if t.type == "PAREN" and t.subtype == "OPEN":
            v = self.expr(0)
            self.next()
        elif t.type == "FUNC" and t.subtype == "OPEN":
            v = self.call(t.value[:-1].upper())
        elif t.type == "OPERAND":
            v = self.operand(t)
        else:
            raise Unsupported(t.value)
        while (p := self.peek()) is not None and p.type == "OPERATOR-POSTFIX":
            self.next()
            v = v / 100
        return v

    def call(self, name):
        if name not in FUNCTIONS and name != "IF":
            raise Unsupported(name)
        args, empty = [], True  # un argument laissé vide compte : f(a,,b) en a trois
        while not ((t := self.peek()).type == "FUNC" and t.subtype == "CLOSE"):
            if t.type == "SEP":
                self.next()
                if empty:
                    args.append(None)
                empty = True
                continue
            args.append(self.expr(0))
            empty = False
        self.next()
        if name == "IF":
            if isinstance(args[0], list):
                raise Unsupported("IF sur un tableau")
            return args[1] if args[0] else (args[2] if len(args) > 2 else False)
        return FUNCTIONS[name](*args)

    def operand(self, t):
        if t.subtype == "NUMBER":
            return float(t.value) if re.search(r"[.eE]", t.value) else int(t.value)
        if t.subtype == "TEXT":
            return t.value[1:-1].replace('""', '"')
        if t.subtype == "LOGICAL":
            return t.value.upper() == "TRUE"
        if t.subtype != "RANGE":
            raise Unsupported(t.value)
        if m := TOTAL.match(t.value):
            return self.calc.value(*self.calc.total(m[1], m[2]))
        if m := COLUMNS.match(t.value):
            (sheet, rows), single = self.calc.columns(m[1], m[2] or m[3], m[2] or m[4]), False
        else:
            sheet, rows, single = self.calc.cells(t.value, self.sheet)
        out = [[self.calc.value(sheet, c) for c in r] for r in rows]
        return out[0][0] if single else out
