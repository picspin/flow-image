/*
 * P6 liver CTA dual-input parameters (L4 liver-bed enhancement prediction).
 *
 * The liver is the one bed with two inputs: the hepatic artery and the portal
 * vein. This module holds the minimal dual-input form agreed for P6 — two input
 * chains plus a weighting, no 1D arterial tree and no new compartment:
 *
 *   C_HA(t)    = AIF_aorta(t) ⊛ k_HA
 *   C_PV(t)    = AIF_aorta(t) ⊛ k_splanchnic ⊛ k_PV  ≡  AIF_aorta(t) ⊛ k_PV_eff
 *   C_liver(t) = w_HA · C_HA(t) + w_PV · C_PV(t)
 *
 * The two portal kernels are merged into one equivalent kernel `k_PV_eff`
 * (delay + dispersion + attenuation), which is exactly what the existing 0D
 * target-kernel plumbing composes. The hepatic-artery ROI reads C_HA, the
 * portal-phase parenchyma ROI reads C_liver, and the arterial-phase parenchyma
 * reads C_liver restricted to the early window in which the arterial chain
 * still dominates.
 *
 * EVERY number here is a SOURCED LITERATURE ESTIMATE with recorded provenance.
 * None of it is locally validated: no liver case in this repository has been
 * measured against these parameters. The acceptance gates below can only show
 * that the prediction is internally consistent with the published curves — they
 * never upgrade the label from `literature_estimate`.
 */

export const LIVER_DUAL_INPUT_VERSION = "p6-liver-dual-input-v1";

/** The only provenance class this module may claim. */
export const LIVER_PROVENANCE_CLASS = "literature_estimate";

/**
 * Sourced literature anchors. Each anchor records the claim, the exact source,
 * and the explicit statement that it is a literature estimate, not local
 * validation. `value` is the number as published; the model parameters below
 * are derived from these ranges.
 *
 * Retrieval notes (recorded so a later reader does not re-derive them wrongly):
 *  - PMC4720919 is Sahbaee et al. 2016 (J Med Imaging 3(1):013501). Its Table 1
 *    gives hepatic-artery BFR 7.5 ml/s and portal-vein BFR 23.8 ml/s, which
 *    implies a ~24%/76% share, but the paper states no percentage and no
 *    numeric delays, MTTs or PS; it uses Fick's-law ODEs, NOT a dual-input
 *    convolution. It is cited here for the compartment table and the flow ratio
 *    only.
 *  - Keiding 2012 (JNM) is the source of the stated 25%/75% split and of the
 *    "delayed and dispersed" portal-vein description. It states no numeric
 *    delay in seconds.
 *  - The ~10 s splanchnic-transit anchor is Desser 2009 (and the open-access
 *    ECR 2015 exhibit). It is a qualitative timing statement, not a fitted
 *    constant.
 */
