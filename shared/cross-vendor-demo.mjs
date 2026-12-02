/*
 * P1 core deliverable: cross-vendor / cross-condition comparison, plus the
 * case-library record schema and a deterministic generator.
 *
 * One fixed protocol and one fixed patient produce ONE concentration curve;
 * that same curve is converted under each imaging condition so the four HU
 * curves (EID 120 kVp, EID 80 kVp, PCCT CdTe 70 keV, PCCT deep-silicon 70 keV)
 * are directly comparable. Any difference between them is attributable to the
 * imaging chain, not to the protocol — that is the point of the demo.
 *
 * CALIBRATION WARNING: the HU curves are produced from ILLUSTRATIVE PLACEHOLDER
 * calibration. They are a research comparison, not a validated HU prediction.
 */

import { createDefaultInput, simulate } from "./zero-d.mjs";
import {
  CALIBRATION_STATUS, CROSS_VENDOR_DEMO_CONDITION_IDS, compareConditions,
  getImagingCondition, patientAttenuationFactor
} from "./imaging.mjs";
import { GEOMETRIES, SPECIES, computeLocalMixing } from "./local-mixing.mjs";

export const CASE_RECORD_SCHEMA_VERSION = "p1-case-v1";

/** Fixed demo protocol + patient. Deliberately constant so the demo is reproducible. */
export function fixedDemoInput(overrides = {}) {
  return {
    ...createDefaultInput(),
    scenario: "ccta", evaluationId: "ccta", imagingId: "eid_wide_detector_120",
    agentId: "ultravist_370", temperatureC: 37, rateMlS: 5,
    contrastVolumeMl: 60, salineVolumeMl: 30,
    patient: { sex: "male", heightCm: 175, weightKg: 70, ageY: 60, heartRateBpm: 70, coSource: "estimated_from_demographics", measuredCoLMin: null, cbvBasis: "LBW" },
    ...overrides
  };
}

/**
 * Build the cross-vendor demo from one protocol + patient.
 * `geometry` (optional) routes the concentration curve through the 0D->3D
 * local-mixing stage; when omitted the 0D aortic-root curve is used directly.
 */
export function buildCrossVendorDemo({ input = fixedDemoInput(), geometry = null } = {}) {
  const baseline = simulate(input);
  const concentrationCurve = baseline.points.map((point) => ({ tS: point.tS, mgIml: point.roiMgMl }));

  let stage = "0d_only";
  let mixed = null;
  let curve = concentrationCurve;
  if (geometry) {
    mixed = computeLocalMixing({ aif: concentrationCurve, geometry });
    curve = mixed.points.map((point) => ({ tS: point.tS, mgIml: point.roiMgMl }));
    stage = "0d_to_3d_local_mixing";
  }

  const imaging = getImagingCondition(input.imagingId);
  const attenuation = patientAttenuationFactor({ weightKg: input.patient.weightKg, detectorType: imaging.detectorType });
  const comparison = compareConditions(curve, CROSS_VENDOR_DEMO_CONDITION_IDS, { attenuation });

  return {
    metadata: {
      researchOnly: true, deliverable: "p1_cross_vendor_comparison", stage,
      calibrationStatus: CALIBRATION_STATUS,
      note: "One concentration curve, four imaging conditions. HU values are illustrative placeholders, not validated."
    },
    protocol: {
      agentId: input.agentId, rateMlS: input.rateMlS, contrastVolumeMl: input.contrastVolumeMl,
      salineVolumeMl: input.salineVolumeMl, catheter: input.catheter.gauge, temperatureC: input.temperatureC
    },
    patient: { ...input.patient },
    concentrationCurve: curve,
    geometry: geometry ? { id: (typeof geometry === "string" ? geometry : geometry.id) } : null,
    attenuation,
    comparison,
    table: comparison.map((entry) => ({
      imagingId: entry.imagingId, label: entry.label, huPerMgIMl: entry.huPerMgIMl,
      peakHu: entry.peakHu, peakTimeS: entry.peakTimeS, cnrProxyAtPeak: entry.cnrProxyAtPeak,
      noisePenalty: entry.noisePenalty, cnrReferenceMin: entry.cnrReferenceMin
    })),
    baselineMetrics: baseline.metrics
  };
}

/**
 * Case-library record schema (design doc P1: input JSON + AIF + TEC + key field
 * snapshots under one schema, retained to feed a future surrogate).
 */
export function validateCaseRecord(record) {
  const errors = [];
  if (record?.schemaVersion !== CASE_RECORD_SCHEMA_VERSION) errors.push("bad schemaVersion");
  if (typeof record?.caseId !== "string" || record.caseId.length === 0) errors.push("missing caseId");
  if (!record?.input?.patient?.coSource) errors.push("missing input.patient.coSource");
  if (!Array.isArray(record?.aif) || record.aif.length === 0) errors.push("missing aif");
  if (!Array.isArray(record?.tec) || record.tec.length === 0) errors.push("missing tec");
  if (!record?.huByCondition || typeof record.huByCondition !== "object") errors.push("missing huByCondition");
  if (record?.calibrationStatus !== CALIBRATION_STATUS) errors.push("calibrationStatus must match the registry summary");
  for (const point of record?.aif ?? []) if (!Number.isFinite(point.tS) || !Number.isFinite(point.mgIml)) { errors.push("bad aif point"); break; }
  return { valid: errors.length === 0, errors };
}

export function buildCaseRecord({ caseId, input, geometry = null }) {
  const demo = buildCrossVendorDemo({ input, geometry });
  const record = {
    schemaVersion: CASE_RECORD_SCHEMA_VERSION, caseId, calibrationStatus: CALIBRATION_STATUS,
    input: {
      patient: demo.patient, protocol: demo.protocol,
      imagingId: input.imagingId, evaluationId: input.evaluationId, geometry: demo.geometry
    },
    aif: demo.concentrationCurve.map((point) => ({ tS: point.tS, mgIml: point.mgIml })),
    tec: demo.concentrationCurve.map((point) => ({ tS: point.tS, mgIml: point.mgIml })),
    huByCondition: Object.fromEntries(demo.comparison.map((entry) => [entry.imagingId, { peakHu: entry.peakHu, peakTimeS: entry.peakTimeS }])),
    metrics: demo.baselineMetrics
  };
  return record;
}

/**
 * Deterministic generator for the first batch of case records. Sweeps protocol,
 * patient, and ideal geometry so the library covers the P1 input space. No
 * randomness: the same call always yields the same records.
 */
export function generateCaseLibrary({ targetCount = 54 } = {}) {
  const geometries = [null, "straight", "bifurcation", "stenosis_50", "stenosis_75", "aneurysm"];
  const rates = [3, 4, 5, 6];
  const weights = [60, 70, 90];
  const records = [];
  let index = 0;
  outer: for (const geometry of geometries) {
    for (const rateMlS of rates) {
      for (const weightKg of weights) {
        const input = fixedDemoInput({ rateMlS, patient: { ...fixedDemoInput().patient, weightKg } });
        records.push(buildCaseRecord({ caseId: `p1-case-${String(index).padStart(3, "0")}`, input, geometry }));
        index += 1;
        if (records.length >= targetCount) break outer;
      }
    }
  }
  return records;
}

export { GEOMETRIES, SPECIES };
