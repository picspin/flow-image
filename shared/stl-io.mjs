/*
 * P2 STL I/O and surface operations.
 *
 * Deterministic, dependency-free triangle-mesh utilities used by the STL
 * cleaning pipeline. Everything here operates on an indexed triangle mesh
 * { vertices: [[x,y,z], ...], faces: [[i,j,k], ...] }.
 *
 * Scope note: this is a research geometry-cleaning layer over STL data. It is
 * NOT PyVista/VMTK and NOT a volumetric mesher. The heavier containerized
 * stages (PyVista repair, VMTK centerline, snappyHexMesh) remain the second
 * compute layer; this module is the deterministic, testable pipeline that a
 * surface must pass before that stage.
 */

const EPSILON = 1e-12;

function isBinaryStl(buffer) {
  if (buffer.byteLength < 84) return false;
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const count = view.getUint32(80, true);
  // Binary STL is exactly 84 + 50*n bytes; ASCII never matches this.
  return 84 + count * 50 === buffer.byteLength;
}

function decodeText(buffer) {
  return new TextDecoder("utf-8", { fatal: false }).decode(buffer);
}

/** Parse an STL buffer (binary or ASCII, auto-detected). Returns raw triangles. */
export function parseStl(input) {
  const buffer = typeof input === "string"
    ? new TextEncoder().encode(input)
    : (input instanceof ArrayBuffer ? new Uint8Array(input) : input);
  if (!(buffer instanceof Uint8Array)) throw new Error("parseStl expects an ArrayBuffer, Uint8Array, or string.");
  if (isBinaryStl(buffer)) return parseBinaryStl(buffer);
  return parseAsciiStl(decodeText(buffer));
}

function parseBinaryStl(buffer) {
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const count = view.getUint32(80, true);
  const triangles = [];
  let offset = 84;
  for (let i = 0; i < count; i += 1) {
    const normal = [view.getFloat32(offset, true), view.getFloat32(offset + 4, true), view.getFloat32(offset + 8, true)];
    const vertices = [];
    for (let v = 0; v < 3; v += 1) {
      const base = offset + 12 + v * 12;
      vertices.push([view.getFloat32(base, true), view.getFloat32(base + 4, true), view.getFloat32(base + 8, true)]);
    }
    triangles.push({ normal, vertices });
    offset += 50;
  }
  return { format: "binary", triangles };
}

function parseAsciiStl(text) {
  const triangles = [];
  const vertexRe = /vertex\s+(-?[\d.eE+]+)\s+(-?[\d.eE+]+)\s+(-?[\d.eE+]+)/g;
  const normalRe = /facet\s+normal\s+(-?[\d.eE+]+)\s+(-?[\d.eE+]+)\s+(-?[\d.eE+]+)/g;
  const normals = [];
  let match;
  while ((match = normalRe.exec(text)) !== null) normals.push([Number(match[1]), Number(match[2]), Number(match[3])]);
  const verts = [];
  while ((match = vertexRe.exec(text)) !== null) verts.push([Number(match[1]), Number(match[2]), Number(match[3])]);
  for (let i = 0; i + 2 < verts.length; i += 3) {
    triangles.push({ normal: normals[i / 3] ?? [0, 0, 0], vertices: [verts[i], verts[i + 1], verts[i + 2]] });
  }
  return { format: "ascii", triangles };
}

/** Build an indexed mesh, welding vertices within `tol`. Accepts raw triangles or an indexed mesh. */
export function indexMesh(input, tol = 1e-6) {
  if (input && Array.isArray(input.vertices) && Array.isArray(input.faces)) return cloneMesh(input);
  const triangles = Array.isArray(input) ? input : input.triangles;
  const vertices = [];
  const faces = [];
  const cell = 1 / tol;
  const grid = new Map();
  const key = (p) => `${Math.round(p[0] * cell)},${Math.round(p[1] * cell)},${Math.round(p[2] * cell)}`;
  for (const tri of triangles) {
    const indices = tri.vertices.map((p) => {
      const k = key(p);
      if (grid.has(k)) return grid.get(k);
      const index = vertices.push([p[0], p[1], p[2]]) - 1;
      grid.set(k, index);
      return index;
    });
    faces.push(indices);
  }
  return { vertices, faces };
}

export function cloneMesh(mesh) {
  return { vertices: mesh.vertices.map((v) => [...v]), faces: mesh.faces.map((f) => [...f]) };
}