export const LIVER_LITERATURE_ANCHORS = Object.freeze([
  Object.freeze({
    id: "ha_pv_split",
    claim: "Liver blood supply is about 25% hepatic artery and about 75% portal vein.",
    source: "Keiding S. Bringing physiology into PET of the liver. J Nucl Med 2012;53(3):425-433. doi 10.2967/jnumed.111.100214 (PMID 22323781). Quote: \"the blood supply from 2 vessels, that is, the hepatic artery (HA; 25%) and the portal vein (PV; 75%)\"; fHA population mean 0.25.",
    value: Object.freeze({ hepaticArteryFraction: 0.25, portalVeinFraction: 0.75 }),
    provenanceClass: "literature_estimate",
    locallyValidated: false
  }),
  Object.freeze({
    id: "compartment_flow_ratio",
    claim: "Bae-type compartmental liver model: hepatic-artery BFR 7.5 ml/s and portal-vein BFR 23.8 ml/s, an implied ~24%/76% flow share consistent with the 25/75 anchor.",
    source: "Sahbaee P et al. Determination of contrast media administration to achieve a targeted contrast enhancement in CT. J Med Imaging 2016;3(1):013501. doi 10.1117/1.JMI.3.1.013501 (PMID 26835498, PMC4720919), Table 1.",
    value: Object.freeze({ hepaticArteryBfrMlS: 7.5, portalVeinBfrMlS: 23.8, impliedArterialFraction: 0.24 }),
    provenanceClass: "literature_estimate",
    locallyValidated: false
  }),
  Object.freeze({
    id: "portal_delay",
    claim: "Portal inflow opacifies the liver about 10 s after the arterial phase; the portal-vein curve is delayed relative to the hepatic artery because the bolus completes transit through the splanchnic organs first.",
    source: "Desser TS. Understanding transient hepatic attenuation differences. Semin Ultrasound CT MR 2009;30(5):408-417. doi 10.1053/j.sult.2009.07.003 (PMID 19842565); Unnam S, Macaskill NA. Hepatic Perfusion Abnormalities. ECR 2015 EPOS C-2519: \"Approximately 10 seconds after the late arterial phase, the iodinated contrast bolus completes transit through the splanchnic organs and opacifies the portal inflow to the liver.\"",
    value: Object.freeze({ portalDelayAfterArterialS: 10 }),
    provenanceClass: "literature_estimate",
    locallyValidated: false
  }),
  Object.freeze({
    id: "portal_dispersion",
    claim: "The portal-vein curve is delayed and dispersed relative to the hepatic-artery curve because the tracer passes the prehepatic splanchnic area; in the sinusoids the arterial bolus is diluted roughly 3:1 by as-yet-unopacified portal blood.",
    source: "Keiding 2012 (JNM, doi 10.2967/jnumed.111.100214): \"the peak of the PV time-activity curve is delayed and dispersed compared with that of the HA\"; Desser 2009: arterial contrast \"diluted approximately 3:1 in the sinusoids by the as yet unopacified portal venous blood\".",
    value: Object.freeze({ portalDispersionWiderThanArterial: true, sinusoidalDilutionRatio: 3 }),
    provenanceClass: "literature_estimate",
    locallyValidated: false
  }),
  Object.freeze({
    id: "parenchyma_magnitude",
    claim: "Simulated liver enhancement 46.62 ± 4.3 HU agreed with empiric 46.32 ± 11.9 HU (P = 0.48), and 25/28 patients (89%) reached the 40 HU threshold.",
    source: "Schoeber W et al. Clinical evaluation of a computer simulated prediction model of contrast enhancement of the liver in spiral CT. Eur J Radiol 2004;51(1):19-26. doi 10.1016/s0720-048x(03)00217-1 (PMID 15186880). Protocol in that study: 120 mL at 2 mL/s, scan triggered at the 40 HU simulation threshold.",
    value: Object.freeze({ simulatedHu: 46.62, simulatedSdHu: 4.3, empiricHu: 46.32, empiricSdHu: 11.9, fractionAbove40Hu: 0.89 }),
    provenanceClass: "literature_estimate",
    locallyValidated: false
  }),
  Object.freeze({
    id: "bae_compartment_model",
    claim: "Liver enhancement is described by a dual-supply compartmental (Bae-type) model with separate arterial and portal delivery and a liver distribution volume.",
    source: "PMC4720919 = Sahbaee et al. 2016, J Med Imaging 3(1):013501 (Table 1 compartment model; Eqs. 1-4 Fick's-law ODEs).",
    value: Object.freeze({ dualInputCompartmental: true, convolutionForm: false }),
    provenanceClass: "literature_estimate",
    locallyValidated: false
  }),
  Object.freeze({
    id: "unsourced_parameters",
    claim: "No source consulted states a numeric hepatic-artery delay in seconds, a numeric portal mean transit time, or a numeric portal dispersion sigma; those model parameters are bounded by the user-specified ranges and the ~10 s transit anchor above, not by a fitted literature table cell.",
    source: "Retrieval note: PMC4720919 (Sahbaee 2016) has no delay/MTT/PS numbers; Keiding 2012 gives no numeric delay in seconds.",
    value: Object.freeze({ numericDelaySourced: false, numericDispersionSourced: false }),
    provenanceClass: "literature_estimate",
    locallyValidated: false
  })
]);

