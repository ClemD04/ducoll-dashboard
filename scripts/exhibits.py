"""Copies des schémas du rapport pour le site, sans leur titre.

Les fichiers gardent l'ancienne numérotation (1, 2a… 6b) dans leur titre dessiné. Le rapport les a renumérotés de 1 à 19 :
le site affiche le bon numéro au-dessus du schéma, et la copie perd son titre. Les fichiers d'origine ne sont jamais modifiés.
"""
from __future__ import annotations

import re
import struct
import zlib
from pathlib import Path

# le titre : un groupe de texte dont le commentaire commence par « Exhibit », dessiné en glyphes (<use>) après ses <defs>
TITLE = re.compile(r'(<g id="text_\d+">\s*<!-- (Exhibit [^>]*?) -->\s*<g style="[^"]*" transform="translate\(([\d.]+) ([\d.]+)\) scale\(([\d.]+) -[\d.]+\)">\s*(?:<defs>.*?</defs>\s*)?)(.*?)(</g>\s*</g>)', re.S)
# hauteur des capitales de la police (Inter), en unités du glyphe : 4656 × 1/64
CAP = 72.75


def svg_without_title(src: Path, dst: Path) -> str | None:
    """Copie le SVG sans les glyphes du titre et coupe la bande vide qu'il laisse en haut. Rend le titre sans son ancien numéro."""
    s = src.read_text()
    m = TITLE.search(s)
    if not m:
        dst.write_text(s)
        return None
    # les <defs> restent : d'autres textes du schéma réutilisent ces glyphes
    s = s[:m.start(6)] + s[m.end(6):]
    base, cap = float(m[4]), CAP * float(m[5])
    cut = max(0.0, base + 0.35 * cap - (base - cap))
    box = re.search(r'height="([\d.]+)pt" viewBox="0 0 ([\d.]+) ([\d.]+)"', s)
    if box:
        h, w, vh = float(box[1]), box[2], float(box[3])
        s = s.replace(box[0], f'height="{h - cut:g}pt" viewBox="0 {cut:g} {w} {vh - cut:g}"', 1)
    dst.write_text(s)
    title = re.sub(r"^Exhibit \S+ – ", "", m[2])
    return re.sub(r" \(full length, for Excel\)$", "", title)


def _chunks(b: bytes):
    pos = 8
    while pos < len(b):
        n, kind = struct.unpack(">I4s", b[pos:pos + 8])
        yield kind, b[pos + 8:pos + 8 + n]
        pos += 12 + n


def _chunk(kind: bytes, data: bytes) -> bytes:
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))


def _unfilter(raw: bytes, stride: int, bpp: int, rows: int) -> list[bytearray]:
    out, prev = [], bytearray(stride)
    for r in range(rows):
        f, line = raw[r * (stride + 1)], bytearray(raw[r * (stride + 1) + 1:(r + 1) * (stride + 1)])
        for i in range(stride):
            a, up = (line[i - bpp] if i >= bpp else 0), prev[i]
            if f == 1: line[i] = (line[i] + a) & 255
            elif f == 2: line[i] = (line[i] + up) & 255
            elif f == 3: line[i] = (line[i] + ((a + up) >> 1)) & 255
            elif f == 4:
                c = prev[i - bpp] if i >= bpp else 0
                p = a + up - c
                pa, pb, pc = abs(p - a), abs(p - up), abs(p - c)
                line[i] = (line[i] + (a if pa <= pb and pa <= pc else up if pb <= pc else c)) & 255
        out.append(line)
        prev = line
    return out


def png_without_title(src: Path, dst: Path, look: int = 400) -> int:
    """Copie le PNG sans sa première ligne de texte (le titre), en gardant la même marge au-dessus de la ligne suivante.
    Rend le nombre de lignes de pixels retirées (0 si l'image n'a pas la forme attendue : elle est alors copiée telle quelle)."""
    b = src.read_bytes()
    chunks = list(_chunks(b))
    w, h, depth, color, _, _, interlace = struct.unpack(">IIBBBBB", chunks[0][1])
    if depth != 8 or color not in (2, 6) or interlace:
        dst.write_bytes(b)
        return 0
    bpp = 4 if color == 6 else 3
    stride = w * bpp
    raw = zlib.decompress(b"".join(d for k, d in chunks if k == b"IDAT"))
    rows = _unfilter(raw, stride, bpp, min(look, h))
    ink = [any(r[i] + r[i + 1] + r[i + 2] < 420 for i in range(0, stride, bpp)) for r in rows]
    try:
        first = ink.index(True)
        end = ink.index(False, first)
        nxt = ink.index(True, end)
    except ValueError:
        dst.write_bytes(b)
        return 0
    cut = nxt - first
    # la première ligne gardée dépendait de celle d'avant : on la réécrit sans filtre, les suivantes ne changent pas
    body = bytes([0]) + bytes(rows[cut]) + raw[(cut + 1) * (stride + 1):]
    head = struct.pack(">IIBBBBB", w, h - cut, depth, color, 0, 0, 0)
    # seuls les blocs d'image sont gardés : la signature de provenance (caBX) ne vaut plus pour l'image coupée
    keep = [(k, d) for k, d in chunks[1:] if k in (b"PLTE", b"pHYs", b"sRGB", b"gAMA", b"iCCP", b"cHRM")]
    dst.write_bytes(b"\x89PNG\r\n\x1a\n" + _chunk(b"IHDR", head) + b"".join(_chunk(k, d) for k, d in keep)
                    + _chunk(b"IDAT", zlib.compress(body, 9)) + _chunk(b"IEND", b""))
    return cut