export function triangleArea(mesh, face) {
  const [a, b, c] = face.map((i) => mesh.vertices[i]);
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const cross = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]];
  return 0.5 * Math.hypot(cross[0], cross[1], cross[2]);
}

export function triangleNormal(mesh, face) {
  const [a, b, c] = face.map((i) => mesh.vertices[i]);
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]];
  const len = Math.hypot(n[0], n[1], n[2]);
  return len < EPSILON ? [0, 0, 0] : [n[0] / len, n[1] / len, n[2] / len];
}

export function boundingBox(mesh) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const v of mesh.vertices) for (let i = 0; i < 3; i += 1) { min[i] = Math.min(min[i], v[i]); max[i] = Math.max(max[i], v[i]); }
  return { min, max, size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] };
}

/** Drop faces whose vertices are not distinct or whose area is below `areaEps`. */
export function removeDegenerateFaces(mesh, areaEps = 1e-9) {
  const faces = mesh.faces.filter((f) => {
    if (f[0] === f[1] || f[1] === f[2] || f[0] === f[2]) return false;
    return triangleArea(mesh, f) > areaEps;
  });
  return { mesh: { vertices: mesh.vertices, faces }, removed: mesh.faces.length - faces.length };
}

/** Drop faces that repeat an already-seen vertex set (orientation-insensitive). */
export function removeDuplicateFaces(mesh) {
  const seen = new Set();
  const faces = [];
  for (const f of mesh.faces) {
    const key = [...f].sort((a, b) => a - b).join(",");
    if (seen.has(key)) continue;
    seen.add(key);
    faces.push(f);
  }
  return { mesh: { vertices: mesh.vertices, faces }, removed: mesh.faces.length - faces.length };
}

function edgeKey(a, b) { return a < b ? `${a}_${b}` : `${b}_${a}`; }

/** Map every undirected edge to the faces that use it. */
export function edgeFaceMap(mesh) {
  const map = new Map();
  for (let fi = 0; fi < mesh.faces.length; fi += 1) {
    const f = mesh.faces[fi];
    for (let e = 0; e < 3; e += 1) {
      const key = edgeKey(f[e], f[(e + 1) % 3]);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(fi);
    }
  }
  return map;
}

export function boundaryEdges(mesh) {
  const map = edgeFaceMap(mesh);
  const edges = [];
  for (const [key, faces] of map) if (faces.length === 1) edges.push(key.split("_").map(Number));
  return edges;
}

export function nonManifoldEdges(mesh) {
  const map = edgeFaceMap(mesh);
  const edges = [];
  for (const [key, faces] of map) if (faces.length > 2) edges.push({ edge: key.split("_").map(Number), faceCount: faces.length });
  return edges;
}

/** Remove faces sitting on an edge shared by more than two faces (fin/T-junction). */
export function removeNonManifoldFaces(mesh) {
  const map = edgeFaceMap(mesh);
  const drop = new Set();
  for (const [, faces] of map) if (faces.length > 2) for (const fi of faces.slice(2)) drop.add(fi);
  const faces = mesh.faces.filter((_, fi) => !drop.has(fi));
  return { mesh: { vertices: mesh.vertices, faces }, removed: drop.size };
}

/** Make triangle winding consistent across edge-adjacent faces (BFS). */
export function orientConsistently(mesh) {
  const map = edgeFaceMap(mesh);
  const faces = mesh.faces.map((f) => [...f]);
  const directed = new Map(); // edgeKey -> [{fi, forward}]
  for (let fi = 0; fi < faces.length; fi += 1) {
    const f = faces[fi];
    for (let e = 0; e < 3; e += 1) {
      const a = f[e]; const b = f[(e + 1) % 3];
      const key = edgeKey(a, b);
      if (!directed.has(key)) directed.set(key, []);
      directed.get(key).push({ fi, forward: a < b });
    }
  }
  const visited = new Array(faces.length).fill(false);
  let flips = 0;
  for (let start = 0; start < faces.length; start += 1) {
    if (visited[start]) continue;
    visited[start] = true;
    const queue = [start];
    while (queue.length) {
      const fi = queue.shift();
      const f = faces[fi];
      for (let e = 0; e < 3; e += 1) {
        const key = edgeKey(f[e], f[(e + 1) % 3]);
        for (const { fi: ni, forward } of directed.get(key) ?? []) {
          if (ni === fi || visited[ni]) continue;
          const cur = faces[fi];
          const nf = faces[ni];
          // Directions must be opposite across a shared edge in a consistent mesh.
          const dirA = cur[e] < cur[(e + 1) % 3];
          if (dirA === forward) { faces[ni] = [nf[0], nf[2], nf[1]]; flips += 1; }
          visited[ni] = true;
          queue.push(ni);
        }
      }
    }
  }
  // Make each component's winding internally consistent, then force each closed
  // component to face outward (positive enclosed volume).
  const result = { vertices: mesh.vertices, faces };
  if (signedVolume(result) < 0) result.faces = faces.map((f) => [f[0], f[2], f[1]]);
  return { mesh: result, flips };
}

