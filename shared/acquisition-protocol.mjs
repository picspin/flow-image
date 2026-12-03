/*
 * P3 discrete OEM acquisition protocols.
 *
 * Operator-set constraint (this phase): the imaging condition is a DISCRETE OEM
 * scan protocol — a CT hardware type (detector + material) paired with a discrete
 * acquisition R-R mode. Tube voltage / virtual-monoenergetic energy is a separate
 * independent control with its own realistic discrete ladder (see
 * shared/spectrum.mjs); it is not a continuous axis and not a per-type sub-list.
 * EID-CT itself comes in wide-detector and dual-source flavors, and the PCCT
 * detector materials (CdTe, CdZnTe, deep silicon) are separate types — never
 * merged into one EID or one PCCT standard.
 *
 * Key physical point (operator-set): the acquired R-R period pattern changes HU.
 * A dual-source high-pitch PROSPECTIVE acquisition and a wide-detector ONE-BEAT
 * AXIAL scan average the contrast curve over different temporal windows, so they
 * yield different peak HU. The acquisition mode is therefore a DISCRETE factor of
 * the imaging condition, carried into the HU conversion and the surrogate input —
 * never a continuous parameter.
 *
 * This module is additive: it layers the discrete acquisition mode on top of the
 * P1 imaging registry without changing the frozen P1/P2 baselines (the default
 * path with a unit mode factor is byte-identical to before).
 *
 * CALIBRATION WARNING: every huFactor / temporalBlurS value here is an ILLUSTRATIVE
 * PLACEHOLDER. Not validated.
 */

import { getImagingCondition } from "./imaging.mjs";

export const ACQUISITION_PROTOCOL_VERSION = "p3-acquisition-v1";

/**
 * Discrete acquisition modes: the R-R period pattern. `huFactor` is a
 * multiplicative HU effect; `temporalBlurS` is the effective temporal averaging
 * window (a Gaussian sigma on the sampled concentration curve). Both are
 * illustrative placeholders.
 */
export const ACQUISITION_MODE_REGISTRY = Object.freeze({
  dual_source_high_pitch_prospective: Object.freeze({
    id: "dual_source_high_pitch_prospective",
    label: "Dual-source · high-pitch prospective",
    rLoopPattern: "prospective",
    huFactor: 1.08, temporalBlurS: 0.05, beats: 1, pitch: 3.2,
    note: "High pitch, short per-beat window: least temporal averaging, sharpest peak."
  }),
  wide_detector_one_beat_axial: Object.freeze({
    id: "wide_detector_one_beat_axial",
    label: "Wide-detector · one-beat axial",
    rLoopPattern: "one_beat_axial",
    huFactor: 0.94, temporalBlurS: 0.20, beats: 1, coverageMm: 160,
    note: "Wide axial coverage in one beat: wider temporal window, smoothed peak."
  }),
  single_source_helical: Object.freeze({
    id: "single_source_helical",
    label: "Single-source · helical",
    rLoopPattern: "helical",
    huFactor: 1.0, temporalBlurS: 0.12, beats: 0, pitch: 0.8,
    note: "Multi-beat helical baseline; the unit mode factor keeps legacy numbers identical."
  })
});

/** Ordered discrete acquisition modes (fixed index order, pinned by the tests). */
export const ACQUISITION_MODES = Object.freeze([
  "dual_source_high_pitch_prospective", "wide_detector_one_beat_axial", "single_source_helical"
]);

export function getAcquisitionMode(modeId) {
  const mode = ACQUISITION_MODE_REGISTRY[modeId];
  if (!mode) throw new Error(`Unknown acquisition mode: ${modeId}`);
  return mode;
}

/**
 * Discrete OEM scan-protocol registry. Each entry binds a base imaging condition
 * (detector + spectrum from the P1 registry) to one discrete acquisition mode.
 * PCCT variants and EID-CT variants (wide-detector and dual-source) are separate
 * discrete entries — there is no continuous kVp axis.
 */