/**
 * Parameter ranges as sourced. The concrete values chosen below sit inside them.
 * Every range is a literature range, not a locally fitted interval.
 */
export const LIVER_DUAL_INPUT_RANGES = Object.freeze({
  hepaticArterialDelayS: Object.freeze([2, 4]),
  splanchnicTransitS: Object.freeze([8, 15]),
  arterialWeight: Object.freeze([0.20, 0.25]),
  portalWeight: Object.freeze([0.75, 0.80])
});

/**
 * The minimal dual-input parameter set.
 *
 *   hepaticArterialDelayS     d_HA: the hepatic-artery chain delay.
 *   hepaticArterialDispersionS     sigma_HA: a small arterial dispersion (short MTT).
 *   hepaticArterialAttenuation     hepatic-artery peak retention.
 *   splanchnicTransitS        the ADDITIONAL delay of the portal chain relative to
 *                             the arterial chain, i.e. the merged splanchnic + PV
 *                             transit. d_PV = d_HA + splanchnicTransitS.
 *   splanchnicExtraDispersionS     the merged portal dispersion added on top of sigma_HA.
 *   splanchnicAttenuation          the merged portal peak retention.
 *   arterialWeight / portalWeight  w_HA / w_PV, the blood-supply share.
 */
export const LIVER_DUAL_INPUT_PARAMETERS = Object.freeze({
  id: "liver_dual_input",
  hepaticArterialDelayS: 3.0,
  hepaticArterialDispersionS: 0.9,
  hepaticArterialAttenuation: 0.92,
  splanchnicTransitS: 10.0,
  splanchnicExtraDispersionS: 2.6,
  splanchnicAttenuation: 0.80,
  arterialWeight: 0.22,
  portalWeight: 0.78
});

/** Total portal-chain delay relative to the aorta: d_PV = d_HA + splanchnic transit. */
export function liverPortalVeinDelayS(parameters = LIVER_DUAL_INPUT_PARAMETERS) {
  return parameters.hepaticArterialDelayS + parameters.splanchnicTransitS;
}
/** Total portal-chain dispersion: the merged equivalent kernel's sigma. */
export function liverPortalVeinDispersionS(parameters = LIVER_DUAL_INPUT_PARAMETERS) {
  return parameters.hepaticArterialDispersionS + parameters.splanchnicExtraDispersionS;
}
/** Total portal-chain peak retention: the merged equivalent kernel's attenuation. */
export function liverPortalVeinAttenuation(parameters = LIVER_DUAL_INPUT_PARAMETERS) {
  return parameters.hepaticArterialAttenuation * parameters.splanchnicAttenuation;
}

/**
 * The dual-input block consumed by the 0D target-kernel plumbing. The portal
 * entries are the ADDITIVE splanchnic/PV terms the existing resolver composes
 * onto the arterial chain, so no new plumbing is required.
 */
export function liverDualInputBlock(parameters = LIVER_DUAL_INPUT_PARAMETERS) {
  return Object.freeze({
    portalDelayS: parameters.splanchnicTransitS,
    portalDispersionS: parameters.splanchnicExtraDispersionS,
    portalAttenuation: parameters.splanchnicAttenuation,
    arterialWeight: parameters.arterialWeight,
    portalWeight: parameters.portalWeight
  });
}

/**
 * Published biphasic ordering used by the magnitude gate: in the portal venous
 * phase the liver parenchyma enhances more than in the arterial phase, and the
 * portal-phase parenchyma enhancement is a substantial fraction of the aortic
 * input. The fraction band is anchored on the Schober 2004 parenchyma curves
 * (parenchyma enhancement roughly half the arterial input enhancement at the
 * published protocol), deliberately wide because the source is protocol-dependent.
 */
