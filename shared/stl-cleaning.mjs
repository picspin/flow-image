/*
 * P2 STL cleaning pipeline.
 *
 * A deterministic surface-repair pipeline whose product carries a contract C
 * mesh-quality receipt. Steps (each independently runnable and regression-tested):
 *
 *   1. remove_duplicate_faces   — drop repeated vertex sets
 *   2. remove_degenerate_faces  — drop zero-area / repeated-index triangles
 *   3. remove_non_manifold      — drop fin faces on >2-face edges
 *   4. remove_small_components  — drop stray floating fragments
 *   5. orient_consistently      — BFS winding unification
 *   6. cap_boundary_loops       — planar hole repair
 *   7. add_straight_extension   — inlet/outlet extension stubs
 *   8. smooth_surface           — Laplacian smoothing (boundary held)
 *
 * Then the mesh-quality gate runs; on a non-hard failure the surface steps are
 * re-run up to `maxIterations`; past the cap the case is flagged for manual
 * intervention.
 *
 * Scope: this is the deterministic surface stage. PyVista repair / VMTK
 * centerline / snappyHexMesh remain the containerized second layer.
 */

import {
  indexMesh, cloneMesh, removeDegenerateFaces, removeDuplicateFaces, removeNonManifoldFaces,
  removeSmallComponents, orientConsistently, capBoundaryLoops, addStraightExtension,
  laplacianSmooth, surfaceQualityReport, boundaryEdges, signedVolume
} from "./stl-io.mjs";
import { evaluateMeshQuality, meshQualityReport } from "./mesh-quality.mjs";

export const CLEANING_STEPS = Object.freeze([
  "remove_duplicate_faces",
  "remove_degenerate_faces",
  "orient_consistently",
  "remove_non_manifold",
  "remove_small_components",
  "cap_boundary_loops",
  "orient_after_cap",
  "add_straight_extension",
  "smooth_surface"
]);

/**
 * Run the surface repair steps once. Returns the repaired mesh and a per-step
 * change count. Idempotent on an already-clean mesh: every step reports 0.
 */
export function cleanStl(meshInput, { repair = true, smoothingIterations = 1, extensionMm = 0, minComponentFaces = 12 } = {}) {
  const before = surfaceQualityReport(meshInput);
  let mesh = cloneMesh(meshInput);
  const steps = [];
  const record = (name, change) => steps.push({ name, change });

  if (!repair) {
    return { mesh, steps: CLEANING_STEPS.map((name) => ({ name, change: 0 })), before, after: surfaceQualityReport(mesh), receipt: null };
  }

  const dup = removeDuplicateFaces(mesh); mesh = dup.mesh; record("remove_duplicate_faces", dup.removed);
  const deg = removeDegenerateFaces(mesh); mesh = deg.mesh; record("remove_degenerate_faces", deg.removed);
  const orient = orientConsistently(mesh); mesh = orient.mesh; record("orient_consistently", orient.flips);
  const nm = removeNonManifoldFaces(mesh); mesh = nm.mesh; record("remove_non_manifold", nm.removed);
  const small = removeSmallComponents(mesh, { minFaces: minComponentFaces }); mesh = small.mesh; record("remove_small_components", small.removed);
  const cap = capBoundaryLoops(mesh); mesh = cap.mesh; record("cap_boundary_loops", cap.capped);
  const orient2 = orientConsistently(mesh); mesh = orient2.mesh; record("orient_after_cap", orient2.flips);
  if (extensionMm > 0) { const ext = addStraightExtension(mesh, { lengthMm: extensionMm }); mesh = ext.mesh; record("add_straight_extension", ext.extended); }
  else record("add_straight_extension", 0);
  const smooth = laplacianSmooth(mesh, { iterations: smoothingIterations, lambda: 0.5 }); mesh = smooth.mesh; record("smooth_surface", smoothingIterations);

  return { mesh, steps, before, after: surfaceQualityReport(mesh), receipt: null };
}

/**
 * Full pipeline with the mesh-quality gate and bounded iteration. Each iteration
 * runs the surface steps and re-evaluates contract C; a non-hard failure loops,
 * a hard failure (negative volume) fails immediately. A boundary larger than
 * `maxBoundaryEdges` is treated as too large to auto-repair and is flagged for
 * manual intervention rather than silently capped.
 */
export function runCleaningPipeline(meshInput, { maxIterations = 3, maxBoundaryEdges = Infinity, minComponentFaces = 12, extensionMm = 0 } = {}) {
  let mesh = cloneMesh(meshInput);
  const history = [];
  let iterations = 0;
  let report = meshQualityReport(mesh);
  let gate = evaluateMeshQuality(report);
  let manualIntervention = false;

  // An opening too large for the automatic cap/extension stage is escalated.
  if (report.boundaryEdgeCount > maxBoundaryEdges) {
    manualIntervention = true;
  }

  while (!manualIntervention && iterations < maxIterations && !gate.pass) {
    iterations += 1;
    const pass = cleanStl(mesh, { repair: true, minComponentFaces, extensionMm });
    mesh = pass.mesh;
    history.push({ iteration: iterations, steps: pass.steps });
    report = meshQualityReport(mesh);
    gate = evaluateMeshQuality(report);
  }

  if (!gate.pass && iterations >= maxIterations) manualIntervention = true;

  const receipt = {
    ...report,
    pass: gate.pass,
    failures: gate.failures,
    iterations,
    manualIntervention,
    history
  };
  return { mesh, steps: history.at(-1)?.steps ?? CLEANING_STEPS.map((name) => ({ name, change: 0 })), iterations, receipt, report, gate };
}

export { signedVolume, boundaryEdges };