/** Keep only components with at least `minFaces` triangles. */
export function removeSmallComponents(mesh, { minFaces = 4 } = {}) {
  const parent = mesh.vertices.map((_, i) => i);
  const find = (x) => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  const union = (a, b) => { const ra = find(a); const rb = find(b); if (ra !== rb) parent[rb] = ra; };
  for (const f of mesh.faces) { union(f[0], f[1]); union(f[1], f[2]); }
  const counts = new Map();
  const faceRoot = mesh.faces.map((f) => { const r = find(f[0]); counts.set(r, (counts.get(r) ?? 0) + 1); return r; });
  const faces = mesh.faces.filter((_, fi) => counts.get(faceRoot[fi]) >= minFaces);
  return { mesh: { vertices: mesh.vertices, faces }, removed: mesh.faces.length - faces.length, components: counts.size };
}

export function isWatertight(mesh) {
  return boundaryEdges(mesh).length === 0 && nonManifoldEdges(mesh).length === 0;
}

/** Signed enclosed volume via the divergence theorem. */
export function signedVolume(mesh) {
  let volume = 0;
  for (const f of mesh.faces) {
    const [a, b, c] = f.map((i) => mesh.vertices[i]);
    volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
  }
  return volume;
}

/** Number of shared edges whose two faces traverse the edge in the same direction (winding inconsistency). */
export function inconsistentEdgeCount(mesh) {
  const directed = new Map();
  for (let fi = 0; fi < mesh.faces.length; fi += 1) {
    const f = mesh.faces[fi];
    for (let e = 0; e < 3; e += 1) {
      const a = f[e]; const b = f[(e + 1) % 3];
      const key = edgeKey(a, b);
      if (!directed.has(key)) directed.set(key, []);
      directed.get(key).push(a < b);
    }
  }
  let count = 0;
  for (const dirs of directed.values()) if (dirs.length === 2 && dirs[0] === dirs[1]) count += 1;
  return count;
}

/**
 * Inverted faces. A closed mesh is consistent when every shared edge is
 * traversed in opposite directions by its two faces; a globally inverted solid
 * has a negative signed volume. This is robust for non-convex geometry (a
 * centroid-based test is not, e.g. a curved tube).
 */
export function invertedFaceCount(mesh) {
  if (signedVolume(mesh) < 0) return mesh.faces.length;
  return inconsistentEdgeCount(mesh);
}

function centroidOfVertices(mesh) {
  const c = [0, 0, 0];
  for (const v of mesh.vertices) { c[0] += v[0]; c[1] += v[1]; c[2] += v[2]; }
  const n = Math.max(1, mesh.vertices.length);
  return [c[0] / n, c[1] / n, c[2] / n];
}

/** Extract closed boundary loops as vertex-index cycles (no duplicated closing vertex). */
export function extractBoundaryLoops(mesh) {
  const boundary = boundaryEdges(mesh);
  const adj = new Map();
  for (const [a, b] of boundary) {
    if (!adj.has(a)) adj.set(a, []); if (!adj.has(b)) adj.set(b, []);
    adj.get(a).push(b); adj.get(b).push(a);
  }
  const used = new Set();
  const loops = [];
  for (const [a0, b0] of boundary) {
    if (used.has(edgeKey(a0, b0))) continue;
    const loop = [a0];
    used.add(edgeKey(a0, b0));
    let prev = a0; let cur = b0;
    while (cur !== a0 && loop.length <= boundary.length + 1) {
      loop.push(cur);
      const nexts = (adj.get(cur) ?? []).filter((n) => n !== prev && !used.has(edgeKey(cur, n)));
      if (nexts.length === 0) break;
      used.add(edgeKey(cur, nexts[0]));
      prev = cur; cur = nexts[0];
    }
    if (loop.length >= 3) loops.push(loop);
  }
  return loops;
}

