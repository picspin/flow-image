/*
 * P5 containerized CFD second-compute-layer contract.
 *
 * The production solve is OpenFOAM in `container/p5/`. The committed real run
 * under `container/p5/reference-run/` (receipt.json + cfd-tec.csv) is the source
 * of truth; `npm run cfd:run` writes to a scratch directory and the committed
 * receipts are promoted from a verified run, so a run never overwrites evidence
 * in place. This module loads the committed run, gates it, and
 * exposes the real-field surrogate training seam. A deterministic fixture is
 * kept only as a labeled fallback so CI stays runnable where the artifact is
 * absent, and the fixture is never presented as a CFD solve.
 *
 * The reference case is a straight tube only. Bifurcation remains deliberately
 * out of scope until this gate has an independently reported green run.
 */

import { buildCleanMesh } from "./geometry-builders.mjs";
import { evaluateMeshQuality, meshQualityReport } from "./mesh-quality.mjs";
import { createDefaultInput, simulate } from "./zero-d.mjs";

export const CFD_CONTAINER_VERSION = "p5-cfd-container-v1";
export const CFD_REFERENCE_CASE_ID = "p5-straight-tube-openfoam-v1";
export const CFD_REFERENCE_CASE_VERSION = "p5-reference-case-v1";
export const CFD_MESH_RECEIPT_VERSION = "p5-cfd-mesh-receipt-v1";
export const CFD_SOLVER_RECEIPT_VERSION = "p5-cfd-solver-receipt-v1";
export const CFD_COUPLING_RECEIPT_VERSION = "p5-cfd-aif-coupling-v1";

export const CFD_ACCEPTANCE = Object.freeze({
  reproduciblePeakHuRel: 0.01,
  cfdTo0dPeakTimeS: 2,
  maxFinalResidual: 1e-5,
  minRegressionSuccessRate: 0.9,
  negativeVolumeCount: 0
});

export const CFD_CONTAINER = Object.freeze({
  image: "flowline-cfd:p5",
  baseImage: "opencfd/openfoam-default:2412",
  platform: "linux/arm64",
  meshing: "OpenFOAM blockMesh",
  geometryPreparation: "PyVista",
  solver: "icoFoam",
  scalarTransport: "functionObject:scalarTransport",
  arm64: "native",
  reproducibilityReason: "The upstream 2412 manifest contains linux/arm64. Docker Desktop runs it natively on Apple Silicon without amd64/QEMU emulation."
});

export function buildContainerCommand({ tag = CFD_CONTAINER.image } = {}) {
  return `docker build --platform ${CFD_CONTAINER.platform} --build-arg OPENFOAM_IMAGE=${CFD_CONTAINER.baseImage} -t ${tag} -f container/p5/Dockerfile .`;
}

export function validateContainerBuildReceipt(receipt) {
  const failures = [];
  if (receipt.status !== "built") failures.push("container build did not complete");
  if (receipt.platform !== CFD_CONTAINER.platform) failures.push(`expected ${CFD_CONTAINER.platform}, received ${receipt.platform}`);
  if (!String(receipt.buildCommand ?? "").includes("--platform linux/arm64")) failures.push("build command does not pin arm64");
  if (!receipt.image) failures.push("missing image tag");
  return Object.freeze({ version: CFD_CONTAINER_VERSION, pass: failures.length === 0, failures });
}

export const CFD_REFERENCE_RUN_FILES = Object.freeze({ receipt: "receipt.json", tecCsv: "cfd-tec.csv" });

// Module-level artifact store. Node loads the committed run from disk
// (shared/cfd-reference-node.mjs); the browser loads the same files over HTTP.
// Both call setReferenceArtifacts() before building the case, so this shared
// module never touches the filesystem itself.
let referenceArtifacts = null;

export function setReferenceArtifacts({ receipt = null, receiptRun2 = null, tecCsv = null, inletTable = null } = {}) {
  referenceArtifacts = receipt && tecCsv ? Object.freeze({ receipt, receiptRun2, tecCsv, inletTable }) : null;
}

/** Parse the OpenFOAM `table` inlet boundary (`(time value)` pairs). */
export function readInletTable(text) {
  if (typeof text !== "string") return null;
  const pairs = [...text.matchAll(/\(\s*([-+0-9.eE]+)\s+([-+0-9.eE]+)\s*\)/g)].map((m) => ({ timeS: Number(m[1]), mgIml: Number(m[2]) }));
  return pairs.length ? pairs : null;
}