export const LIVER_PORTAL_PHASE_FRACTION_BAND = Object.freeze([0.35, 0.85]);

const EPSILON = 1e-12;

/** Combined-curve level below which a dominance crossing is numerical noise. */
const DOMINANCE_FLOOR_FRACTION = 0.01;

function peakIn(points, key, from, to) {
  let best = null;
  for (let index = from; index < to; index += 1) {
    const value = points[index][key];
    if (best === null || value > best.value) best = { index, timeS: points[index].tS, value };
  }
  return best;
}

/**
 * The arterial→portal dominance split: the first index at which the weighted
 * portal chain exceeds the weighted arterial chain while the combined curve is
 * already carrying contrast. The floor stops the near-zero leading edge (where
 * both chains are ~0) from defining the split on numerical noise. Returns -1
 * when no crossing occurs.
 */
function dominanceSplitIndex(points, parameters) {
  const wHa = parameters.arterialWeight;
  const wPv = parameters.portalWeight;
  const combinedPeak = points.reduce((best, point) => Math.max(best, point.roiMgMl), 0);
  const floor = combinedPeak * DOMINANCE_FLOOR_FRACTION;
  for (let index = 0; index < points.length; index += 1) {
    const point = points[index];
    if (point.roiMgMl < floor) continue;
    if (wPv * point.portalRoiMgMl > wHa * point.arterialRoiMgMl) return index;
  }
  return -1;
}

/**
 * Evaluate the explicit acceptance gates for the parenchyma prediction. Pure:
 * a function of the per-point chains only, so the same report can be rebuilt
 * from any stored curve.
 *
 * Gates:
 *   1. weights sum to 1;
 *   2. delay ordering d_HA < d_PV;
 *   3. the arterial-phase parenchyma peak precedes the portal-phase peak;
 *   4. the enhancement magnitude is consistent with the published curves.
 */
export function evaluateLiverDualInputGates({ points, parameters = LIVER_DUAL_INPUT_PARAMETERS } = {}) {
  if (!Array.isArray(points) || points.length < 4) throw new Error("liver dual-input gates need at least four time points");
  for (const point of points) {
    if (!Number.isFinite(point.tS) || !Number.isFinite(point.roiMgMl) || !Number.isFinite(point.arterialRoiMgMl) || !Number.isFinite(point.portalRoiMgMl)) {
      throw new Error("liver dual-input gate inputs must be finite");
    }
  }

  const weightSum = parameters.arterialWeight + parameters.portalWeight;
  const gate1 = Math.abs(weightSum - 1) <= 1e-9;

  const dHa = parameters.hepaticArterialDelayS;
  const dPv = liverPortalVeinDelayS(parameters);
  const gate2 = dHa < dPv;

  // Dominance split: the arterial phase is the early window in which the
  // weighted arterial chain still exceeds the weighted portal chain; the portal
  // phase is everything after. Data-driven, so it does not depend on a fixed
  // clinical clock that the short 0D timescale would not respect.
  const split = dominanceSplitIndex(points, parameters);
  const hasSplit = split > 0 && split < points.length - 1;
  const arterialWindow = hasSplit ? peakIn(points, "roiMgMl", 0, split) : peakIn(points, "roiMgMl", 0, points.length);
  const portalWindow = hasSplit ? peakIn(points, "roiMgMl", split, points.length) : null;
  const aorticPeak = points.reduce((best, point) => Math.max(best, point.aorticMgMl ?? 0), 0);

  const gate3 = Boolean(portalWindow) && arterialWindow.timeS < portalWindow.timeS;

  const portalFraction = aorticPeak > EPSILON ? (portalWindow?.value ?? 0) / aorticPeak : 0;
  const [fractionMin, fractionMax] = LIVER_PORTAL_PHASE_FRACTION_BAND;
  const gate4 = Boolean(portalWindow)
    && portalWindow.value > arterialWindow.value
    && portalFraction >= fractionMin && portalFraction <= fractionMax;

  const gates = Object.freeze({
    weightsSumToOne: Object.freeze({ pass: gate1, weightSum }),
    delayOrdering: Object.freeze({ pass: gate2, hepaticArterialDelayS: dHa, portalVeinDelayS: dPv }),
    arterialBeforePortal: Object.freeze({
      pass: gate3,
      arterialPhasePeakTimeS: arterialWindow.timeS,
      portalPhasePeakTimeS: portalWindow?.timeS ?? null
    }),
    magnitude: Object.freeze({
      pass: gate4,
      portalPhasePeakMgMl: portalWindow?.value ?? null,
      arterialPhasePeakMgMl: arterialWindow.value,
      aorticPeakMgMl: aorticPeak,
      portalPhaseFractionOfAortic: portalFraction,
      publishedFractionBand: LIVER_PORTAL_PHASE_FRACTION_BAND
    })
  });

  return Object.freeze({
    version: LIVER_DUAL_INPUT_VERSION,
    provenanceClass: LIVER_PROVENANCE_CLASS,
    locallyValidated: false,
    passed: gate1 && gate2 && gate3 && gate4,
    gates
  });
}

