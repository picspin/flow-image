/*
 * P2 mesh-quality gate (contract C).
 *
 * The cleaning pipeline's product must carry a machine-checkable receipt. The
 * hard gate is negative volume = 0; the remaining metrics (non-orthogonality,
 * skewness, minimum volume) are thresholded and, on failure, return the case to
 * the cleaning pipeline for another iteration. Past the iteration cap the case
 * is flagged for manual intervention — never silently passed.
 *
 * The metrics are computed on the triangle surface mesh directly, because the
 * heavy volumetric mesher (snappyHexMesh) is the second compute layer. These are
 * surface proxies with the same names and the same hard-gate semantics as the
 * volumetric checkMesh receipt, so the gate wiring is identical when the
 * containerized stage is attached.
 */

import { triangleArea, triangleNormal, signedVolume, invertedFaceCount, nonManifoldEdges, boundaryEdges, countComponents } from "./stl-io.mjs";

export const MESH_QUALITY_RECEIPT_VERSION = "p2-mesh-receipt-v1";

/** Hard gate + illustrative thresholds. Only negative volume is absolute. */
export const MESH_QUALITY_THRESHOLDS = Object.freeze({
  maxNegativeVolumeCount: 0,
  // 90° is the unavoidable cap/wall junction of a capped tube; only a real fold
  // (two wall faces reversing, up to 180°) is treated as non-orthogonal.
  maxNonOrthogonalityDeg: 135,
  maxSkewness: 0.9,
  minVolumeMm3: 1e-6
});

const EPSILON = 1e-12;

