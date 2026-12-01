/*
 * P2 pipeline orchestrator and report.
 *
 * Ties the P2 stages into one deterministic run so the deliverables have a
 * single entry point (mirroring P1's cross-vendor-demo.mjs):
 *
 *   BodyDonor import -> STL cleaning (contract C receipt) -> variable-property
 *   local transport -> pulsatile steady-vs-pulsatile differential -> FDA-nozzle
 *   anchor.
 *
 * This is the deterministic, testable P2 spine. The containerized 3D CFD solve
 * (PyVista/VMTK/snappyHexMesh/OpenFOAM) is the second compute layer and is NOT
 * run here; the report states that boundary explicitly.
 *
 * CALIBRATION WARNING: any HU surfaced by this pipeline inherits the illustrative
 * placeholder calibration from the imaging registry. Not validated.
 */

import { buildCleanMesh, buildDirtyRegressionSet } from "./geometry-builders.mjs";
import { runCleaningPipeline } from "./stl-cleaning.mjs";
import { variablePropertyTransport, MIXTURE_SPECIES, gravityStratification } from "./variable-property.mjs";
import { compareSteadyVsPulsatile, PULSATILE_WAVEFORM_VERSION } from "./pulsatile.mjs";
import { nozzleAnchorReport, FDA_NOZZLE_REFERENCE } from "./nozzle-anchor.mjs";
import { parseBodyDonorImport, BODYDONOR_CONTRACT_VERSION } from "./bodydonor-contract.mjs";
import { surfaceQualityReport, serializeStlAscii } from "./stl-io.mjs";
import { createDefaultInput, simulate } from "./zero-d.mjs";
import { CALIBRATION_STATUS } from "./imaging.mjs";
import { fixedDemoInput } from "./cross-vendor-demo.mjs";

export const P2_REPORT_VERSION = "p2-pipeline-v1";

/**
 * Clean one geometry (by name or an explicit mesh) and return the contract C
 * receipt. `meshInput` may be a built-in geometry name or an indexed mesh.
 */
export function cleanGeometry(meshInput, { maxIterations = 3, maxBoundaryEdges = Infinity } = {}) {
  const mesh = typeof meshInput === "string" ? buildCleanMesh(meshInput) : meshInput;
  const result = runCleaningPipeline(mesh, { maxIterations, maxBoundaryEdges });
  return { geometry: typeof meshInput === "string" ? meshInput : "custom", mesh: result.mesh, receipt: result.receipt };
}

/** Run the dirty-STL regression set and summarize the auto-repair success rate. */
export function runRegressionSet({ maxIterations = 3 } = {}) {
  const cases = buildDirtyRegressionSet();
  const results = cases.map((testCase) => {
    const cleaned = cleanGeometry(testCase.mesh, { maxIterations });
    const report = surfaceQualityReport(cleaned.mesh);
    const success = report.watertight && report.nonManifoldEdgeCount === 0 && report.degenerateFaceCount === 0 && report.invertedFaceCount === 0 && report.componentCount === 1;
    return { id: testCase.id, defect: testCase.defect, success, negativeVolumeCount: cleaned.receipt.negativeVolumeCount, report };
  });
  const successes = results.filter((r) => r.success).length;
  return {
    caseCount: results.length,
    successes,
    successRate: results.length ? successes / results.length : 0,
    negativeVolumeTotal: results.reduce((sum, r) => sum + r.negativeVolumeCount, 0),
    cases: results
  };
}

/**
 * The full P2 report. `geometry` defaults to the ideal aneurysm (the
 * stratification acceptance case). Returns every P2 deliverable's result plus the
 * explicit boundary against the containerized 3D solve.
 */
