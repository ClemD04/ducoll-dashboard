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


# la cellule de total d'un tableau Excel : Tableau[[#Totals],[Colonne]]
TOTAL = re.compile(r"^(\w+)\[\[#Totals\],\[([^\]]+)\]\]$")


class Unsupported(Exception):
    pass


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


FUNCTIONS = {
    "SUM": lambda *a: sum(numbers(a)), "MAX": lambda *a: max(numbers(a), default=0), "MIN": lambda *a: min(numbers(a), default=0),
    "AVERAGE": lambda *a: sum(numbers(a)) / len(numbers(a)), "SQRT": lambda v: math.sqrt(v or 0),
    "ROUNDUP": rounder(ROUND_UP), "ROUNDDOWN": rounder(ROUND_DOWN), "ROUND": rounder(ROUND_HALF_UP),
}
OPS = {
    "+": lambda a, b: a + b, "-": lambda a, b: a - b, "*": lambda a, b: a * b, "/": lambda a, b: a / b, "^": lambda a, b: a ** b,
    "=": lambda a, b: a == b, "<>": lambda a, b: a != b, "<": lambda a, b: a < b, ">": lambda a, b: a > b, "<=": lambda a, b: a <= b, ">=": lambda a, b: a >= b,
}
LEVEL = {"=": 1, "<>": 1, "<": 1, ">": 1, "<=": 1, ">=": 1, "+": 2, "-": 2, "*": 3, "/": 3, "^": 4}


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

    def formula(self, sheet, cell):
        v = self.formulas[sheet][cell].value
        v = getattr(v, "text", v)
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
            if hasattr(self.formulas[sheet][cell].value, "text"):
                raise Unsupported("formule matricielle")
            new = Parser(self, sheet, formula).run()
        except (Unsupported, TypeError, ZeroDivisionError, ValueError):
            new = saved
            if saved is None or self.depends_on_change(sheet, formula):
                self.unknown.append(f"{sheet}!{cell}")
        self.done[key] = new
        if not same(new, saved):
            self.changed[key] = (saved, new)
        return new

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

    def run(self):
        out = self.expr(0)
        if self.peek() is not None or isinstance(out, list):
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
            if isinstance(left, list) or isinstance(right, list):
                raise Unsupported("calcul sur une plage")
            left = OPS[t.value](0 if left is None else left, 0 if right is None else right)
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
        args = []
        while not ((t := self.peek()).type == "FUNC" and t.subtype == "CLOSE"):
            if t.type == "SEP":
                self.next()
                continue
            args.append(self.expr(0))
        self.next()
        if name == "IF":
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
        sheet, rows, single = self.calc.cells(t.value, self.sheet)
        out = [[self.calc.value(sheet, c) for c in r] for r in rows]
        return out[0][0] if single else out
