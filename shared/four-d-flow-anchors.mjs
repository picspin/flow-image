/*
 * P6 published 4D-flow MRI boundary-condition anchors.
 *
 * These records are provenance for calibrating the 0D cardiac-output/AIF and
 * future 3D inlet/outlet boundaries. They do not create a new solver, change
 * an inverse-search candidate, or imply that a cohort average is patient-
 * specific. A caller must explicitly select a source and document why it fits
 * the study anatomy and physiology.
 */

export const FOUR_D_FLOW_ANCHOR_VERSION = "p6-4d-flow-anchors-v1";

export const FOUR_D_FLOW_ANCHORS = Object.freeze([
  Object.freeze({
    id: "berhane_2020_healthy_thoracic",
    population: "Healthy adult controls N=49",
    citation: "Berhane H, et al. Fully automated 3D aortic segmentation of 4D flow MRI for hemodynamic analysis using deep learning. Magnetic Resonance in Medicine. 2020;84(4):2204-2218.",
    doi: "10.1002/mrm.28257", pmid: "32167203", url: "https://pubmed.ncbi.nlm.nih.gov/32167203/",
    acquisition: "4D flow MRI; prospective ECG gating is a stated limitation for late diastole.",
    inlet: Object.freeze({ location: "ascending aorta proximal to brachiocephalic artery", peakSystolicFlowMlS: 348.9, peakSystolicFlowSdMlS: 94.5, strokeVolumeMl: 75.9, strokeVolumeSdMl: 21.4, heartRateBpmMedian: 65, derivedMeanFlowMlS: 82.2, derivedCardiacOutputLMin: 4.93 }),
    outlets: Object.freeze({ supraAorticFraction: 0.414, descendingAortaFraction: 0.586, derivation: "Plane subtraction from cohort mean net flows: AAo 75.9 mL/cycle, distal-to-LSA DAo 44.5 mL/cycle." }),
    use: "Healthy cohort inlet waveform magnitude and aggregate supra-aortic/descending split anchor.",
    limitations: "Aggregate branch split derived by plane subtraction, not individual branch planes; not a patient-specific waveform."
  }),
  Object.freeze({
    id: "gallo_2012_arch_branches",
    population: "One healthy adult",
    citation: "Gallo D, et al. On the use of in vivo measured flow rates as boundary conditions for image-based hemodynamic models of the human aorta: implications for indicators of abnormal flow. Annals of Biomedical Engineering. 2012;40(3):729-741.",
    doi: "10.1007/s10439-011-0431-1", pmid: "22009313", url: "https://pubmed.ncbi.nlm.nih.gov/22009313/",
    acquisition: "4D phase-contrast MRI; time-varying inlet and outlet boundary-condition benchmark.",
    inlet: Object.freeze({ location: "ascending aorta derived by conservation", derivedMeanFlowMlS: 95.9, derivedCardiacOutputLMin: 5.76, heartRateBpm: 54, descendingPeakSystolicFlowMlS: 248.0, descendingMeanFlowMlS: 61.4 }),
    outlets: Object.freeze({ brachiocephalicFraction: 0.134, leftCommonCarotidFraction: 0.106, leftSubclavianFraction: 0.120, supraAorticFraction: 0.360, descendingAortaFraction: 0.640, derivation: "Measured mean outflow ratios in Table 1." }),
    use: "Individual supra-aortic outlet flow-distribution anchor for head-neck / aortic 3D boundary calibration.",
    limitations: "Single healthy participant; do not generalize its split to a patient."
  }),
  Object.freeze({
    id: "wentland_2013_abdominal_renal",
    population: "Healthy fasted volunteers N=10",
    citation: "Wentland AL, Grist TM, Wieben O. Repeatability and internal consistency of abdominal 2D and 4D phase contrast MR flow measurements. Academic Radiology. 2013;20(6):699-704.",
    doi: "10.1016/j.acra.2012.12.019", pmid: "23510798", url: "https://pubmed.ncbi.nlm.nih.gov/23510798/",
    acquisition: "Radially undersampled 4D phase-contrast MRI in fasted volunteers.",
    inlet: Object.freeze({ location: "suprarenal abdominal aorta", strokeVolumeMlPerCycle: 26.8, strokeVolumeSdMlPerCycle: 6.9, note: "Heart rate and peak flow were not reported in the source; do not fabricate a waveform." }),
    outlets: Object.freeze({ leftRenalFraction: 0.190, rightRenalFraction: 0.220, bilateralRenalFraction: 0.410, infrarenalAortaFraction: 0.578, derivation: "Derived from cohort mean 4D-flow Exam 1 flow per cycle: SRA 26.8, LRA 5.1, RRA 5.9, IRA 15.5 mL/cycle." }),
    use: "Abdominal renal/infrarenal outlet-distribution anchor for 0D and future 3D boundaries.",
    limitations: "Fasted young healthy volunteers; branch fractions are derived from cohort means and have a stated mass-conservation residual."
  }),
  Object.freeze({
    id: "armour_2022_whole_aorta",
    population: "Type B aortic dissection patients N=5",
    citation: "Armour CH, et al. Evaluation and verification of patient-specific modelling of type B aortic dissection. Computers in Biology and Medicine. 2022;140:105053.",
    doi: "10.1016/j.compbiomed.2021.105053", pmid: "34847383", url: "https://pubmed.ncbi.nlm.nih.gov/34847383/",
    acquisition: "In-vivo 4D-flow MRI plus CT and invasive Doppler-wire pressure comparison.",
    inlet: Object.freeze({ peakSystolicFlowRangeMlS: [312, 452], strokeVolumeRangeMl: [74, 117], cardiacOutputRangeLMin: [6.64, 9.07], cycleDurationRangeS: [0.658, 1.048] }),
    outlets: Object.freeze({ brachiocephalicFractionMean: 0.144, leftCommonCarotidFractionMean: 0.047, leftSubclavianFractionMean: 0.112, supraAorticFractionMean: 0.303, descendingAortaFractionMean: 0.697, celiacFractionMean: 0.144, superiorMesentericFractionMean: 0.149, bilateralRenalFractionMean: 0.145, bilateralIliacFractionMean: 0.260, derivation: "Means derived from reported five-patient Table 4 branch fractions." }),
    use: "Wide whole-aorta branch catalog and waveform range sensitivity anchor.",
    limitations: "Diseased TBAD cohort; some individual branch fractions were area-subdivided when planes were unavailable."
  })
]);

export function getFourDFlowAnchor(id) {
  const anchor = FOUR_D_FLOW_ANCHORS.find((entry) => entry.id === id);
  if (!anchor) throw new Error(`Unknown 4D flow anchor: ${id}`);
  return anchor;
}

/**
 * Convert a selected published anchor into an auditable 0D CO input. The
 * caller chooses it deliberately; this helper never changes a simulation by
 * default and refuses sources that lack a reported/derived CO.
 */
export function fourDFlowCoInput(id) {
  const anchor = getFourDFlowAnchor(id);
  const co = anchor.inlet.derivedCardiacOutputLMin;
  if (!Number.isFinite(co)) throw new Error(`${id} has no reported or derived cardiac output; use it for outlet fractions only`);
  return Object.freeze({ coLMin: co, source: `published_4d_flow:${anchor.id}`, anchor });
}
