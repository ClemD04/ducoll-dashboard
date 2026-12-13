// Compresse les modèles de public/models/scene/ avec meshopt. Même forme, mêmes noms, fichiers plus légers.
// Une image de plus de 1536 pixels de côté est réduite avec cwebp, qui doit être installé (brew install webp).
// Usage : node scripts/compress_models.mjs modele.glb [...]   (le fichier est remplacé, l'original reste dans l'historique Git)
// Les valeurs sont arrondies par le filtre « exponentiel » : le navigateur retrouve des nombres ordinaires, le reste du code ne change pas.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MeshoptEncoder as E } from "meshoptimizer/encoder";

/** Précision gardée, en bits. 15 bits sur un camion de 15 m, c'est moins d'un millimètre. */
const BITS = { POSITION: 15, NORMAL: 9, TEXCOORD_0: 13, COLOR_0: 11, WEIGHTS_0: 10 };
const ARRAY = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }, SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const EXT = "EXT_meshopt_compression", pad = (n) => (n + 3) & ~3;
const SIDE = 1536;
/** Réduit une image trop large. La place de la largeur dépend de la variante de WebP : simple, sans perte ou étendue. */
function lighter(webp) {
  const kind = webp.toString("latin1", 12, 16);
  const width = kind === "VP8 " ? webp.readUInt16LE(26) & 0x3fff : kind === "VP8L" ? (webp.readUInt16LE(21) & 0x3fff) + 1 : kind === "VP8X" ? webp.readUIntLE(24, 3) + 1 : 0;
  if (width <= SIDE) return webp;
  const dir = mkdtempSync(join(tmpdir(), "webp-")), a = join(dir, "a.webp"), b = join(dir, "b.webp");
  writeFileSync(a, webp); execFileSync("cwebp", ["-quiet", "-q", "75", "-resize", String(SIDE), "0", a, "-o", b]);
  const out = readFileSync(b); rmSync(dir, { recursive: true }); return out;
}
await E.ready;

