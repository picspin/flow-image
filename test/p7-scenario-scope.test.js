import test from "node:test";
import assert from "node:assert/strict";

// P7 item 3 red-first sentinels: the 0D scenarios are DECOUPLED from the local 3D
// validation panels. Each scenario's validation/bifurcation/stenosis panel shows
// only the validation that matches that scenario's injection-site protocol.
// Liver content must not appear under CCTA, CTPA, or head-neck, and non-liver
// validation must not appear under liver CTA.
import {
  LOCAL_VALIDATION_PANEL_VERSION, SCENARIO_VALIDATION, scenarioValidation, validationPanelsFor
} from "../shared/scenario-validation.mjs";
import { UI_CARDS, panelOwner } from "../shared/ui-cards.mjs";
import { buildEvidenceBundle } from "../shared/evidence-export.mjs";
import { createTranslator } from "../shared/i18n.mjs";
import { createDefaultInput, simulate } from "../shared/zero-d.mjs";

test("P7 scope: the panel registry is versioned and covers every 0D scenario", () => {
  assert.match(LOCAL_VALIDATION_PANEL_VERSION, /^local-validation-panels-v\d+$/);
  for (const scenario of ["ccta", "ctpa", "head_neck_cta", "abdominal_liver_cta"]) {
    assert.ok(SCENARIO_VALIDATION[scenario], `${scenario} must declare its local-validation scope`);
  }
});

test("P7 scope: liver content appears only under the liver scenario", () => {
  for (const scenario of ["ccta", "ctpa", "head_neck_cta"]) {
    const panels = scenarioValidation(scenario);
    assert.equal(panels.liverDualInput, false, `${scenario} must not show the liver dual-input panel`);
    assert.equal(panels.liverBedEnhancement, false, `${scenario} must not show the liver-bed enhancement prediction`);
  }
  const liver = scenarioValidation("abdominal_liver_cta");
  assert.equal(liver.liverDualInput, true, "the liver scenario shows the dual input");
  assert.equal(liver.liverBedEnhancement, true);
});

test("P7 scope: non-liver validation never appears under the liver scenario", () => {
  const liver = scenarioValidation("abdominal_liver_cta");
  assert.equal(liver.coronaryBifurcation, false, "the coronary bifurcation receipt is CCTA-only");
  assert.equal(liver.stenosisGrades, false, "the stenosis grade panel is a coronary/arterial panel");
  assert.equal(liver.straightTubeCfd, true, "the straight-tube CFD receipt is scenario-independent evidence");
});

test("P7 scope: each non-liver scenario shows only its own bifurcation family", () => {
  const ccta = scenarioValidation("ccta");
  assert.equal(ccta.coronaryBifurcation, true);
  assert.equal(ccta.carotidBifurcation, false, "the carotid receipt must not appear under CCTA");
  assert.equal(ccta.aortoiliacBifurcation, false);
  assert.equal(ccta.stenosisGrades, true, "coronary stenosis grades belong to CCTA");

  const headNeck = scenarioValidation("head_neck_cta");
  assert.equal(headNeck.carotidBifurcation, true);
  assert.equal(headNeck.coronaryBifurcation, false, "the coronary receipt must not appear under head-neck");
  assert.equal(headNeck.stenosisGrades, false, "coronary stenosis grades must not appear under head-neck");

  const ctpa = scenarioValidation("ctpa");
  assert.equal(ctpa.coronaryBifurcation, false);
  assert.equal(ctpa.carotidBifurcation, false);
  assert.equal(ctpa.aortoiliacBifurcation, false);
  assert.equal(ctpa.stenosisGrades, false, "CTPA has no calibrated bifurcation receipt and no stenosis grade panel");
  assert.equal(ctpa.straightTubeCfd, true, "the straight-tube CFD receipt stays available");
});

test("P7 scope: an unknown scenario yields no local-validation panels rather than a default", () => {
  assert.equal(scenarioValidation("nope"), null);
  assert.deepEqual(validationPanelsFor("nope"), []);
});

test("P7 scope: the panel list a scenario exposes is derived from its flags", () => {
  assert.deepEqual(validationPanelsFor("ccta"), ["p5", "p6-bifurcation", "p6-stenosis"]);
  assert.deepEqual(validationPanelsFor("head_neck_cta"), ["p5", "p6-bifurcation"]);
  assert.deepEqual(validationPanelsFor("ctpa"), ["p5"]);
  assert.deepEqual(validationPanelsFor("abdominal_liver_cta"), ["p5", "p6-liver"]);
});

test("P7 scope: every scenario still owns a place in the card model", () => {
  // The decoupling must not orphan a panel: the cfd card keeps the P5 and P6
  // container panels, and the scenario decides which of them render.
  assert.equal(panelOwner("p5"), "cfd");
  assert.equal(panelOwner("p6"), "cfd");
  assert.ok(UI_CARDS.some((card) => card.id === "cfd"));
});

test("P7 scope: the evidence export carries the same scenario scoping as the page", () => {
  const t = createTranslator("zh");
  const base = createDefaultInput();
  const bundleFor = (scenario) => {
    const result = simulate({ ...base, scenario, evaluationId: scenario });
    return buildEvidenceBundle({ locale: "zh", t, result });
  };
  const labels = (bundle) => (bundle.sections.find((section) => section.id === "p6")?.rows ?? []).map((row) => row.label).join("|");
  // Liver content never leaks into a non-liver scenario's export.
  for (const scenario of ["ccta", "ctpa", "head_neck_cta"]) {
    const exported = labels(bundleFor(scenario));
    assert.doesNotMatch(exported, /肝动脉权重|肝床|门静脉权重/, `${scenario} export must not carry liver rows`);
  }
  // CTPA has no local-validation evidence at all, so it emits no p6 section
  // rather than an empty one that would read as "validated, nothing to show".
  assert.equal(bundleFor("ctpa").sections.find((section) => section.id === "p6"), undefined, "CTPA must emit no p6 section");
  // Non-liver validation never leaks into the liver scenario's export.
  const liver = labels(bundleFor("abdominal_liver_cta"));
  assert.match(liver, /肝动脉权重/, "the liver export must carry the dual-input parameters");
  assert.doesNotMatch(liver, /狭窄 ROI|分叉标定/, "the liver export must not carry coronary bifurcation/stenosis rows");
});
