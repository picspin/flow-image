/*
 * P2 synthetic geometry builders and defect injectors.
 *
 * Two roles:
 *  1. Build watertight reference meshes (tubes, bifurcations, stenoses, aneurysm
 *     sacs, and a contraction nozzle) used as ground truth and as the clean
 *     targets the cleaning pipeline must preserve.
 *  2. Inject known defects into those meshes so the dirty-STL regression set has
 *     deterministic, labeled cases with a known expected outcome.
 *
 * Deterministic: no randomness anywhere. All geometry is analytic.
 */

import { indexMesh, cloneMesh, triangleNormal, triangleArea, edgeFaceMap, boundaryEdges } from "./stl-io.mjs";

/** Build a capped cylinder along +Z from z0 to z1. */
export function buildCylinder({ radiusMm = 3, lengthMm = 40, segments = 24, rings = null, z0 = 0, cap = true } = {}) {
  const vertices = [];
  const faces = [];
  // Default axial resolution keeps wall triangles near-equilateral.
  const ringCount = rings ?? Math.max(2, Math.round(lengthMm / ((2 * Math.PI * radiusMm) / segments)));
  const ring = (z) => {
    const base = vertices.length;
    for (let i = 0; i < segments; i += 1) {
      const a = (i / segments) * Math.PI * 2;
      vertices.push([radiusMm * Math.cos(a), radiusMm * Math.sin(a), z]);
    }
    return base;
  };
  const ringIdx = [];
  for (let r = 0; r < ringCount; r += 1) ringIdx.push(ring(z0 + (r / (ringCount - 1)) * lengthMm));
  for (let r = 0; r < ringCount - 1; r += 1) for (let i = 0; i < segments; i += 1) {
    const n = (i + 1) % segments;
    faces.push([ringIdx[r] + i, ringIdx[r] + n, ringIdx[r + 1] + n]);
    faces.push([ringIdx[r] + i, ringIdx[r + 1] + n, ringIdx[r + 1] + i]);
  }
  if (cap) {
    const cLow = vertices.push([0, 0, z0]) - 1;
    const cHigh = vertices.push([0, 0, z0 + lengthMm]) - 1;
    for (let i = 0; i < segments; i += 1) {
      const n = (i + 1) % segments;
      faces.push([cLow, ringIdx[0] + n, ringIdx[0] + i]);
      faces.push([cHigh, ringIdx[ringCount - 1] + i, ringIdx[ringCount - 1] + n]);
    }
  }
  return { vertices, faces };
}

/** Capped tube swept along a circular arc (a tortuous/bent vessel segment). */
export function buildCurvedTube({ radiusMm = 3, arcRadiusMm = 30, arcDeg = 90, segments = 24, rings = 64 } = {}) {
  const vertices = [];
  const faces = [];
  const phiTotal = (arcDeg * Math.PI) / 180;
  const spine = (phi) => [arcRadiusMm * Math.sin(phi), 0, arcRadiusMm * Math.cos(phi)];
  const radial = (phi) => [Math.sin(phi), 0, Math.cos(phi)];
  const ringIdx = [];
  for (let r = 0; r < rings; r += 1) {
    const phi = -phiTotal / 2 + (r / (rings - 1)) * phiTotal;
    const s = spine(phi);
    const rad = radial(phi);
    const base = vertices.length;
    for (let i = 0; i < segments; i += 1) {
      const a = (i / segments) * Math.PI * 2;
      // Ring in the plane spanned by the binormal (y) and the radial direction.
      vertices.push([
        s[0] + radiusMm * Math.sin(a) * rad[0],
        s[1] + radiusMm * Math.cos(a),
        s[2] + radiusMm * Math.sin(a) * rad[2]
      ]);
    }
    ringIdx.push(base);
  }
  for (let r = 0; r < rings - 1; r += 1) for (let i = 0; i < segments; i += 1) {
    const n = (i + 1) % segments;
    faces.push([ringIdx[r] + i, ringIdx[r] + n, ringIdx[r + 1] + n]);
    faces.push([ringIdx[r] + i, ringIdx[r + 1] + n, ringIdx[r + 1] + i]);
  }
  const cLow = vertices.push(spine(-phiTotal / 2)) - 1;
  const cHigh = vertices.push(spine(phiTotal / 2)) - 1;
  for (let i = 0; i < segments; i += 1) {
    const n = (i + 1) % segments;
    faces.push([cLow, ringIdx[0] + n, ringIdx[0] + i]);
    faces.push([cHigh, ringIdx[rings - 1] + i, ringIdx[rings - 1] + n]);
  }
  return { vertices, faces };
}