for (const file of process.argv.slice(2)) {
  const src = readFileSync(file), jsonLength = src.readUInt32LE(12), g = JSON.parse(src.subarray(20, 20 + jsonLength)), bin = src.subarray(28 + jsonLength);
  if (g.extensionsUsed?.includes(EXT)) { console.log(`${file} : déjà compressé`); continue; }
  const read = (i) => {
    const a = g.accessors[i], v = g.bufferViews[a.bufferView], T = ARRAY[a.componentType], n = SIZE[a.type], w = n * T.BYTES_PER_ELEMENT, step = v.byteStride ?? w;
    const out = Buffer.alloc(a.count * w), at = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    for (let k = 0; k < a.count; k++) bin.copy(out, k * w, at + k * step, at + k * step + w);
    return new T(out.buffer, out.byteOffset, a.count * n);
  };
  const views = [], chunks = [], done = new Set(), moved = new Map(); let offset = 0, loose = 0;
  const push = (bytes) => { const at = offset; chunks.push(Buffer.from(bytes), Buffer.alloc(pad(bytes.length) - bytes.length)); offset += pad(bytes.length); return at; };
  const raw = (bytes, rest = {}) => views.push({ buffer: 0, byteOffset: push(bytes), byteLength: bytes.length, ...rest }) - 1;
  const packed = (bytes, count, byteStride, mode, filter, target) => {
    const view = { buffer: 1, byteOffset: loose, byteLength: count * byteStride, target, extensions: { [EXT]: { buffer: 0, byteOffset: push(bytes), byteLength: bytes.length, byteStride, count, mode, ...(filter && { filter }) } } };
    if (mode === "ATTRIBUTES") view.byteStride = byteStride;
    loose += pad(view.byteLength); return views.push(view) - 1;
  };

  for (const p of g.meshes.flatMap((m) => m.primitives)) {
    const names = Object.keys(p.attributes), ids = Object.values(p.attributes).concat(p.indices ?? []);
    if (p.targets || (p.mode ?? 4) !== 4 || ids.some((i) => done.has(i))) throw new Error(`${file} : maillage non prévu`);
    ids.forEach((i) => done.add(i));
    const count = g.accessors[p.attributes.POSITION].count, triangles = p.indices == null ? Uint32Array.from({ length: count }, (_, i) => i) : read(p.indices);
    const data = names.map((name) => {
      const a = g.accessors[p.attributes[name]], n = SIZE[a.type]; let v = read(p.attributes[name]);
      if (BITS[name]) { if (a.componentType !== 5126) throw new Error(`${file} : ${name} non prévu`); v = new Int32Array(E.encodeFilterExp(v, count, n * 4, BITS[name]).slice().buffer); }
      return { name, v, n, stride: n * v.BYTES_PER_ELEMENT };
    });
    // réunit les sommets devenus identiques, puis les range dans l'ordre où les triangles les lisent
    const seen = new Map(), same = new Uint32Array(count);
    for (let i = 0; i < count; i++) { const k = data.map((d) => d.v.subarray(i * d.n, i * d.n + d.n).join()).join("|"); if (!seen.has(k)) seen.set(k, i); same[i] = seen.get(k); }
    const index = Uint32Array.from(triangles, (i) => same[i]), [remap, unique] = E.reorderMesh(index, true, true);
    for (const d of data) {
      const out = new d.v.constructor(unique * d.n);
      for (let i = 0; i < count; i++) if (remap[i] < unique) out.set(d.v.subarray(i * d.n, i * d.n + d.n), remap[i] * d.n);
      const a = g.accessors[p.attributes[d.name]]; a.count = unique; delete a.byteOffset;
      a.bufferView = packed(E.encodeVertexBuffer(new Uint8Array(out.buffer), unique, d.stride), unique, d.stride, "ATTRIBUTES", BITS[d.name] && "EXPONENTIAL", 34962);
    }
    if (p.indices == null) done.add((p.indices = g.accessors.push({ type: "SCALAR", count }) - 1));
    const a = g.accessors[p.indices], small = unique < 65535, idx = small ? Uint16Array.from(index) : index; delete a.byteOffset;
    a.componentType = small ? 5123 : 5125;
    a.bufferView = packed(E.encodeIndexBuffer(new Uint8Array(idx.buffer), idx.length, small ? 2 : 4), idx.length, small ? 2 : 4, "TRIANGLES", null, 34963);
  }
  // squelettes et images : recopiés tels quels
  g.accessors.forEach((a, i) => { if (!done.has(i)) { const v = read(i); a.bufferView = raw(Buffer.from(v.buffer, v.byteOffset, v.byteLength)); delete a.byteOffset; } });
  for (const im of g.images ?? []) {
    const v = g.bufferViews[im.bufferView]; if (!moved.has(im.bufferView)) moved.set(im.bufferView, raw(lighter(bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength))));
    im.bufferView = moved.get(im.bufferView);
  }
  g.bufferViews = views; g.buffers = [{ byteLength: offset }, { byteLength: loose, extensions: { [EXT]: { fallback: true } } }];
  for (const k of ["extensionsUsed", "extensionsRequired"]) g[k] = [...new Set([...(g[k] ?? []), EXT])];
  const text = Buffer.from(JSON.stringify(g)), json = Buffer.concat([text, Buffer.alloc(pad(text.length) - text.length, 32)]), head = Buffer.alloc(20), mid = Buffer.alloc(8);
  head.write("glTF"); [2, 28 + json.length + offset, json.length, 0x4e4f534a].forEach((x, i) => head.writeUInt32LE(x, 4 + i * 4));
  mid.writeUInt32LE(offset, 0); mid.writeUInt32LE(0x004e4942, 4);
  const out = Buffer.concat([head, json, mid, ...chunks]), ko = (b) => `${Math.round(gzipSync(b).length / 1024)} Ko`;
  writeFileSync(file, out); console.log(`${file} : ${ko(src)} transmis avant, ${ko(out)} après`);
}