const PROTOCOL_DEFS = [
  // PCCT — CdTe
  { id: "pcct_cdte_ds_hp", oemClass: "pcct", baseImagingId: "pcct_cdte_70", acquisitionMode: "dual_source_high_pitch_prospective" },
  { id: "pcct_cdte_wd_ob", oemClass: "pcct", baseImagingId: "pcct_cdte_70", acquisitionMode: "wide_detector_one_beat_axial" },
  // PCCT — CdZnTe (its own material, its own protocol; not merged with CdTe)
  { id: "pcct_cdznte_ds_hp", oemClass: "pcct", baseImagingId: "pcct_cdznte_70", acquisitionMode: "dual_source_high_pitch_prospective" },
  { id: "pcct_cdznte_wd_ob", oemClass: "pcct", baseImagingId: "pcct_cdznte_70", acquisitionMode: "wide_detector_one_beat_axial" },
  // PCCT — deep silicon
  { id: "pcct_dsi_ds_hp", oemClass: "pcct", baseImagingId: "pcct_deep_silicon_70", acquisitionMode: "dual_source_high_pitch_prospective" },
  { id: "pcct_dsi_wd_ob", oemClass: "pcct", baseImagingId: "pcct_deep_silicon_70", acquisitionMode: "wide_detector_one_beat_axial" },
  // EID-CT — separate hardware chains, not a merged EID condition.
  { id: "eid_120_ds_hp", oemClass: "eid", ctType: "eid_dual_source", baseImagingId: "eid_dual_source_120", acquisitionMode: "dual_source_high_pitch_prospective" },
  { id: "eid_120_wd_ob", oemClass: "eid", ctType: "eid_wide_detector", baseImagingId: "eid_wide_detector_120", acquisitionMode: "wide_detector_one_beat_axial" },
  { id: "eid_120_ss_helical", oemClass: "eid", ctType: "eid_wide_detector", baseImagingId: "eid_wide_detector_120", acquisitionMode: "single_source_helical" },
  { id: "eid_80_ds_hp", oemClass: "eid", ctType: "eid_dual_source", baseImagingId: "eid_dual_source_80", acquisitionMode: "dual_source_high_pitch_prospective" },
  { id: "eid_80_wd_ob", oemClass: "eid", ctType: "eid_wide_detector", baseImagingId: "eid_wide_detector_80", acquisitionMode: "wide_detector_one_beat_axial" },
  { id: "eid_80_ss_helical", oemClass: "eid", ctType: "eid_wide_detector", baseImagingId: "eid_wide_detector_80", acquisitionMode: "single_source_helical" }
];

function buildProtocol(def) {
  const base = getImagingCondition(def.baseImagingId);
  const mode = getAcquisitionMode(def.acquisitionMode);
  return Object.freeze({
    id: def.id, oemClass: def.oemClass, ctType: def.ctType ?? base.ctType,
    baseImagingId: base.id, detectorType: base.detectorType, detectorMaterial: base.detectorMaterial,
    spectrum: base.spectrum, kernel: base.kernel,
    acquisitionMode: mode.id, acquisitionModeLabel: mode.label, rLoopPattern: mode.rLoopPattern,
    huPerMgIMl: base.huPerMgIMl, huFactor: mode.huFactor, temporalBlurS: mode.temporalBlurS,
    effectiveHuPerMgIMl: base.huPerMgIMl * mode.huFactor,
    calibrationStatus: base.calibrationStatus,
    label: `${base.label} · ${mode.label}`
  });
}

export const OEM_SCAN_PROTOCOLS = Object.freeze(Object.fromEntries(PROTOCOL_DEFS.map((def) => [def.id, buildProtocol(def)])));

/** The baseline protocol whose unit mode factor keeps legacy numbers identical. */
export const BASELINE_PROTOCOL_ID = "eid_120_ss_helical";

export function getScanProtocol(protocolId) {
  const protocol = OEM_SCAN_PROTOCOLS[protocolId];
  if (!protocol) throw new Error(`Unknown OEM scan protocol: ${protocolId}`);
  return protocol;
}

export function listScanProtocols() { return Object.values(OEM_SCAN_PROTOCOLS); }

/** The discrete acquisition mode carried by a protocol (its HU factor). */
export function protocolHuFactor(protocolId) { return getScanProtocol(protocolId).huFactor; }

/** Discrete feature index of a protocol's acquisition mode (fixed order). */
export function acquisitionModeIndex(protocolId) {
  return ACQUISITION_MODES.indexOf(getScanProtocol(protocolId).acquisitionMode);
}