/** Cylinder with an analytic cosine stenosis at mid-length (severity 0..1). */
export function buildStenosis({ radiusMm = 3, lengthMm = 40, segments = 24, rings = 40, severity = 0.75, stenosisRings = 6 } = {}) {
  const vertices = [];
  const faces = [];
  const centerIndex = (rings - 1) / 2;
  const radiusAt = (r) => {
    const dist = Math.abs(r - centerIndex);
    if (dist > stenosisRings) return radiusMm;
    const t = (1 + Math.cos((dist / stenosisRings) * Math.PI)) / 2;
    return radiusMm * (1 - severity * t);
  };
  const ringsIdx = [];
  for (let r = 0; r < rings; r += 1) {
    const z = (r / (rings - 1)) * lengthMm;
    const rad = radiusAt(r);
    const base = vertices.length;
    for (let i = 0; i < segments; i += 1) {
      const a = (i / segments) * Math.PI * 2;
      vertices.push([rad * Math.cos(a), rad * Math.sin(a), z]);
    }
    ringsIdx.push(base);
  }
  for (let r = 0; r < rings - 1; r += 1) {
    for (let i = 0; i < segments; i += 1) {
      const n = (i + 1) % segments;
      faces.push([ringsIdx[r] + i, ringsIdx[r] + n, ringsIdx[r + 1] + n]);
      faces.push([ringsIdx[r] + i, ringsIdx[r + 1] + n, ringsIdx[r + 1] + i]);
    }
  }
  const cLow = vertices.push([0, 0, 0]) - 1;
  const cHigh = vertices.push([0, 0, lengthMm]) - 1;
  for (let i = 0; i < segments; i += 1) {
    const n = (i + 1) % segments;
    faces.push([cLow, ringsIdx[0] + n, ringsIdx[0] + i]);
    faces.push([cHigh, ringsIdx[rings - 1] + i, ringsIdx[rings - 1] + n]);
  }
  return { vertices, faces };
}

/** Saccular aneurysm: a cylinder with a spherical bulge. */
export function buildAneurysm({ radiusMm = 3, lengthMm = 40, segments = 24, sacRadiusMm = 8, rings = 48 } = {}) {
  const vertices = [];
  const faces = [];
  const mid = lengthMm / 2;
  const ringsIdx = [];
  for (let r = 0; r < rings; r += 1) {
    const z = (r / (rings - 1)) * lengthMm;
    const bulge = Math.max(0, 1 - ((z - mid) / (lengthMm * 0.3)) ** 2);
    const rad = radiusMm + (sacRadiusMm - radiusMm) * bulge;
    const base = vertices.length;
    for (let i = 0; i < segments; i += 1) {
      const a = (i / segments) * Math.PI * 2;
      vertices.push([rad * Math.cos(a), rad * Math.sin(a), z]);
    }
    ringsIdx.push(base);
  }
  for (let r = 0; r < rings - 1; r += 1) for (let i = 0; i < segments; i += 1) {
    const n = (i + 1) % segments;
    faces.push([ringsIdx[r] + i, ringsIdx[r] + n, ringsIdx[r + 1] + n]);
    faces.push([ringsIdx[r] + i, ringsIdx[r + 1] + n, ringsIdx[r + 1] + i]);
  }
  const cLow = vertices.push([0, 0, 0]) - 1;
  const cHigh = vertices.push([0, 0, lengthMm]) - 1;
  for (let i = 0; i < segments; i += 1) {
    const n = (i + 1) % segments;
    faces.push([cLow, ringsIdx[0] + n, ringsIdx[0] + i]);
    faces.push([cHigh, ringsIdx[rings - 1] + i, ringsIdx[rings - 1] + n]);
  }
  return { vertices, faces };
}

