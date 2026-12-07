import test from "node:test";
import assert from "node:assert/strict";

// verify-loop sentinel — this suite was written before shared/i18n.mjs existed
// and initially failed on a missing module. It now pins the bilingual contract.
import { DEFAULT_LOCALE, DICTIONARY, LOCALES, listKeys, t } from "../shared/i18n.mjs";

test("default locale is Chinese and both locales are registered", () => {
  assert.equal(DEFAULT_LOCALE, "zh");
  assert.deepEqual([...LOCALES].sort(), ["en", "zh"]);
});

test("missing-key gate: every locale defines every key as a non-empty string", () => {
  const allKeys = listKeys();
  assert.ok(allKeys.length > 40, `expected a substantial dictionary, saw ${allKeys.length} keys`);
  const report = [];
  for (const locale of LOCALES) {
    for (const key of allKeys) {
      const value = DICTIONARY[locale][key];
      if (typeof value !== "string") report.push(`${locale}.${key}: not a string`);
      else if (value.length === 0) report.push(`${locale}.${key}: empty`);
    }
  }
  assert.deepEqual(report, [], `missing or empty keys:\n${report.join("\n")}`);
});

test("missing-key gate: no locale defines a key the others lack", () => {
  const sets = LOCALES.map((locale) => new Set(Object.keys(DICTIONARY[locale])));
  const union = new Set(sets.flatMap((set) => [...set]));
  for (const locale of LOCALES) {
    const missing = [...union].filter((key) => !DICTIONARY[locale][key]);
    assert.deepEqual(missing, [], `${locale} is missing: ${missing.join(", ")}`);
  }
  const counts = sets.map((set) => set.size);
  assert.equal(new Set(counts).size, 1, `locale key counts differ: ${counts.join(" vs ")}`);
});

test("zh and en differ for representative chrome strings", () => {
  for (const key of ["controls.heading", "hero.lede", "method.limitBody", "footer.text"]) {
    assert.notEqual(DICTIONARY.zh[key], DICTIONARY.en[key], `${key} is identical across locales`);
  }
});

test("t interpolates parameters, keeps unknown placeholders, and rejects bad input", () => {
  assert.equal(t("en", "chart.tickSeconds", { value: 10 }), "10s");
  assert.equal(t("zh", "phase.saline", { duration: 6 }), "盐水 6 s");
  assert.equal(t("en", "chart.targetLabel", { value: 350 }), "350 HU target");
  assert.throws(() => t("en", "does.not.exist"), /Missing i18n key/);
  assert.throws(() => t("fr", "controls.heading"), /Unknown locale/);
});

test("research-only and calibration guard strings survive in both locales", () => {
  assert.match(DICTIONARY.zh["app.status"], /研究原型/);
  assert.match(DICTIONARY.zh["app.status"], /不得用于临床决策/);
  assert.match(DICTIONARY.en["app.status"], /research prototype/i);
  assert.match(DICTIONARY.en["app.status"], /not for clinical decision-making/i);
  assert.match(DICTIONARY.zh["calibration.note"], /研究用估计/);
  assert.match(DICTIONARY.en["calibration.note"], /Research estimate/i);
});

test("product name is Flow-Image (fluid imaging) in both locales", () => {
  for (const locale of LOCALES) {
    assert.equal(DICTIONARY[locale]["app.brandName"], "Flow-Image");
    for (const key of ["app.title", "footer.text", "mp.title"]) {
      assert.match(DICTIONARY[locale][key], /Flow-Image/, `${locale}.${key} must carry the new product name`);
      assert.doesNotMatch(DICTIONARY[locale][key], /Flowline/, `${locale}.${key} still carries the old product name`);
    }
  }
  assert.match(DICTIONARY.zh["app.title"], /流体成像/);
  assert.match(DICTIONARY.zh["app.brandSub"], /流体成像/);
});

test("P1 cross-vendor demo strings exist in both locales", () => {
  for (const locale of LOCALES) {
    assert.match(DICTIONARY[locale]["p1.placeholder"], /示意|illustrative/i);
    for (const condition of ["eid_wide_detector_120", "eid_wide_detector_80", "pcct_cdte_70", "pcct_deep_silicon_70"]) {
      assert.equal(typeof DICTIONARY[locale][`p1.condition.${condition}`], "string");
      assert.ok(DICTIONARY[locale][`p1.condition.${condition}`].length > 0);
    }
  }
});

test("P2 pipeline strings exist in both locales and keep the placeholder warning", () => {
  for (const locale of LOCALES) {
    assert.match(DICTIONARY[locale]["p2.placeholder"], /示意|illustrative/i);
    assert.match(DICTIONARY[locale]["p2.boundary"], /3D CFD|3D/);
    for (const key of ["p2.heading", "p2.cleaningHeading", "p2.regressionHeading", "p2.variableHeading", "p2.stratificationHeading", "p2.pulsatileHeading", "p2.nozzleHeading", "p2.successRate", "p2.negativeVolume", "p2.verdictWithin", "p2.verdictOutside"]) {
      assert.equal(typeof DICTIONARY[locale][key], "string");
      assert.ok(DICTIONARY[locale][key].length > 0, `${locale}.${key} is empty`);
    }
  }
});