export function buildP2Report({ geometry = "aneurysm", input = fixedDemoInput(), nozzleMesh = null } = {}) {
  // 1. BodyDonor import contract round-trip on a serialized STL.
  const stlText = serializeStlAscii(buildCleanMesh(geometry), geometry);
  const importResult = parseBodyDonorImport({
    stlText,
    metadata: { vesselBed: "aorta", segmentationSource: "BodyDonor", units: "mm", patientPseudonym: "anon-p2-demo" }
  });

  // 2. STL cleaning + contract C receipt for the chosen geometry.
  const cleaning = cleanGeometry(geometry);
  const regression = runRegressionSet();

  // 3. Variable-property transport vs the passive baseline on the 0D AIF.
  const baseline = simulate({ ...input, scenario: input.scenario ?? "ccta", evaluationId: input.evaluationId ?? "ccta" });
  const aif = baseline.points.map((point) => ({ tS: point.tS, mgIml: point.roiMgMl }));
  const passive = variablePropertyTransport({ aif, geometry, species: MIXTURE_SPECIES.passive });
  const variable = variablePropertyTransport({ aif, geometry, species: MIXTURE_SPECIES.variable_property });

  // 4. Gravitational stratification demo (the aneurysm acceptance case).
  const stratification = gravityStratification({ iodineTopMgMl: 0.8, iodineBottomMgMl: 6.5, gapMm: 16, densityTopKgM3: 1025, densityBottomKgM3: 1120, geometryId: geometry });

  // 5. Pulsatile steady-vs-pulsatile differential.
  const pulsatile = compareSteadyVsPulsatile({ ...input, scenario: "ccta", evaluationId: "ccta" });

  // 6. FDA-nozzle public-benchmark anchor.
  const nozzle = nozzleAnchorReport({ mesh: nozzleMesh ?? buildCleanMesh("nozzle") });

  return {
    metadata: {
      researchOnly: true, reportVersion: P2_REPORT_VERSION, deliverable: "p2_stl_cleaning_variable_property_pulsatile",
      calibrationStatus: CALIBRATION_STATUS,
      bodydonorContractVersion: BODYDONOR_CONTRACT_VERSION,
      waveformVersion: PULSATILE_WAVEFORM_VERSION,
      nozzleReference: FDA_NOZZLE_REFERENCE.id,
      boundary: "Deterministic surface/0D spine only. The containerized 3D CFD solve (PyVista/VMTK/snappyHexMesh/OpenFOAM) is the second compute layer and is not run here."
    },
    bodydonor: { ok: importResult.ok, receipt: importResult.receipt },
    cleaning: { geometry, receipt: cleaning.receipt },
    regression: {
      caseCount: regression.caseCount, successes: regression.successes, successRate: regression.successRate,
      negativeVolumeTotal: regression.negativeVolumeTotal,
      cases: regression.cases.map((c) => ({ id: c.id, defect: c.defect, success: c.success, negativeVolumeCount: c.negativeVolumeCount }))
    },
    variableProperty: {
      passivePeakMgMl: passive.metrics.roiPeakMgMl, variablePeakMgMl: variable.metrics.roiPeakMgMl,
      peakReduction: passive.metrics.roiPeakMgMl > 0 ? 1 - variable.metrics.roiPeakMgMl / passive.metrics.roiPeakMgMl : 0,
      meanViscosityMpaS: variable.metrics.meanViscosityMpaS,
      effectiveDispersionS: variable.metrics.effectiveDispersionS
    },
    stratification,
    pulsatile,
    nozzle
  };
}

/** Deterministic sweep producing the P2 case library (cleaning receipts per geometry). */
export function generateP2CaseLibrary({ geometries = ["straight", "bifurcation", "stenosis_50", "stenosis_75", "aneurysm", "nozzle"] } = {}) {
  return geometries.map((geometry) => {
    const cleaning = cleanGeometry(geometry);
    return {
      schemaVersion: P2_REPORT_VERSION, caseId: `p2-case-${geometry}`, geometry,
      calibrationStatus: CALIBRATION_STATUS,
      receipt: cleaning.receipt,
      surfaceQuality: surfaceQualityReport(cleaning.mesh)
    };
  });
}

export { createDefaultInput, buildCleanMesh };