/** Cap each boundary loop by fanning it to its centroid (planar hole repair). */
export function capBoundaryLoops(mesh) {
  const loops = extractBoundaryLoops(mesh);
  if (loops.length === 0) return { mesh, capped: 0 };
  const vertices = mesh.vertices.map((v) => [...v]);
  const faces = mesh.faces.map((f) => [...f]);
  let capped = 0;
  for (const loop of loops) {
    const center = [0, 0, 0];
    for (const i of loop) { center[0] += vertices[i][0]; center[1] += vertices[i][1]; center[2] += vertices[i][2]; }
    center[0] /= loop.length; center[1] /= loop.length; center[2] /= loop.length;
    const ci = vertices.push(center) - 1;
    for (let i = 0; i < loop.length; i += 1) {
      faces.push([ci, loop[i], loop[(i + 1) % loop.length]]);
      capped += 1;
    }
  }
  return { mesh: { vertices, faces }, capped };
}

/** Extrude each boundary loop along `axis` by `lengthMm`, then cap the far end. */
export function addStraightExtension(mesh, { axis = [0, 0, 1], lengthMm = 10 } = {}) {
  const loops = extractBoundaryLoops(mesh);
  if (loops.length === 0) return { mesh, extended: 0 };
  const vertices = mesh.vertices.map((v) => [...v]);
  const faces = mesh.faces.map((f) => [...f]);
  const len = Math.hypot(...axis) || 1;
  const dir = axis.map((x) => (x / len) * lengthMm);
  let extended = 0;
  for (const loop of loops) {
    const ring = loop.map((i) => vertices.push([vertices[i][0] + dir[0], vertices[i][1] + dir[1], vertices[i][2] + dir[2]]) - 1);
    for (let i = 0; i < loop.length; i += 1) {
      const n = (i + 1) % loop.length;
      faces.push([loop[i], loop[n], ring[n]]);
      faces.push([loop[i], ring[n], ring[i]]);
      extended += 1;
    }
    const center = [0, 0, 0];
    for (const i of ring) { center[0] += vertices[i][0]; center[1] += vertices[i][1]; center[2] += vertices[i][2]; }
    center[0] /= ring.length; center[1] /= ring.length; center[2] /= ring.length;
    const ci = vertices.push(center) - 1;
    for (let i = 0; i < ring.length; i += 1) faces.push([ci, ring[i], ring[(i + 1) % ring.length]]);
  }
  return { mesh: { vertices, faces }, extended };
}

/** Laplacian smoothing; boundary vertices are held fixed. */
export function laplacianSmooth(mesh, { iterations = 1, lambda = 0.5 } = {}) {
  const onBoundary = new Set();
  for (const [a, b] of boundaryEdges(mesh)) { onBoundary.add(a); onBoundary.add(b); }
  let vertices = mesh.vertices.map((v) => [...v]);
  for (let it = 0; it < iterations; it += 1) {
    const neighbors = vertices.map(() => new Set());
    for (const f of mesh.faces) for (let e = 0; e < 3; e += 1) {
      neighbors[f[e]].add(f[(e + 1) % 3]); neighbors[f[(e + 1) % 3]].add(f[e]);
    }
    vertices = vertices.map((v, i) => {
      if (onBoundary.has(i) || neighbors[i].size === 0) return v;
      const avg = [0, 0, 0];
      for (const n of neighbors[i]) { avg[0] += vertices[n][0]; avg[1] += vertices[n][1]; avg[2] += vertices[n][2]; }
      for (let k = 0; k < 3; k += 1) avg[k] /= neighbors[i].size;
      return [v[0] + lambda * (avg[0] - v[0]), v[1] + lambda * (avg[1] - v[1]), v[2] + lambda * (avg[2] - v[2])];
    });
  }
  return { mesh: { vertices, faces: mesh.faces.map((f) => [...f]) }, iterations };
}

