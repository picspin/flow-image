/*
 * P7 scenario-scoped local-validation panels.
 *
 * The 0D scenarios were coupled to the local 3D validation panels: every 0D type
 * showed the liver content, and the bifurcation/stenosis panels appeared
 * regardless of the injection-site protocol. This module decouples them. Each
 * scenario declares exactly which local-validation evidence belongs to its
 * injection site, and the UI renders only that.
 *
 * The rule the operator set:
 *   - the liver dual-input and liver-bed enhancement prediction appear ONLY
 *     under abdominal liver CTA;
 *   - non-liver validation (coronary bifurcation, carotid bifurcation, stenosis
 *     grades) never appears under liver CTA;
 *   - each non-liver scenario shows only its own bifurcation family.
 *
 * The straight-tube CFD receipt is scenario-independent reference evidence: it
 * validates the coupling chain, not an injection site, so it stays available
 * everywhere.
 */

export const LOCAL_VALIDATION_PANEL_VERSION = "local-validation-panels-v1";

/** Panel ids, in render order. */
export const VALIDATION_PANEL_IDS = Object.freeze({
  STRAIGHT_TUBE: "p5",
  BIFURCATION: "p6-bifurcation",
  STENOSIS: "p6-stenosis",
  LIVER: "p6-liver"
});

/**
 * Per-scenario local-validation scope. `straightTubeCfd` is true for every
 * scenario; the rest follow the injection site.
 */
export const SCENARIO_VALIDATION = Object.freeze({
  ccta: Object.freeze({
    scenario: "ccta", injectionSite: "antecubital", targetBed: "coronary_artery",
    straightTubeCfd: true, coronaryBifurcation: true, carotidBifurcation: false, aortoiliacBifurcation: false,
    stenosisGrades: true, liverDualInput: false, liverBedEnhancement: false
  }),
  ctpa: Object.freeze({
    scenario: "ctpa", injectionSite: "antecubital", targetBed: "pulmonary_artery",
    straightTubeCfd: true, coronaryBifurcation: false, carotidBifurcation: false, aortoiliacBifurcation: false,
    stenosisGrades: false, liverDualInput: false, liverBedEnhancement: false
  }),
  head_neck_cta: Object.freeze({
    scenario: "head_neck_cta", injectionSite: "antecubital", targetBed: "carotid_mca",
    straightTubeCfd: true, coronaryBifurcation: false, carotidBifurcation: true, aortoiliacBifurcation: false,
    stenosisGrades: false, liverDualInput: false, liverBedEnhancement: false
  }),
  abdominal_liver_cta: Object.freeze({
    scenario: "abdominal_liver_cta", injectionSite: "antecubital", targetBed: "liver_dual_input",
    straightTubeCfd: true, coronaryBifurcation: false, carotidBifurcation: false, aortoiliacBifurcation: false,
    stenosisGrades: false, liverDualInput: true, liverBedEnhancement: true
  })
});

/** The scope for one scenario, or null when the scenario is unknown. */
export function scenarioValidation(scenario) { return SCENARIO_VALIDATION[scenario] ?? null; }

/** The ordered panel ids a scenario exposes. An unknown scenario exposes none. */
export function validationPanelsFor(scenario) {
  const scope = scenarioValidation(scenario);
  if (!scope) return [];
  const panels = [];
  if (scope.straightTubeCfd) panels.push(VALIDATION_PANEL_IDS.STRAIGHT_TUBE);
  if (scope.coronaryBifurcation || scope.carotidBifurcation || scope.aortoiliacBifurcation) panels.push(VALIDATION_PANEL_IDS.BIFURCATION);
  if (scope.stenosisGrades) panels.push(VALIDATION_PANEL_IDS.STENOSIS);
  if (scope.liverDualInput || scope.liverBedEnhancement) panels.push(VALIDATION_PANEL_IDS.LIVER);
  return panels;
}

/** Which bifurcation family (if any) a scenario validates, for the panel title. */
export function bifurcationFamilyFor(scenario) {
  const scope = scenarioValidation(scenario);
  if (!scope) return null;
  if (scope.coronaryBifurcation) return "coronary_ccta";
  if (scope.carotidBifurcation) return "carotid_head_neck";
  if (scope.aortoiliacBifurcation) return "aortoiliac_abdominal";
  return null;
}