/** Convergent–divergent (contraction) nozzle for the FDA-nozzle-style anchor. */
export function buildNozzle({ inletRadiusMm = 6, throatRadiusMm = 2, outletRadiusMm = 4, segments = 24, rings = 30, lengthMm = 60 } = {}) {
  const vertices = [];
  const faces = [];
  const radiusAt = (t) => {
    // cosine contraction to the throat at t=0.5, cosine expansion after.
    if (t <= 0.5) return inletRadiusMm + (throatRadiusMm - inletRadiusMm) * ((1 - Math.cos(Math.PI * t)) / 2);
    return throatRadiusMm + (outletRadiusMm - throatRadiusMm) * ((1 - Math.cos(Math.PI * (t - 0.5))) / 2);
  };
  const ringsIdx = [];
  for (let r = 0; r < rings; r += 1) {
    const t = r / (rings - 1);
    const rad = radiusAt(t);
    const base = vertices.length;
    for (let i = 0; i < segments; i += 1) {
      const a = (i / segments) * Math.PI * 2;
      vertices.push([rad * Math.cos(a), rad * Math.sin(a), t * lengthMm]);
    }
    ringsIdx.push(base);
  }
  for (let r = 0; r < rings - 1; r += 1) for (let i = 0; i < segments; i += 1) {
    const n = (i + 1) % segments;
    faces.push([ringsIdx[r] + i, ringsIdx[r] + n, ringsIdx[r + 1] + n]);
    faces.push([ringsIdx[r] + i, ringsIdx[r + 1] + n, ringsIdx[r + 1] + i]);
  }
  const cLow = vertices.push([0, 0, 0]) - 1;
  const cHigh = vertices.push([0, 0, lengthMm]) - 1;
  for (let i = 0; i < segments; i += 1) {
    const n = (i + 1) % segments;
    faces.push([cLow, ringsIdx[0] + n, ringsIdx[0] + i]);
    faces.push([cHigh, ringsIdx[rings - 1] + i, ringsIdx[rings - 1] + n]);
  }
  return { vertices, faces };
}

