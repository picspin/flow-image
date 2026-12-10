/*
 * Spectral ladder registry: CT hardware type, the discrete tube-voltage /
 * virtual-monoenergetic energy steps each detector class offers, and the
 * condition table that joins them.
 *
 * This module exists so the calibration registry (which needs the full
 * condition list to version a record per CT-type + energy pair) and the imaging
 * model (which needs the same list to convert concentration to HU) share ONE
 * definition instead of two that can drift. It imports nothing local, so it
 * cannot participate in an import cycle.
 *
 * Design rules encoded here:
 *   - CT type is the upper-level category.
 *   - Tube voltage / energy is an INDEPENDENT control: it is not a sub-list of
 *     the CT type, and it is not a continuous range. It is a discrete ladder.
 *   - EID-CT and PCCT are different physical quantities (tube potential in kVp
 *     vs reconstructed virtual-monoenergetic energy in keV), so each detector
 *     class carries its own ladder. A single blended ladder would be wrong.
 *   - EID-CT wide-detector and dual-source are separate hardware types; they
 *     are never merged into one EID type.
 *   - PCCT detector materials are separate types (CdTe, CdZnTe, deep silicon).
 *     There is no unified spectral standard across materials.
 */

export const SPECTRUM_LADDER_VERSION = "spectrum-ladder-v1";

/**
 * Discrete energy steps per detector class.
 *
 * EID-CT tube potential (kVp): the vendor-selectable set, in 10 kVp steps from 70
 * to 140 kVp. 100/120/140 kVp are universal across vendors; 70/80/90 kVp are the
 * low-kVp settings used for angiography in slim patients and for CTPA.
 *   - Heyer CM, et al. Radiology. 2007;245(2):576-583 (100- vs 120-kVp CTPA).
 *   - Boos J, et al. 2016 (70-kVp dual-source CTPA feasibility).
 *   - Ronkainen AP, et al. 2026 (70-100 kVp low-kVp CTPA selection).
 *
 * PCCT virtual monoenergetic energy (keV): 40-190 keV in 10 keV increments, the
 * reconstruction ladder reported for photon-counting detector CT.
 *   - Dillinger D, et al. 2024 (VME reconstructed 40-190 keV in 10 keV steps).
 *   - Wolf EV, et al. 2023 (VMI at 40/55/70/90/120/190 keV).
 */
export const ENERGY_LADDERS = Object.freeze({
  eid: Object.freeze([70, 80, 90, 100, 110, 120, 130, 140]),
  pcct: Object.freeze([
    40, 50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160, 170, 180, 190
  ])
});

export const ENERGY_LADDER_SOURCES = Object.freeze({
  eid: Object.freeze({
    unit: "kVp",
    quantity: "tube_potential",
    citations: Object.freeze([
      "Heyer CM, et al. Radiology. 2007;245(2):576-583. doi:10.1148/radiol.2452061919. pmid:17940319.",
      "Boos J, et al. 2016. doi:10.1007/s00330-015-4145-x. pmid:26744295.",
      "Ronkainen AP, et al. 2026 (70-100 kVp low-kVp CTPA selection)."
    ])
  }),
  pcct: Object.freeze({
    unit: "keV",
    quantity: "virtual_monoenergetic_energy",
    citations: Object.freeze([
      "Dillinger D, et al. 2024. Photon-counting detector CT virtual monoenergetic images reconstructed at 40-190 keV in 10 keV increments. pmid:38560586.",
      "Wolf EV, et al. 2023. VMI reconstructed at 40, 55, 70, 90, 120 and 190 keV. pmid:37854966."
    ])
  })
});

/**
 * CT hardware types. `detectorClass` selects the energy ladder; `detectorMaterial`
 * is the spectral discriminator (the design doc's principle that HU depends on
 * detector material with no unified standard).
 */
export const CT_TYPES = Object.freeze({
  eid_wide_detector: Object.freeze({
    id: "eid_wide_detector", label: "EID-CT wide detector", detectorType: "eid",
    detectorClass: "eid", detectorMaterial: "scintillator", energyLadder: "eid",
    acquisitionModes: Object.freeze(["wide_detector_one_beat_axial", "single_source_helical"])
  }),
  eid_dual_source: Object.freeze({
    id: "eid_dual_source", label: "EID-CT dual source", detectorType: "eid",
    detectorClass: "eid", detectorMaterial: "scintillator", energyLadder: "eid",
    acquisitionModes: Object.freeze(["dual_source_high_pitch_prospective"])
  }),
  pcct_cdte: Object.freeze({
    id: "pcct_cdte", label: "PCCT CdTe", detectorType: "pcct",
    detectorClass: "pcct", detectorMaterial: "CdTe", energyLadder: "pcct",
    acquisitionModes: Object.freeze(["dual_source_high_pitch_prospective", "wide_detector_one_beat_axial", "single_source_helical"])
  }),
  pcct_cdznte: Object.freeze({
    id: "pcct_cdznte", label: "PCCT CdZnTe", detectorType: "pcct",
    detectorClass: "pcct", detectorMaterial: "CdZnTe", energyLadder: "pcct",
    acquisitionModes: Object.freeze(["dual_source_high_pitch_prospective", "wide_detector_one_beat_axial", "single_source_helical"])
  }),
  pcct_deep_silicon: Object.freeze({
    id: "pcct_deep_silicon", label: "PCCT deep silicon", detectorType: "pcct",
    detectorClass: "pcct", detectorMaterial: "deep_silicon", energyLadder: "pcct",
    acquisitionModes: Object.freeze(["dual_source_high_pitch_prospective", "wide_detector_one_beat_axial"])
  })
});