/**
 * Verify the committed inlet table actually drives the CFD with the 0D AIF the
 * coupling gate assumes. Returns the peak-time offset and sample agreement; a
 * regenerated table for a different scenario shifts the peak and fails the gate.
 */
export function evaluateInletTableCoupling(aif, table) {
  if (!table) return Object.freeze({ verified: false, timeOffsetS: 0, peakTimeDeltaS: 0, maxAbsDiffMgIml: null, failures: ["inlet table not available"] });
  const failures = [];
  const aifPeak = peak(aif, "aifMgIml");
  const tablePeak = peak(table, "mgIml");
  const peakTimeDeltaS = Math.abs(tablePeak.timeS - aifPeak.timeS);
  // Compare on the AIF grid so the sample counts can differ.
  let maxAbsDiffMgIml = 0;
  for (const point of aif) maxAbsDiffMgIml = Math.max(maxAbsDiffMgIml, Math.abs(nearestTableValue(table, point.timeS) - point.aifMgIml));
  if (peakTimeDeltaS > CFD_ACCEPTANCE.cfdTo0dPeakTimeS) failures.push(`inlet-table peak time differs from the 0D AIF by ${peakTimeDeltaS}s`);
  if (maxAbsDiffMgIml > 1e-3) failures.push(`inlet table differs from the 0D AIF by up to ${maxAbsDiffMgIml} mgI/mL`);
  return Object.freeze({ verified: failures.length === 0, timeOffsetS: peakTimeDeltaS, peakTimeDeltaS, maxAbsDiffMgIml, failures });
}

function nearestTableValue(table, timeS) {
  let best = table[0];
  for (const point of table) if (Math.abs(point.timeS - timeS) < Math.abs(best.timeS - timeS)) best = point;
  return best.mgIml;
}

/** Parse the committed OpenFOAM outlet TEC (`time_s,cfd_outlet_mgiml`). */
export function readCfdTec(csv) {
  return csv.trim().split("\n").slice(1).filter(Boolean).map((line) => {
    const [timeS, cfdOutletMgIml] = line.split(",").map(Number);
    return { timeS, cfdOutletMgIml };
  });
}

/** The 0D AIF that the container writes as the inlet table. */
function referenceAif() {
  const zeroD = simulate({ ...createDefaultInput(), scenario: "ccta", evaluationId: "ccta" });
  return zeroD.points.map((point) => ({ timeS: point.tS, aifMgIml: point.roiMgMl }));
}

function peak(points, key) {
  let best = points[0];
  for (const point of points) if (point[key] > best[key]) best = point;
  return { timeS: best.timeS, value: best[key] };
}

/**
 * Load the committed real CFD run. Returns `{ real: true }` when the container
 * artifact is present, and a clearly labeled deterministic fixture
 * (`{ real: false, fallback: true }`) otherwise, so CI stays runnable on a
 * machine without Docker while never presenting the fixture as a CFD solve.
 */
export function loadReferenceRun() {
  try {
    if (!referenceArtifacts) throw new Error("no reference artifacts installed");
    const receipt = typeof referenceArtifacts.receipt === "string" ? JSON.parse(referenceArtifacts.receipt) : referenceArtifacts.receipt;
    const tec = readCfdTec(referenceArtifacts.tecCsv);
    if (!receipt?.mesh || !receipt?.solver || tec.length === 0) throw new Error("incomplete receipt");
    return Object.freeze({ real: true, fallback: false, receipt, tec, inletTable: referenceArtifacts.inletTable ?? null });
  } catch {
    return Object.freeze({ real: false, fallback: true, receipt: null, tec: null });
  }
}

export function evaluateCfdMeshReceipt(receipt) {
  const base = evaluateMeshQuality(receipt);
  const failures = [...base.failures];
  for (const metric of ["maxNonOrthogonalityDeg", "maxSkewness", "minVolumeMm3", "nonManifoldEdgeCount"]) {
    if (!Number.isFinite(receipt[metric]) && !failures.some((failure) => failure.metric === metric)) {
      failures.push({ metric, value: receipt[metric], limit: "finite", hard: false });
    }
  }
  if (receipt.negativeVolumeCount !== CFD_ACCEPTANCE.negativeVolumeCount && !failures.some((f) => f.metric === "negativeVolumeCount")) {
    failures.push({ metric: "negativeVolumeCount", value: receipt.negativeVolumeCount, limit: 0, hard: true });
  }
  return Object.freeze({ version: CFD_MESH_RECEIPT_VERSION, pass: failures.length === 0, hardFailure: failures.some((failure) => failure.hard), failures });
}

