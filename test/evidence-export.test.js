import test from "node:test";
import assert from "node:assert/strict";

// Evidence-export sentinels: the page's detailed engineering tables must be
// convergable into one auditable document, and every format must describe the
// same numbers.
import { createDefaultInput, simulate } from "../shared/zero-d.mjs";
import { createTranslator, LOCALES } from "../shared/i18n.mjs";
import { assessImageQuality, rankImagingConditions } from "../shared/image-quality.mjs";
import { buildCrossVendorDemo } from "../shared/cross-vendor-demo.mjs";
import { buildP2Report } from "../shared/p2-pipeline.mjs";
import { buildP3Report } from "../shared/p3-pipeline.mjs";
import { buildReferenceCase, evaluateAifCoupling, evaluateSolverConvergence, fieldSurrogateTrainingSeam, loadReproducibilityComparison } from "../shared/cfd-reference.mjs";
import "../shared/cfd-reference-node.mjs";
import {
  EVIDENCE_EXPORT_VERSION,
  buildEvidenceBundle,
  evidenceFileName,
  listEvidenceFormats,
  renderEvidence,
  toEvidenceCsv,
  toEvidenceJson,
  toEvidenceMarkdown
} from "../shared/evidence-export.mjs";

const FIXED_TIME = "2026-12-04T10:15:00.000Z";

function buildInputs(locale) {
  const t = createTranslator(locale);
  const input = { ...createDefaultInput(), scenario: "ccta", evaluationId: "ccta" };
  const result = simulate(input);
  const p5Result = buildReferenceCase();
  const imageQuality = {
    assessment: assessImageQuality({ peakHu: result.metrics.peakHu, imaging: result.metadata.imaging, evaluationId: "ccta" }),
    ranked: rankImagingConditions({ peakRoiMgMl: result.metrics.peakRoiMgMl, evaluationId: "ccta", weightKg: input.patient.weightKg })
  };
  return {
    t, result, imageQuality,
    p1: buildCrossVendorDemo({ geometry: null }),
    p2: buildP2Report(),
    p3: buildP3Report(),
    p5: { result: p5Result, solver: evaluateSolverConvergence(p5Result.solver), coupling: evaluateAifCoupling(p5Result.coupling), training: fieldSurrogateTrainingSeam(p5Result), repro: loadReproducibilityComparison(p5Result) },
    boundary: [t("iq.boundary"), t("p2.boundary"), t("p3.boundary"), t("p5.boundary")]
  };
}

test("evidence bundle is versioned, deterministic, and covers every panel", () => {
  const parts = buildInputs("zh");
  const bundle = buildEvidenceBundle({ locale: "zh", generatedAt: FIXED_TIME, ...parts });
  assert.equal(bundle.version, EVIDENCE_EXPORT_VERSION);
  assert.equal(bundle.generatedAt, FIXED_TIME);
  assert.equal(bundle.scenario, "ccta");
  const ids = bundle.sections.map((section) => section.id);
  for (const id of ["study", "patient", "protocol", "results", "imageQuality", "p2", "p3", "p5"]) {
    assert.ok(ids.includes(id), `bundle is missing the ${id} section`);
  }
  const tableIds = bundle.tables.map((table) => table.id);
  for (const id of ["imageQuality.conditions", "p1", "p2.regression", "p3.inverse", "p3.field", "p3.acquisition"]) {
    assert.ok(tableIds.includes(id), `bundle is missing the ${id} table`);
  }
  assert.ok(bundle.boundary.length >= 4, "every panel boundary must travel with the evidence");
  const patientRows = bundle.sections.find((section) => section.id === "patient").rows;
  assert.equal(patientRows.find((row) => row.label === "CO / CBV").value, 8750);
  assert.equal(patientRows.find((row) => row.label === "CSTR 转运池").value, 847.8);
  // Same inputs -> byte-identical output: the export is reproducible.
  const again = buildEvidenceBundle({ locale: "zh", generatedAt: FIXED_TIME, ...buildInputs("zh") });
  assert.equal(toEvidenceJson(bundle), toEvidenceJson(again));
});

test("JSON Markdown and CSV describe the same numbers", () => {
  const parts = buildInputs("zh");
  const bundle = buildEvidenceBundle({ locale: "zh", generatedAt: FIXED_TIME, ...parts });
  const json = JSON.parse(toEvidenceJson(bundle));
  const markdown = toEvidenceMarkdown(bundle);
  const csv = toEvidenceCsv(bundle);
  // The peak HU is the anchor number: it must appear in all three renderings.
  const peak = json.sections.find((section) => section.id === "results").rows.find((row) => row.unit === "HU").value;
  assert.ok(Number.isFinite(peak));
  assert.match(markdown, new RegExp(String(peak).replace(".", "\\.")));
  assert.match(csv, new RegExp(String(peak).replace(".", "\\.")));
  // CSV is long-format: one header plus one line per cell, never a nested blob.
  const lines = csv.trim().split("\n");
  assert.equal(lines[0], "section,item,value,unit,note");
  assert.ok(lines.length > 40, `expected a substantial CSV, saw ${lines.length} lines`);
  for (const line of lines.slice(1)) assert.equal(line.split(",").length >= 5 || /"/.test(line), true, `ragged CSV row: ${line}`);
  // Markdown carries the section titles as headings.
  assert.match(markdown, /^# /m);
  assert.match(markdown, /^## /m);
  assert.match(markdown, /^\| .* \|$/m);
});

test("renderEvidence rejects an unknown format and lists the supported ones", () => {
  assert.deepEqual(listEvidenceFormats().sort(), ["csv", "json", "markdown"]);
  assert.throws(() => renderEvidence({}, "pdf"), /Unknown evidence format/);
});

test("download names are deterministic and extension-correct", () => {
  const parts = buildInputs("zh");
  const bundle = buildEvidenceBundle({ locale: "zh", generatedAt: FIXED_TIME, ...parts });
  assert.equal(evidenceFileName(bundle, "json"), "flowline-evidence-ccta-20261204-101500.json");
  assert.equal(evidenceFileName(bundle, "markdown"), "flowline-evidence-ccta-20261204-101500.md");
  assert.equal(evidenceFileName(bundle, "csv"), "flowline-evidence-ccta-20261204-101500.csv");
  assert.throws(() => evidenceFileName(bundle, "xlsx"), /Unknown evidence format/);
});

test("evidence export is bilingual and localized per locale", () => {
  const zh = buildEvidenceBundle({ locale: "zh", generatedAt: FIXED_TIME, ...buildInputs("zh") });
  const en = buildEvidenceBundle({ locale: "en", generatedAt: FIXED_TIME, ...buildInputs("en") });
  assert.notEqual(zh.title, en.title);
  assert.equal(zh.sections.find((s) => s.id === "study").title, "检查与成像条件");
  assert.equal(en.sections.find((s) => s.id === "study").title, "Study and imaging condition");
  // The exported labels come from the locale dictionary, so no key is left raw.
  for (const locale of LOCALES) {
    const bundle = locale === "zh" ? zh : en;
    const text = toEvidenceMarkdown(bundle);
    assert.doesNotMatch(text, /\{[a-z]+\}/i, `${locale} export left an unsubstituted placeholder`);
    assert.doesNotMatch(text, /undefined|NaN/, `${locale} export leaked a non-finite value`);
  }
});

test("export refuses to build without a result or a translator", () => {
  assert.throws(() => buildEvidenceBundle({ locale: "zh", t: createTranslator("zh") }), /requires a simulation result/);
  assert.throws(() => buildEvidenceBundle({ locale: "zh", result: simulate(createDefaultInput()) }), /requires a translator/);
});