/** Compact slug used to build stable calibration IDs, e.g. eid_wide_detector -> eid-wd. */
const TYPE_SLUGS = Object.freeze({
  eid_wide_detector: "eid-wd", eid_dual_source: "eid-ds",
  pcct_cdte: "pcct-cdte", pcct_cdznte: "pcct-cdznte", pcct_deep_silicon: "pcct-dsi"
});

export function ctTypeSlug(ctTypeId) {
  const slug = TYPE_SLUGS[ctTypeId];
  if (!slug) throw new Error(`Unknown CT type: ${ctTypeId}`);
  return slug;
}

export function energyUnitFor(ctTypeId) {
  const type = CT_TYPES[ctTypeId];
  if (!type) throw new Error(`Unknown CT type: ${ctTypeId}`);
  return ENERGY_LADDER_SOURCES[type.energyLadder].unit;
}

export function energyLadder(ctTypeId) {
  const type = CT_TYPES[ctTypeId];
  if (!type) throw new Error(`Unknown CT type: ${ctTypeId}`);
  return [...ENERGY_LADDERS[type.energyLadder]];
}

export function conditionIdFor(ctTypeId, energy) {
  const ladder = energyLadder(ctTypeId);
  if (!ladder.includes(Number(energy))) throw new Error(`No energy step ${energy} for CT type ${ctTypeId}`);
  return `${ctTypeId}_${Number(energy)}`;
}

export function spectrumLabel(ctTypeId, energy) {
  return `${Number(energy)}${energyUnitFor(ctTypeId)}`;
}

/**
 * The full (CT type x energy step) condition table. Every combination is a
 * distinct imaging condition, which is why every one needs its own versioned
 * calibration record.
 */
export function conditionDefinitions() {
  const definitions = [];
  for (const type of Object.values(CT_TYPES)) {
    for (const energy of ENERGY_LADDERS[type.energyLadder]) {
      definitions.push(Object.freeze({
        id: `${type.id}_${energy}`,
        ctType: type.id,
        tubeVoltage: energy,
        spectrum: spectrumLabel(type.id, energy),
        energyUnit: energyUnitFor(type.id),
        energyWeighting: type.detectorType === "pcct" ? "photon_counting" : "energy_integrating",
        kernel: "soft"
      }));
    }
  }
  return definitions;
}

/**
 * Illustrative placeholder HU slope, used ONLY where no sourced value exists.
 *
 * It is a monotone-decreasing power law in energy. For EID, it is anchored at
 * the curated 120 kVp slope of 25 HU/(mgI/mL), so placeholder neighbours cannot
 * jump below the 120-kVp reference (the prior 80-kVp anchor caused the observed
 * nonphysical 110 < 120 inversion). This remains a placeholder interpolation
 * policy, not a vendor- or phantom-derived calibration.
 */
const PLACEHOLDER_BASE = Object.freeze({
  eid_wide_detector: 25, eid_dual_source: 25,
  pcct_cdte: 32, pcct_cdznte: 30, pcct_deep_silicon: 30
});
const PLACEHOLDER_ANCHOR_ENERGY = Object.freeze({ eid: 120, pcct: 70 });
const PLACEHOLDER_EXPONENT = 1.8;

export function placeholderSlope(ctTypeId, energy) {
  const type = CT_TYPES[ctTypeId];
  if (!type) throw new Error(`Unknown CT type: ${ctTypeId}`);
  const base = PLACEHOLDER_BASE[ctTypeId];
  const anchor = PLACEHOLDER_ANCHOR_ENERGY[type.energyLadder];
  return Number((base * (anchor / Number(energy)) ** PLACEHOLDER_EXPONENT).toFixed(2));
}

export function placeholderNoisePenalty(ctTypeId, energy) {
  if (!CT_TYPES[ctTypeId]) throw new Error(`Unknown CT type: ${ctTypeId}`);
  const referenceSlope = PLACEHOLDER_BASE[ctTypeId];
  const relativeSignal = placeholderSlope(ctTypeId, energy) / referenceSlope;
  // Lower tube potential has higher iodine signal but a condition-specific noise
  // cost; higher potential lowers signal while retaining the 120-kVp noise floor.
  return Number((1 + 0.45 * Math.max(0, relativeSignal - 1)).toFixed(2));
}