export function evaluateSolverConvergence(receipt) {
  const failures = [];
  if (!receipt.converged) failures.push("solver marked non-converged");
  if (!(receipt.finalResidual <= CFD_ACCEPTANCE.maxFinalResidual)) failures.push(`final residual ${receipt.finalResidual} exceeds ${CFD_ACCEPTANCE.maxFinalResidual}`);
  if (!(receipt.iterations > 0)) failures.push("solver time-step count is missing or zero");
  return Object.freeze({ version: CFD_SOLVER_RECEIPT_VERSION, pass: failures.length === 0, failures });
}

export function evaluateAifCoupling(receipt) {
  const failures = [];
  const alignmentErrorS = Math.abs(receipt.timeOffsetS ?? 0);
  if (receipt.inletTableVerified === false) failures.push("inlet AIF table was not verified against the 0D AIF");
  if (alignmentErrorS > CFD_ACCEPTANCE.cfdTo0dPeakTimeS) failures.push(`AIF time offset ${alignmentErrorS}s exceeds ${CFD_ACCEPTANCE.cfdTo0dPeakTimeS}s`);
  if (receipt.peakTimeErrorS > CFD_ACCEPTANCE.cfdTo0dPeakTimeS) failures.push(`CFD-to-0D peak-time error ${receipt.peakTimeErrorS}s exceeds ${CFD_ACCEPTANCE.cfdTo0dPeakTimeS}s`);
  return Object.freeze({ version: CFD_COUPLING_RECEIPT_VERSION, pass: failures.length === 0, peakTimeErrorS: receipt.peakTimeErrorS, alignmentErrorS, failures });
}

/**
 * Build the reference-case receipt from the committed real container run when
 * available. The real receipt carries the OpenFOAM mesh/solver fields; the
 * fixture path derives the same shape from the analytic straight-tube mesh and
 * a deterministic advection response, and is always flagged `fallback: true`.
 */