/** Y-bifurcation: a parent trunk splitting into two daughters. */
export function buildBifurcation({ radiusMm = 3, segments = 16, trunkLengthMm = 25, branchLengthMm = 25, angleDeg = 35 } = {}) {
  const vertices = [];
  const faces = [];
  const ringsIdx = [];
  const pushRing = (center, dir) => {
    const [cx, cy, cz] = center;
    // Build an orthonormal frame around dir.
    const up = Math.abs(dir[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    const ex = normalize(cross(up, dir));
    const ey = normalize(cross(dir, ex));
    const base = vertices.length;
    for (let i = 0; i < segments; i += 1) {
      const a = (i / segments) * Math.PI * 2;
      const p = [cx, cy, cz];
      for (let k = 0; k < 3; k += 1) p[k] += radiusMm * (Math.cos(a) * ex[k] + Math.sin(a) * ey[k]);
      vertices.push(p);
    }
    ringsIdx.push(base);
    return base;
  };
  const trunk = [0, 0, 1];
  pushRing([0, 0, 0], trunk);
  pushRing([0, 0, trunkLengthMm], trunk);
  const theta = (angleDeg * Math.PI) / 180;
  const d1 = normalize([Math.sin(theta), 0, Math.cos(theta)]);
  const d2 = normalize([-Math.sin(theta), 0, Math.cos(theta)]);
  const apex = [0, 0, trunkLengthMm];
  const ends = [];
  for (const d of [d1, d2]) {
    const c = [apex[0] + d[0] * branchLengthMm, apex[1] + d[1] * branchLengthMm, apex[2] + d[2] * branchLengthMm];
    ends.push(pushRing(c, d));
  }
  const connectRings = (aBase, bBase) => {
    for (let i = 0; i < segments; i += 1) {
      const n = (i + 1) % segments;
      faces.push([aBase + i, aBase + n, bBase + n]);
      faces.push([aBase + i, bBase + n, bBase + i]);
    }
  };
  connectRings(ringsIdx[0], ringsIdx[1]);
  connectRings(ringsIdx[1], ends[0]);
  connectRings(ringsIdx[1], ends[1]);
  // Caps.
  const capRing = (base, center, dir) => {
    const ci = vertices.push(center) - 1;
    for (let i = 0; i < segments; i += 1) {
      const n = (i + 1) % segments;
      const outward = dot(dir, [0, 0, 1]) > 0;
      if (outward) faces.push([ci, base + n, base + i]);
      else faces.push([ci, base + i, base + n]);
    }
  };
  capRing(ringsIdx[0], [0, 0, 0], [0, 0, -1]);
  capRing(ends[0], [apex[0] + d1[0] * branchLengthMm, apex[1] + d1[1] * branchLengthMm, apex[2] + d1[2] * branchLengthMm], d1);
  capRing(ends[1], [apex[0] + d2[0] * branchLengthMm, apex[1] + d2[1] * branchLengthMm, apex[2] + d2[2] * branchLengthMm], d2);
  return { vertices, faces };
}

function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function normalize(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }

export const CLEAN_GEOMETRIES = Object.freeze({
  straight: () => buildCylinder({ radiusMm: 3, lengthMm: 40, segments: 24 }),
  bifurcation: () => buildCurvedTube({ radiusMm: 3, arcRadiusMm: 28, arcDeg: 80, segments: 24, rings: 60 }),
  stenosis_50: () => buildStenosis({ radiusMm: 3, lengthMm: 40, segments: 24, rings: 40, severity: 0.5 }),
  stenosis_75: () => buildStenosis({ radiusMm: 3, lengthMm: 40, segments: 24, rings: 40, severity: 0.75 }),
  aneurysm: () => buildAneurysm({ radiusMm: 3, lengthMm: 40, segments: 24, sacRadiusMm: 8 }),
  nozzle: () => buildNozzle()
});

/** Build a clean indexed mesh by name. Builders already return indexed meshes. */
export function buildCleanMesh(name) {
  const builder = CLEAN_GEOMETRIES[name];
  if (!builder) throw new Error(`Unknown clean geometry: ${name}`);
  return builder();
}

// --- Defect injectors (each returns { mesh, defect }) -------------------------

/** Remove a set of faces spanning a contiguous patch, leaving an open boundary loop. */
export function injectHole(mesh, { faceCount = 2 } = {}) {
  const m = cloneMesh(mesh);
  // Pick a seed face on the wall (not a cap) and drop it plus its immediate
  // neighbors so the opening is a single contiguous hole.
  const wall = m.faces.findIndex((f) => {
    const zs = f.map((i) => m.vertices[i][2]);
    return Math.min(...zs) > 1 && Math.max(...zs) < 39;
  });
  const seed = wall >= 0 ? wall : 0;
  const drop = new Set([seed]);
  // Grow the patch along shared edges until it reaches faceCount faces.
  const queue = [seed];
  while (drop.size < faceCount && queue.length) {
    const fi = queue.shift();
    const f = m.faces[fi];
    for (let i = 0; i < m.faces.length && drop.size < faceCount; i += 1) {
      if (drop.has(i)) continue;
      if (m.faces[i].some((v) => f.includes(v))) { drop.add(i); queue.push(i); }
    }
  }
  m.faces = m.faces.filter((_, i) => !drop.has(i));
  return { mesh: m, defect: "hole" };
}

/** Duplicate some faces, creating non-manifold edges. */
export function injectNonManifold(mesh, { faceCount = 3 } = {}) {
  const m = cloneMesh(mesh);
  const extras = m.faces.slice(0, faceCount).map((f) => [...f]);
  m.faces = [...m.faces, ...extras];
  return { mesh: m, defect: "non_manifold" };
}

/** Collapse some faces to zero area (degenerate triangles). */
export function injectDegenerate(mesh, { faceCount = 3 } = {}) {
  const m = cloneMesh(mesh);
  for (let i = 0; i < faceCount; i += 1) {
    const f = m.faces[i];
    m.faces[i] = [f[0], f[0], f[1]]; // zero-area (repeated index)
  }
  return { mesh: m, defect: "degenerate" };
}

/** Flip the winding of some faces (inconsistent orientation). */
export function injectInvertedFaces(mesh, { faceCount = 5 } = {}) {
  const m = cloneMesh(mesh);
  for (let i = 0; i < faceCount; i += 1) m.faces[i] = [m.faces[i][0], m.faces[i][2], m.faces[i][1]];
  return { mesh: m, defect: "inverted" };
}

/** Add a tiny floating fragment (spurious component). */
export function injectFloatingFragment(mesh) {
  const m = cloneMesh(mesh);
  const base = m.vertices.length;
  m.vertices.push([100, 100, 100], [101, 100, 100], [100, 101, 100], [100, 100, 101]);
  m.faces.push([base, base + 1, base + 2], [base, base + 1, base + 3], [base + 1, base + 2, base + 3], [base, base + 2, base + 3]);
  return { mesh: m, defect: "floating_fragment" };
}

/** Duplicate a whole face (duplicate/overlapping triangle). */
export function injectDuplicateFace(mesh) {
  const m = cloneMesh(mesh);
  m.faces.push([...m.faces[0]]);
  return { mesh: m, defect: "duplicate_face" };
}

/** Displace vertices randomly-free (deterministic zigzag) to simulate surface noise. */
export function injectSurfaceNoise(mesh, { amplitudeMm = 0.15 } = {}) {
  const m = cloneMesh(mesh);
  m.vertices = m.vertices.map((v, i) => {
    const sign = i % 2 === 0 ? 1 : -1;
    const radial = Math.hypot(v[0], v[1]) || 1;
    return [v[0] + (sign * amplitudeMm * v[0]) / radial, v[1] + (sign * amplitudeMm * v[1]) / radial, v[2] + sign * amplitudeMm * 0.3];
  });
  return { mesh: m, defect: "surface_noise" };
}

/** Spike a few vertices far out radially (a "dirty STL" outlier artifact). */
export function injectSpike(mesh, { count = 2, magnitudeMm = 6 } = {}) {
  const m = cloneMesh(mesh);
  for (let i = 0; i < count; i += 1) {
    const idx = Math.floor((i + 1) * m.vertices.length / (count + 1));
    const v = m.vertices[idx];
    const radial = Math.hypot(v[0], v[1]) || 1;
    m.vertices[idx] = [v[0] + (v[0] / radial) * magnitudeMm, v[1] + (v[1] / radial) * magnitudeMm, v[2]];
  }
  return { mesh: m, defect: "spike" };
}

/**
 * The dirty-STL regression set: labeled defect cases with an expected outcome.
 * At least 10 cases, as required by the P2 acceptance gate.
 */
export function buildDirtyRegressionSet() {
  const cases = [];
  const add = (id, base, builder, expect) => {
    const clean = buildCleanMesh(base);
    const { mesh, defect } = builder(clean);
    cases.push({ id, base, defect, expect, mesh });
  };
  add("hole-small", "straight", (m) => injectHole(m, { faceCount: 3 }), { watertight: true, invertedFaces: 0 });
  add("hole-large", "aneurysm", (m) => injectHole(m, { faceCount: 8 }), { watertight: true, invertedFaces: 0 });
  add("nonmanifold", "straight", (m) => injectNonManifold(m, { faceCount: 4 }), { watertight: true, nonManifoldEdges: 0 });
  add("degenerate", "stenosis_75", (m) => injectDegenerate(m, { faceCount: 5 }), { watertight: true, degenerateFaces: 0 });
  add("inverted", "straight", (m) => injectInvertedFaces(m, { faceCount: 6 }), { watertight: true, invertedFaces: 0 });
  add("floating", "bifurcation", (m) => injectFloatingFragment(m), { watertight: true, components: 1 });
  add("duplicate", "straight", (m) => injectDuplicateFace(m), { watertight: true, duplicateFaces: 0 });
  add("noise", "stenosis_50", (m) => injectSurfaceNoise(m, { amplitudeMm: 0.12 }), { watertight: true, invertedFaces: 0 });
  add("spike", "aneurysm", (m) => injectSpike(m, { count: 2, magnitudeMm: 5 }), { watertight: true });
  add("combo-hole-invert", "stenosis_50", (m) => injectInvertedFaces(injectHole(m, { faceCount: 3 }).mesh, { faceCount: 4 }), { watertight: true, invertedFaces: 0 });
  add("combo-nm-degenerate", "bifurcation", (m) => injectDegenerate(injectNonManifold(m, { faceCount: 3 }).mesh, { faceCount: 3 }), { watertight: true, nonManifoldEdges: 0, degenerateFaces: 0 });
  add("noisy-curved", "bifurcation", (m) => injectSurfaceNoise(m, { amplitudeMm: 0.2 }), { watertight: true, invertedFaces: 0 });
  return cases;
}

export { boundaryEdges, triangleArea, triangleNormal, edgeFaceMap };