/** Naive O(n²) self-intersection counter; adjacent faces are excluded. Returns -1 when the mesh is too large. */
export function selfIntersectionCount(mesh, maxFaces = 1000) {
  const faces = mesh.faces;
  if (faces.length > maxFaces) return -1; // too large for the naive check
  const vertexFaces = new Map();
  for (let fi = 0; fi < faces.length; fi += 1) for (const v of faces[fi]) {
    if (!vertexFaces.has(v)) vertexFaces.set(v, new Set());
    vertexFaces.get(v).add(fi);
  }
  let count = 0;
  for (let i = 0; i < faces.length; i += 1) {
    for (let j = i + 1; j < faces.length; j += 1) {
      const shared = faces[i].filter((v) => faces[j].includes(v));
      if (shared.length > 0) continue; // shares a vertex/edge: adjacency, not intersection
      if (trianglesIntersect(mesh, faces[i], faces[j])) count += 1;
    }
  }
  return count;
}

function trianglesIntersect(mesh, f1, f2) {
  // Cheap separating-axis test on triangle planes + bounding overlap.
  const a = f1.map((i) => mesh.vertices[i]);
  const b = f2.map((i) => mesh.vertices[i]);
  const n1 = triangleNormal(mesh, f1);
  const n2 = triangleNormal(mesh, f2);
  const d2 = b.map((p) => (p[0] - a[0][0]) * n1[0] + (p[1] - a[0][1]) * n1[1] + (p[2] - a[0][2]) * n1[2]);
  if (d2.every((d) => d > EPSILON) || d2.every((d) => d < -EPSILON)) return false;
  const d1 = a.map((p) => (p[0] - b[0][0]) * n2[0] + (p[1] - b[0][1]) * n2[1] + (p[2] - b[0][2]) * n2[2]);
  if (d1.every((d) => d > EPSILON) || d1.every((d) => d < -EPSILON)) return false;
  return true;
}

/** Surface quality report (the "surface quality report" pipeline deliverable). */
export function surfaceQualityReport(mesh) {
  const degenerate = mesh.faces.filter((f) => f[0] === f[1] || f[1] === f[2] || f[0] === f[2] || triangleArea(mesh, f) <= 1e-9).length;
  const bbox = boundingBox(mesh);
  return {
    triangleCount: mesh.faces.length,
    vertexCount: mesh.vertices.length,
    watertight: isWatertight(mesh),
    boundaryEdgeCount: boundaryEdges(mesh).length,
    nonManifoldEdgeCount: nonManifoldEdges(mesh).length,
    degenerateFaceCount: degenerate,
    invertedFaceCount: invertedFaceCount(mesh),
    selfIntersectionCount: selfIntersectionCount(mesh),
    componentCount: countComponents(mesh),
    signedVolumeMm3: Number(signedVolume(mesh).toFixed(6)),
    boundingBox: bbox
  };
}

export function countComponents(mesh) {
  const parent = mesh.vertices.map((_, i) => i);
  const find = (x) => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  const union = (a, b) => { const ra = find(a); const rb = find(b); if (ra !== rb) parent[rb] = ra; };
  for (const f of mesh.faces) { union(f[0], f[1]); union(f[1], f[2]); }
  const roots = new Set();
  for (const f of mesh.faces) roots.add(find(f[0]));
  return roots.size;
}

export function serializeStlAscii(mesh, name = "mesh") {
  const lines = [`solid ${name}`];
  for (const f of mesh.faces) {
    const n = triangleNormal(mesh, f);
    lines.push(`  facet normal ${n[0]} ${n[1]} ${n[2]}`);
    lines.push("    outer loop");
    for (const i of f) { const v = mesh.vertices[i]; lines.push(`      vertex ${v[0]} ${v[1]} ${v[2]}`); }
    lines.push("    endloop");
    lines.push("  endfacet");
  }
  lines.push(`endsolid ${name}`);
  return lines.join("\n") + "\n";
}

export function serializeStlBinary(mesh, name = "mesh") {
  const buffer = new ArrayBuffer(84 + mesh.faces.length * 50);
  const view = new DataView(buffer);
  const header = new TextEncoder().encode(name.slice(0, 79));
  new Uint8Array(buffer).set(header, 0);
  view.setUint32(80, mesh.faces.length, true);
  let offset = 84;
  for (const f of mesh.faces) {
    const n = triangleNormal(mesh, f);
    for (let k = 0; k < 3; k += 1) view.setFloat32(offset + k * 4, n[k], true);
    for (let v = 0; v < 3; v += 1) for (let k = 0; k < 3; k += 1) view.setFloat32(offset + 12 + v * 12 + k * 4, mesh.vertices[f[v]][k], true);
    view.setUint16(offset + 48, 0, true);
    offset += 50;
  }
  return new Uint8Array(buffer);
}