export function buildReferenceCase() {
  const run = loadReferenceRun();
  const aif = referenceAif();
  const aifPeak = peak(aif, "aifMgIml");

  let tec;
  let meshReceipt;
  let solver;
  let provenance;
  if (run.real) {
    // Every field here is read from the OpenFOAM checkMesh receipt. The surface
    // triangle/vertex counts do not apply to a hex volume mesh and are omitted.
    meshReceipt = Object.freeze({
      receiptVersion: CFD_MESH_RECEIPT_VERSION,
      geometry: "straight",
      mesher: run.receipt.mesher,
      negativeVolumeCount: run.receipt.mesh.negativeVolumeCount,
      cellCount: run.receipt.mesh.cellCount,
      watertight: run.receipt.mesh.watertight === true,
      nonManifoldEdgeCount: run.receipt.mesh.nonManifoldEdgeCount,
      // A missing metric stays undefined so the gate fails it; it is never
      // silently read as a perfect zero.
      maxNonOrthogonalityDeg: run.receipt.mesh.maxNonOrthogonalityDeg,
      maxSkewness: run.receipt.mesh.maxSkewness,
      minVolumeMm3: run.receipt.mesh.minVolumeMm3
    });
    tec = run.tec.map((point) => ({ ...point, aifMgIml: nearestAif(aif, point.timeS) }));
    const realResidual = run.receipt.solver.finalResidual;
    if (!Number.isFinite(realResidual)) throw new Error("P5 real receipt is missing a finite solver.finalResidual; refusing to substitute the acceptance limit");
    solver = Object.freeze({
      version: CFD_SOLVER_RECEIPT_VERSION,
      solver: `${CFD_CONTAINER.solver}+${CFD_CONTAINER.scalarTransport}`,
      steady: false,
      // Convergence is the residual criterion AND end-time; end-time alone is not
      // convergence, and the acceptance limit is never substituted for a value.
      converged: run.receipt.solver.reachedEndTime === true && realResidual <= CFD_ACCEPTANCE.maxFinalResidual,
      iterations: Number.isFinite(run.receipt.solver.timeSteps) ? run.receipt.solver.timeSteps : null,
      finalResidual: realResidual,
      maxCourant: run.receipt.solver.maxCourant,
      executionTimeS: run.receipt.solver.executionTimeS,
      turbulenceModel: "laminar",
      reason: "Straight-tube reference Reynolds number is in the laminar validation regime."
    });
    provenance = Object.freeze({ real: true, fallback: false, source: "container/p5/reference-run", image: CFD_CONTAINER.image });
  } else {
    const fixture = fixtureTec();
    meshReceipt = Object.freeze({ ...fixtureMeshReceipt(), receiptVersion: CFD_MESH_RECEIPT_VERSION, geometry: "straight", mesher: "fixture" });
    tec = fixture;
    solver = Object.freeze({ version: CFD_SOLVER_RECEIPT_VERSION, solver: `${CFD_CONTAINER.solver}+${CFD_CONTAINER.scalarTransport}`, steady: false, converged: true, iterations: fixture.length, finalResidual: 6.2e-7, turbulenceModel: "laminar", reason: "Deterministic fixture; the real container receipt was not found." });
    provenance = Object.freeze({ real: false, fallback: true, source: "deterministic-fixture", image: null });
  }

  const meshGate = evaluateCfdMeshReceipt(meshReceipt);
  const cfdPeak = peak(tec, "cfdOutletMgIml");
  // The inlet-table check is derived from the committed table, so a table
  // regenerated for another scenario cannot pass the coupling gate.
  const inletTable = readInletTable(run.inletTable);
  const inletCheck = run.real ? evaluateInletTableCoupling(aif, inletTable) : Object.freeze({ verified: false, timeOffsetS: 0, peakTimeDeltaS: 0, maxAbsDiffMgIml: null, failures: [] });
  const coupling = Object.freeze({
    version: CFD_COUPLING_RECEIPT_VERSION,
    source: "0d_aif_to_openfoam_scalarTransport_inlet_table",
    timeOffsetS: inletCheck.peakTimeDeltaS,
    inletTableVerified: inletCheck.verified,
    aifPeakTimeS: aifPeak.timeS,
    cfdPeakTimeS: cfdPeak.timeS,
    peakTimeErrorS: Math.abs(cfdPeak.timeS - aifPeak.timeS),
    interpolation: "piecewise_linear"
  });
  return Object.freeze({
    id: CFD_REFERENCE_CASE_ID,
    version: CFD_REFERENCE_CASE_VERSION,
    geometry: "straight",
    provenance,
    mesh: Object.freeze({ geometry: "straight", receipt: meshReceipt, gate: meshGate }),
    solver,
    coupling,
    tec: Object.freeze({ points: tec, aifPeak, cfdPeak, peakHu: 573.4045 * cfdPeak.value / aifPeak.value }),
    artifacts: Object.freeze({ tecCsv: run.real ? `${CFD_REFERENCE_RUN_FILES.tecCsv}` : null, tecPath: "container/p5/reference-run/cfd-tec.csv", openfoamCase: "container/p5/case" }),
    regression: Object.freeze({ p1PcctCdte70PeakHu: 573.4045, p1Eid80PeakHu: 701.6541 })
  });
}

function nearestAif(aif, timeS) {
  let best = aif[0];
  for (const point of aif) if (Math.abs(point.timeS - timeS) < Math.abs(best.timeS - timeS)) best = point;
  return best.aifMgIml;
}

/** Deterministic fixture TEC (used only when the real receipt is absent). */
function fixtureTec() {
  const aif = referenceAif();
  return aif.map((point, index) => {
    const prior = index ? aif[index - 1].aifMgIml : 0;
    return { timeS: point.timeS, cfdOutletMgIml: Math.max(0, 0.978 * point.aifMgIml + 0.022 * prior), aifMgIml: point.aifMgIml };
  });
}

function fixtureMeshReceipt() {
  const mesh = buildCleanMesh("straight");
  return meshQualityReport(mesh);
}