function centroid(mesh, face) {
  const [a, b, c] = face.map((i) => mesh.vertices[i]);
  return [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
}

/**
 * Maximum non-orthogonality between edge-adjacent face normals, in degrees.
 * 0° = perfectly orthogonal (parallel normals), 90° = worst.
 */
export function maxNonOrthogonalityDeg(mesh) {
  const edgeMap = new Map();
  for (const f of mesh.faces) {
    for (let e = 0; e < 3; e += 1) {
      const a = f[e]; const b = f[(e + 1) % 3];
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      if (!edgeMap.has(key)) edgeMap.set(key, []);
      edgeMap.get(key).push(f);
    }
  }
  let maxDeg = 0;
  for (const faces of edgeMap.values()) {
    if (faces.length !== 2) continue;
    const n1 = triangleNormal(mesh, faces[0]);
    const n2 = triangleNormal(mesh, faces[1]);
    const d = Math.max(-1, Math.min(1, n1[0] * n2[0] + n1[1] * n2[1] + n1[2] * n2[2]));
    const deg = Math.acos(d) * 180 / Math.PI;
    if (deg > maxDeg) maxDeg = deg;
  }
  return maxDeg;
}

/**
 * Equiangle skewness: 0 = equilateral, ->1 = degenerate sliver.
 * For each triangle, skew = max((maxAngle-60)/120, (60-minAngle)/60).
 */
export function maxSkewness(mesh) {
  let worst = 0;
  for (const f of mesh.faces) {
    const [a, b, c] = f.map((i) => mesh.vertices[i]);
    const side = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    const ab = side(a, b); const bc = side(b, c); const ca = side(c, a);
    const area = triangleArea(mesh, f);
    if (ab < EPSILON || bc < EPSILON || ca < EPSILON || area < EPSILON) { worst = 1; continue; }
    const angles = [
      Math.acos(Math.max(-1, Math.min(1, (ab * ab + ca * ca - bc * bc) / (2 * ab * ca)))),
      Math.acos(Math.max(-1, Math.min(1, (ab * ab + bc * bc - ca * ca) / (2 * ab * bc)))),
      Math.acos(Math.max(-1, Math.min(1, (ca * ca + bc * bc - ab * ab) / (2 * ca * bc))))
    ].map((rad) => (rad * 180) / Math.PI);
    const maxAngle = Math.max(...angles);
    const minAngle = Math.min(...angles);
    const skew = Math.max((maxAngle - 60) / 120, (60 - minAngle) / 60);
    if (skew > worst) worst = skew;
  }
  return Math.min(worst, 1 - 1e-9);
}

/** Minimum tetra volume formed by the mesh centroid and each triangle (nonzero for a closed surface). */
export function minTriangleVolumeMm3(mesh) {
  const c = centroid(mesh, mesh.faces[0]);
  // Use the area-weighted centroid so the reference point is interior and stable.
  let cx = 0; let cy = 0; let cz = 0; let total = 0;
  for (const f of mesh.faces) {
    const [a, b, d] = f.map((i) => mesh.vertices[i]);
    const w = triangleArea(mesh, f);
    cx += w * (a[0] + b[0] + d[0]) / 3; cy += w * (a[1] + b[1] + d[1]) / 3; cz += w * (a[2] + b[2] + d[2]) / 3;
    total += w;
  }
  const center = total > EPSILON ? [cx / total, cy / total, cz / total] : c;
  let min = Infinity;
  for (const f of mesh.faces) {
    const [a, b, d] = f.map((i) => mesh.vertices[i]);
    const ax = a[0] - center[0]; const ay = a[1] - center[1]; const az = a[2] - center[2];
    const bx = b[0] - center[0]; const by = b[1] - center[1]; const bz = b[2] - center[2];
    const dx = d[0] - center[0]; const dy = d[1] - center[1]; const dz = d[2] - center[2];
    const v = Math.abs(ax * (by * dz - bz * dy) - ay * (bx * dz - bz * dx) + az * (bx * dy - by * dx)) / 6;
    if (v < min) min = v;
  }
  return Number.isFinite(min) ? Number(min.toFixed(12)) : 0;
}

/** Negative-volume count: inverted faces relative to the enclosed volume. */
export function negativeVolumeCount(mesh) {
  const volume = signedVolume(mesh);
  if (volume < 0) return 1; // globally inverted solid
  return invertedFaceCount(mesh) > 0 ? 1 : 0;
}

/** Full mesh-quality report (the values that go into the contract C receipt). */
export function meshQualityReport(mesh) {
  return {
    receiptVersion: MESH_QUALITY_RECEIPT_VERSION,
    triangleCount: mesh.faces.length,
    vertexCount: mesh.vertices.length,
    watertight: boundaryEdges(mesh).length === 0 && nonManifoldEdges(mesh).length === 0,
    boundaryEdgeCount: boundaryEdges(mesh).length,
    nonManifoldEdgeCount: nonManifoldEdges(mesh).length,
    componentCount: countComponents(mesh),
    negativeVolumeCount: negativeVolumeCount(mesh),
    maxNonOrthogonalityDeg: Number(maxNonOrthogonalityDeg(mesh).toFixed(6)),
    maxSkewness: Number(maxSkewness(mesh).toFixed(9)),
    minVolumeMm3: minTriangleVolumeMm3(mesh)
  };
}

/**
 * Apply the contract C gate to a report. The negative-volume hard gate is
 * absolute; the other metrics are thresholded and may return the case for
 * another cleaning iteration.
 */
export function evaluateMeshQuality(report, thresholds = MESH_QUALITY_THRESHOLDS) {
  const failures = [];
  if (report.negativeVolumeCount > thresholds.maxNegativeVolumeCount) {
    failures.push({ metric: "negativeVolumeCount", value: report.negativeVolumeCount, limit: thresholds.maxNegativeVolumeCount, hard: true });
  }
  if (!report.watertight) failures.push({ metric: "watertight", value: report.watertight, limit: true, hard: false });
  if (report.nonManifoldEdgeCount > 0) failures.push({ metric: "nonManifoldEdgeCount", value: report.nonManifoldEdgeCount, limit: 0, hard: false });
  if (report.maxNonOrthogonalityDeg > thresholds.maxNonOrthogonalityDeg) {
    failures.push({ metric: "maxNonOrthogonalityDeg", value: report.maxNonOrthogonalityDeg, limit: thresholds.maxNonOrthogonalityDeg, hard: false });
  }
  if (report.maxSkewness > thresholds.maxSkewness) {
    failures.push({ metric: "maxSkewness", value: report.maxSkewness, limit: thresholds.maxSkewness, hard: false });
  }
  if (report.minVolumeMm3 < thresholds.minVolumeMm3) {
    failures.push({ metric: "minVolumeMm3", value: report.minVolumeMm3, limit: thresholds.minVolumeMm3, hard: false });
  }
  return {
    receiptVersion: MESH_QUALITY_RECEIPT_VERSION,
    pass: failures.length === 0,
    failures,
    hardFailure: failures.some((f) => f.hard),
    manualIntervention: false
  };
}

export { centroid };