test("P3 surrogate/inverse/calibration strings exist in both locales and keep the placeholder warning", () => {
  for (const locale of LOCALES) {
    assert.match(DICTIONARY[locale]["p3.placeholder"], /示意|illustrative/i);
    assert.match(DICTIONARY[locale]["p3.boundary"], /3D CFD/);
    for (const key of [
      "p3.kicker", "p3.heading", "p3.lede", "p3.surrogateHeading", "p3.gatePeakErr", "p3.gateInference",
      "p3.inverseHeading", "p3.inverseHitRate", "p3.inverseIodineSaving", "p3.calibrationHeading",
      "p3.calibratedErr", "p3.uncalibratedErr", "p3.fieldHeading", "p3.routeFno", "p3.routeRegression",
      "p3.caseFeasible", "p3.caseInfeasible", "p3.colFamily", "p3.colHybridErr"
    ]) {
      assert.equal(typeof DICTIONARY[locale][key], "string");
      assert.ok(DICTIONARY[locale][key].length > 0, `${locale}.${key} is empty`);
    }
    for (const family of ["straight", "bifurcation", "stenosis", "aneurysm"]) {
      assert.ok(DICTIONARY[locale][`p3.family.${family}`].length > 0, `${locale}.p3.family.${family} is empty`);
    }
  }
});

test("P3 discrete OEM acquisition strings exist in both locales", () => {
  for (const locale of LOCALES) {
    assert.match(DICTIONARY[locale]["p3.acquisitionLede"], /离散|discrete/i);
    for (const key of ["p3.acquisitionHeading", "p3.acqProspective", "p3.acqAxial", "p3.acqDelta", "p3.colProtocol", "p3.colAcqMode", "p3.colHuFactor"]) {
      assert.equal(typeof DICTIONARY[locale][key], "string");
      assert.ok(DICTIONARY[locale][key].length > 0, `${locale}.${key} is empty`);
    }
  }
});

test("P5 CFD strings exist in both locales and keep the scope boundary", () => {
  for (const locale of LOCALES) {
    assert.match(DICTIONARY[locale]["p5.boundary"], /直管|straight/i);
    assert.match(DICTIONARY[locale]["p5.boundary"], /分叉|bifurcation/i);
    for (const key of ["p5.heading", "p5.lede", "p5.meshGate", "p5.solverGate", "p5.peakTimeGate", "p5.reproducibility", "p5.trainingSeam", "p5.pass", "p5.fail"]) {
      assert.equal(typeof DICTIONARY[locale][key], "string");
      assert.ok(DICTIONARY[locale][key].length > 0, `${locale}.${key} is empty`);
    }
  }
});

test("P6 liver CTA split strings exist in both locales and keep the estimate boundary", () => {
  for (const locale of LOCALES) {
    // The scenario label is now enabled; the old blocked label must be gone.
    assert.equal(typeof DICTIONARY[locale]["controls.scenarioLiver"], "string");
    assert.ok(DICTIONARY[locale]["controls.scenarioLiver"].length > 0);
    assert.equal(DICTIONARY[locale]["controls.scenarioLiverBlocked"], undefined, `${locale} still carries the blocked scenario label`);
    assert.equal(DICTIONARY[locale]["p6.liverBlocked"], undefined, `${locale} still carries the blocked boundary copy`);
    // The scope copy must state that the injection protocol is enabled and that
    // the parenchyma prediction is a literature estimate.
    assert.match(DICTIONARY[locale]["p6.liverScope"], /注射|injection/i);
    assert.match(DICTIONARY[locale]["p6.liverScope"], /文献估计|literature estimate/i);
    assert.match(DICTIONARY[locale]["p6.liverEstimateNote"], /文献估计|literature estimate/i);
    for (const key of [
      "p6.liverHeading", "p6.liverEnabled", "p6.liverGated", "p6.liverProvenance",
      "p6.liverArterialWeight", "p6.liverPortalWeight", "p6.liverArterialDelay", "p6.liverPortalDelay",
      "p6.liverArterialPeak", "p6.liverPortalPeak", "p6.liverArterialPhase", "p6.liverPortalPhase",
      "p6.liverGates", "p6.liverGatePass", "p6.liverGateFail",
      "p6.liverGateWeights", "p6.liverGateOrder", "p6.liverGatePhases", "p6.liverGateMagnitude"
    ]) {
      assert.equal(typeof DICTIONARY[locale][key], "string");
      assert.ok(DICTIONARY[locale][key].length > 0, `${locale}.${key} is empty`);
    }
  }
});

test("clinical interface copy avoids comma and middle-dot separators", () => {
  for (const locale of LOCALES) {
    for (const [key, value] of Object.entries(DICTIONARY[locale])) {
      assert.doesNotMatch(value, /[,，·]/, `${locale}.${key} contains a separator disallowed in UI copy`);
    }
  }
});