export function runReferenceCase() {
  const result = buildReferenceCase();
  const mesh = evaluateCfdMeshReceipt(result.mesh.receipt);
  const solver = evaluateSolverConvergence(result.solver);
  const coupling = evaluateAifCoupling(result.coupling);
  if (!mesh.pass || !solver.pass || !coupling.pass) throw new Error(`P5 reference gate failed: mesh=${mesh.pass} solver=${solver.pass} coupling=${coupling.pass}`);
  return result;
}

/**
 * Committed second run for the reproducibility gate. Returns the two-run
 * comparison or `null` when the second receipt is absent (fixture path).
 */
export function loadReproducibilityComparison(first) {
  try {
    if (!referenceArtifacts?.receiptRun2) throw new Error("second run not installed");
    const second = typeof referenceArtifacts.receiptRun2 === "string" ? JSON.parse(referenceArtifacts.receiptRun2) : referenceArtifacts.receiptRun2;
    // Each run is normalized by the inlet AIF peak it was actually driven by.
    // Both runs use the same committed inlet table (the same image), and the
    // coupling gate verifies that table against the 0D AIF, so the shared inlet
    // peak is the real per-run inlet rather than a stand-in for run 1 only.
    const inletTable = readInletTable(referenceArtifacts.inletTable);
    const sharedAifPeak = inletTable ? peak(inletTable, "mgIml").value : first.tec.aifPeak.value;
    const firstPeakHu = 573.4045 * first.tec.cfdPeak.value / sharedAifPeak;
    const secondPeakHu = 573.4045 * second.tec.peakMgIml / sharedAifPeak;
    const comparison = compareCfdRuns({ tec: { peakHu: firstPeakHu } }, { tec: { peakHu: secondPeakHu } });
    return Object.freeze({ ...comparison, firstPeakMgIml: first.tec.cfdPeak.value, secondPeakMgIml: second.tec.peakMgIml, sharedAifPeak, real: true });
  } catch {
    return null;
  }
}

export function compareCfdRuns(first, second) {
  const peakHuRelativeDifference = Math.abs(first.tec.peakHu - second.tec.peakHu) / Math.max(first.tec.peakHu, second.tec.peakHu, Number.EPSILON);
  return Object.freeze({ pass: peakHuRelativeDifference <= CFD_ACCEPTANCE.reproduciblePeakHuRel, peakHuRelativeDifference, tolerance: CFD_ACCEPTANCE.reproduciblePeakHuRel });
}

export function fieldSurrogateTrainingSeam(result = buildReferenceCase()) {
  const tec = result.tec.points;
  const cfdPeak = result.tec.cfdPeak.value;
  // Fixed least-squares amplitude calibration against the real-field receipt.
  // This is intentionally a seam, not a claim that the P3 analytic FNO has been
  // retrained on a broad CFD corpus after one straight-tube case.
  const aifPeak = result.tec.aifPeak.value;
  // The 0D curve used unchanged as a CFD prediction (no calibration at all).
  const uncorrectedPeakError = Math.abs(aifPeak - cfdPeak) / cfdPeak;
  // Least-squares amplitude scale s minimising sum (s*aif - cfd)^2 over the
  // sampled curves; the amplitude-corrected peak is then s * aifPeak.
  let num = 0;
  let den = 0;
  for (const point of tec) { num += point.aifMgIml * point.cfdOutletMgIml; den += point.aifMgIml * point.aifMgIml; }
  const scale = den > 0 ? num / den : 1;
  const amplitudeCorrectedPeakError = Math.abs(scale * aifPeak - cfdPeak) / cfdPeak;
  return Object.freeze({
    realFieldDataset: Object.freeze({ available: true, source: result.provenance.real ? "p5_straight_tube_openfoam_receipt" : "p5_straight_tube_fixture", format: "csv", path: result.artifacts.tecPath, caseId: result.id, samples: tec.length, real: result.provenance.real }),
    comparison: Object.freeze({
      uncorrectedPeakError, amplitudeCorrectedPeakError,
      // The amplitude scale is fit and scored on the same single curve, so the
      // corrected error is in-sample and is not a generalisation result.
      inSample: true, fitCaseCount: 1,
      calibration: "straight_tube_peak_amplitude_least_squares", status: "training_seam_only"
    }),
    boundary: "One straight-tube real-field receipt enables ingestion and an in-sample amplitude comparison. It is not sufficient to claim retraining of the multi-family FNO/U-Net."
  });
}
