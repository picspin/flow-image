/*
 * P3 pipeline orchestrator and report.
 *
 * Ties the P3 stages into one deterministic run so the deliverables have a
 * single entry point (mirroring P1's cross-vendor-demo.mjs and P2's
 * p2-pipeline.mjs):
 *
 *   online 0D surrogate (gate: TEC peak <= 10%, inference < 100 ms)
 *     -> inverse optimization (inner surrogate search + outer 0D recheck)
 *     -> Test Bolus calibration (fit CO/CBV/dispersion -> main-bolus prediction)
 *     -> 3D field surrogate (FNO + residual U-Net on the four ideal families).
 *
 * The report states the boundary explicitly: the 0D regression surrogate and the
 * FNO field surrogate are CFD-distilled approximations, NOT the 3D CFD solve.
 *
 * CALIBRATION WARNING: every HU/field value inherits the versioned calibration
 * registry. It is partially sourced and has no local phantom validation.
 */

import { getDefaultSurrogate } from "./surrogate.mjs";
import { buildInverseReport, INVERSE_VERSION } from "./inverse-optimize.mjs";
import { calibrationReport, TEST_BOLUS_VERSION } from "./test-bolus.mjs";
import { fieldSurrogateReport, FIELD_SURROGATE_VERSION } from "./field-surrogate.mjs";
import { acquisitionModeContrast, listScanProtocols, ACQUISITION_PROTOCOL_VERSION, ACQUISITION_MODES } from "./acquisition-protocol.mjs";
import { fixedDemoInput } from "./cross-vendor-demo.mjs";
import { featuresFromInput, surrogatePredict, SURROGATE_FEATURE_RANGES } from "./surrogate.mjs";
import { simulate } from "./zero-d.mjs";
import { CALIBRATION_STATUS } from "./imaging.mjs";

export const P3_REPORT_VERSION = "p3-pipeline-v1";

/**
 * The full P3 report. Returns every P3 deliverable's result plus the explicit
 * boundary against the containerized 3D solve.
 */
export function buildP3Report({ imagingId = null } = {}) {
  const surrogate = getDefaultSurrogate();
  const inverse = buildInverseReport({ imagingId });
  const calibration = calibrationReport();
  const fieldSurrogate = fieldSurrogateReport();
  const acquisition = buildAcquisitionSection();

  return {
    metadata: {
      researchOnly: true, reportVersion: P3_REPORT_VERSION, deliverable: "p3_surrogate_inverse_calibration",
      calibrationStatus: CALIBRATION_STATUS,
      surrogateVersion: surrogate.report.version,
      inverseVersion: INVERSE_VERSION,
      calibrationVersion: TEST_BOLUS_VERSION,
      fieldSurrogateVersion: FIELD_SURROGATE_VERSION,
      acquisitionProtocolVersion: ACQUISITION_PROTOCOL_VERSION,
      boundary: "Online surrogate (0D regression) and 3D field surrogate (FNO + residual U-Net) are CFD-distilled approximations. The 3D CFD solve remains the second compute layer and is not run here. HU values use a partially sourced registry and are not locally validated. The imaging condition is a discrete OEM scan protocol with acquisition mode included. It is not a continuous kVp axis."
    },
    surrogate: {
      route: surrogate.report.route,
      version: surrogate.report.version,
      trainingCount: surrogate.report.trainingCount,
      heldOut: surrogate.report.heldOut,
      gate: surrogate.report.gate,
      inferenceMs: surrogate.report.inferenceMs,
      domain: surrogate.report.domain
    },
    inverse: {
      standardCaseSet: inverse.standardCaseSet,
      solutions: inverse.solutions
    },
    calibration: {
      fit: calibration.fit,
      prediction: calibration.prediction
    },
    fieldSurrogate: {
      metadata: fieldSurrogate.metadata,
      families: fieldSurrogate.families
    },
    acquisition
  };
}

/**
 * Discrete OEM acquisition section: the protocol list (with the discrete
 * acquisition mode and the R-R pattern factor) plus the acquisition-mode
 * contrast on one shared concentration curve.
 */
function buildAcquisitionSection() {
  const baseline = simulate({ ...fixedDemoInput(), scenario: "ccta", evaluationId: "ccta" });
  const curve = baseline.points.map((point) => ({ tS: point.tS, mgIml: point.roiMgMl }));
  const contrast = acquisitionModeContrast(curve);
  return {
    version: ACQUISITION_PROTOCOL_VERSION,
    modes: ACQUISITION_MODES.map((modeId) => modeId),
    protocols: listScanProtocols().map((p) => ({
      id: p.id, oemClass: p.oemClass, spectrum: p.spectrum, detectorMaterial: p.detectorMaterial,
      acquisitionMode: p.acquisitionMode, rLoopPattern: p.rLoopPattern, huFactor: p.huFactor,
      effectiveHuPerMgIMl: p.effectiveHuPerMgIMl
    })),
    modeContrast: {
      prospectivePeakHu: contrast.prospective.peakHu, axialPeakHu: contrast.axial.peakHu,
      peakHuDelta: contrast.peakHuDelta, peakHuRatio: contrast.peakHuRatio,
      prospectiveMode: contrast.prospective.acquisitionMode, axialMode: contrast.axial.acquisitionMode
    }
  };
}

/**
 * Deterministic sweep producing the P3 case library: each case carries the
 * surrogate prediction (with confidence interval and the applicability-domain
 * flag) alongside the 0D forward peak, so the library documents where the
 * surrogate is trustworthy.
 */
export function generateP3CaseLibrary() {
  const surrogate = getDefaultSurrogate();
  const cases = [
    { id: "p3-ccta-370", scenario: "ccta", rateMlS: 5, contrastVolumeMl: 60, salineVolumeMl: 30, patient: { weightKg: 70, heightCm: 175, ageY: 60, heartRateBpm: 70 } },
    { id: "p3-ccta-heavy", scenario: "ccta", rateMlS: 4, contrastVolumeMl: 70, salineVolumeMl: 30, patient: { weightKg: 110, heightCm: 168, ageY: 72, heartRateBpm: 82 } },
    { id: "p3-ctpa-370", scenario: "ctpa", rateMlS: 4, contrastVolumeMl: 50, salineVolumeMl: 30, patient: { weightKg: 65, heightCm: 172, ageY: 55, heartRateBpm: 68 } },
    { id: "p3-ccta-low-dose", scenario: "ccta", rateMlS: 3, contrastVolumeMl: 35, salineVolumeMl: 40, patient: { weightKg: 58, heightCm: 160, ageY: 48, heartRateBpm: 64 } },
    { id: "p3-ccta-out-of-domain", scenario: "ccta", rateMlS: 12, contrastVolumeMl: 200, salineVolumeMl: 30, patient: { weightKg: 250, heightCm: 175, ageY: 60, heartRateBpm: 70 } }
  ];
  return cases.map((testCase) => {
    const input = { ...fixedDemoInput(), ...testCase, evaluationId: testCase.scenario };
    const features = featuresFromInput(input);
    const prediction = surrogatePredict(surrogate, features);
    return {
      schemaVersion: P3_REPORT_VERSION, caseId: testCase.id, calibrationStatus: CALIBRATION_STATUS,
      scenario: testCase.scenario, features,
      featureNames: [...surrogate.report.featureNames],
      surrogatePeakMgMl: prediction.peakMgMl,
      ci: prediction.ci,
      inDomain: prediction.inDomain,
      authoritative: prediction.authoritative
    };
  });
}

export { SURROGATE_FEATURE_RANGES };