/**
 * Build the localized summary the UI and the evidence export report. It records
 * the arterial-chain, portal-chain and combined peaks plus the gate report, and
 * carries the provenance class so no caller can present it as validated.
 */
export function buildLiverDualInputSummary({ points, parameters = LIVER_DUAL_INPUT_PARAMETERS, huPerMgIMl, attenuation = 1 } = {}) {
  const gates = evaluateLiverDualInputGates({ points, parameters });
  const toHu = (mgMl) => (Number.isFinite(huPerMgIMl) ? mgMl * huPerMgIMl * attenuation : null);

  const haPeak = peakIn(points, "arterialRoiMgMl", 0, points.length);
  const pvPeak = peakIn(points, "portalRoiMgMl", 0, points.length);
  const combinedPeak = peakIn(points, "roiMgMl", 0, points.length);

  const split = dominanceSplitIndex(points, parameters);
  const arterialPhase = split > 0 ? peakIn(points, "roiMgMl", 0, split) : combinedPeak;
  const portalPhase = split > 0 && split < points.length - 1 ? peakIn(points, "roiMgMl", split, points.length) : combinedPeak;
  const wHa = parameters.arterialWeight;
  const wPv = parameters.portalWeight;

  return Object.freeze({
    version: LIVER_DUAL_INPUT_VERSION,
    provenanceClass: LIVER_PROVENANCE_CLASS,
    locallyValidated: false,
    parameters,
    hepaticArteryPeakTimeS: haPeak.timeS,
    hepaticArteryPeakMgMl: haPeak.value,
    hepaticArteryPeakHu: toHu(haPeak.value),
    portalVeinPeakTimeS: pvPeak.timeS,
    portalVeinPeakMgMl: pvPeak.value,
    portalVeinPeakHu: toHu(pvPeak.value),
    combinedPeakTimeS: combinedPeak.timeS,
    combinedPeakMgMl: combinedPeak.value,
    combinedPeakHu: toHu(combinedPeak.value),
    arterialPhasePeakIndex: arterialPhase.index,
    arterialPhasePeakTimeS: arterialPhase.timeS,
    arterialPhasePeakMgMl: arterialPhase.value,
    arterialPhasePeakHu: toHu(arterialPhase.value),
    portalPhasePeakTimeS: portalPhase.timeS,
    portalPhasePeakMgMl: portalPhase.value,
    portalPhasePeakHu: toHu(portalPhase.value),
    arterialChainWeightedPeakMgMl: wHa * haPeak.value,
    portalChainWeightedPeakMgMl: wPv * pvPeak.value,
    gates
  });
}