/**
 * Gaussian temporal averaging of a concentration curve by an acquisition mode's
 * window. This is the physical reason two R-R modes give different peak HU: a
 * wider window smooths (lowers) the sampled peak.
 */
export function applyAcquisitionTemporalBlur(points, modeInput) {
  const mode = typeof modeInput === "string" ? getAcquisitionMode(modeInput) : modeInput;
  const sigma = Math.max(0, mode.temporalBlurS);
  if (!(sigma > 0) || points.length < 2) return points.map((p) => ({ ...p }));
  const dt = points[1].tS - points[0].tS;
  const half = Math.max(1, Math.round((4 * sigma) / dt));
  const kernel = [];
  for (let i = -half; i <= half; i += 1) kernel.push(Math.exp(-((i * dt) ** 2) / (2 * sigma * sigma)));
  const sum = kernel.reduce((a, b) => a + b, 0);
  const normalized = kernel.map((v) => v / sum);
  const values = points.map((p) => p.mgIml);
  const blurred = values.map((_, i) => {
    let acc = 0;
    for (let k = 0; k < normalized.length; k += 1) {
      const idx = Math.min(values.length - 1, Math.max(0, i + (k - half)));
      acc += values[idx] * normalized[k];
    }
    return acc;
  });
  return points.map((p, i) => ({ ...p, mgIml: blurred[i] }));
}

/**
 * Conditioned HU conversion under a discrete OEM protocol:
 *   HU = C × baseHuPerMgIMl × acquisitionHuFactor × patientAttenuation.
 * With the baseline (unit-factor) protocol this is byte-identical to the P1
 * `concentrationToHu` path.
 */
export function protocolConcentrationToHu(concentrationMgMl, protocolId, { attenuation = 1 } = {}) {
  const protocol = getScanProtocol(protocolId);
  return concentrationMgMl * protocol.effectiveHuPerMgIMl * attenuation;
}

/**
 * Compare several discrete OEM protocols on one shared concentration curve, so
 * the acquisition-mode effect on HU is directly visible (the mode is a discrete
 * factor, and the table is the cross-protocol comparison).
 */
export function compareProtocols(points, protocolIds, { attenuation = 1 } = {}) {
  if (!Array.isArray(points) || points.length === 0) throw new Error("compareProtocols needs a non-empty concentration curve.");
  return protocolIds.map((protocolId) => {
    const protocol = getScanProtocol(protocolId);
    const curve = points.map((point) => ({
      tS: point.tS, mgIml: point.mgIml,
      hu: protocolConcentrationToHu(point.mgIml, protocolId, { attenuation })
    }));
    let peakIndex = 0;
    for (let i = 1; i < curve.length; i += 1) if (curve[i].hu > curve[peakIndex].hu) peakIndex = i;
    return {
      protocolId, label: protocol.label, oemClass: protocol.oemClass,
      acquisitionMode: protocol.acquisitionMode, rLoopPattern: protocol.rLoopPattern,
      huPerMgIMl: protocol.huPerMgIMl, huFactor: protocol.huFactor,
      temporalBlurS: protocol.temporalBlurS,
      calibrationStatus: getImagingCondition(protocol.baseImagingId).calibrationStatus,
      curve, peakHu: curve[peakIndex].hu, peakTimeS: curve[peakIndex].tS
    };
  });
}

/**
 * The acquisition-mode contrast: same protocol base, two R-R modes, so the HU
 * difference is attributable to the acquisition mode alone.
 */
export function acquisitionModeContrast(points, { baseProtocolId = "eid_120_ds_hp", attenuation = 1 } = {}) {
  void getScanProtocol(baseProtocolId);
  const comparison = compareProtocols(points, ["eid_120_ds_hp", "eid_120_wd_ob"], { attenuation });
  const [prospective, axial] = comparison;
  return {
    baseImagingId: "eid_dual_source_120 / eid_wide_detector_120",
    prospective, axial,
    peakHuDelta: prospective.peakHu - axial.peakHu,
    peakHuRatio: axial.peakHu > 0 ? prospective.peakHu / axial.peakHu : 1,
    note: "Same 120 kVp EID material class; CT hardware type and its discrete acquisition (R-R) mode remain explicit."
  };
}
