import test from "node:test";
import assert from "node:assert/strict";

// P7 item 4 red-first sentinels: the liver-bed enhancement prediction is a
// literature estimate, so the UI carries superscript citations pointing at a
// reference list. The mechanism is small and reusable: any panel can cite a
// reference by id and the reference list renders once.
import {
  CITATION_VERSION, REFERENCES, citationMarker, citationRefs, getReference, referenceList, renderCitationMarker
} from "../shared/citations.mjs";
import { DICTIONARY, LOCALES, createTranslator } from "../shared/i18n.mjs";
import { buildEvidenceBundle } from "../shared/evidence-export.mjs";
import { createDefaultInput, simulate } from "../shared/zero-d.mjs";

test("P7 citations: the registry is versioned and holds the three liver anchors", () => {
  assert.match(CITATION_VERSION, /^citations-v\d+$/);
  for (const id of ["keiding2012", "schober2004", "sahbaee2016"]) {
    const reference = getReference(id);
    assert.ok(reference, `${id} must be registered`);
    assert.ok(reference.citation.length > 20, `${id}: citation too short`);
    assert.ok(reference.short.length > 0, `${id}: needs a short label for the superscript`);
  }
  assert.equal(getReference("nope"), null, "an unknown reference id resolves to null");
});

test("P7 citations: each anchor records its exact source identifier", () => {
  assert.match(getReference("keiding2012").source, /J Nucl Med 2012/);
  assert.match(getReference("keiding2012").source, /10\.2967\/jnumed\.111\.100214/);
  assert.match(getReference("schober2004").source, /Eur J Radiol 2004/);
  assert.match(getReference("sahbaee2016").source, /PMC4720919|J Med Imaging 2016/);
});

test("P7 citations: every reference is a literature estimate, never a local validation", () => {
  for (const reference of referenceList()) {
    assert.equal(reference.provenanceClass, "literature_estimate", `${reference.id} must stay a literature estimate`);
    assert.equal(reference.locallyValidated, false);
  }
});

test("P7 citations: markers are superscript indices resolved against the reference list", () => {
  const list = referenceList();
  const marker = citationMarker("keiding2012", list);
  assert.equal(marker.index, 1, "the first registered reference is number 1");
  assert.equal(renderCitationMarker(marker), "<sup class=\"cite\">1</sup>", "a marker renders as a small superscript number");
  const both = citationRefs(["keiding2012", "sahbaee2016"], list);
  assert.deepEqual(both.map((entry) => entry.index), [1, 3]);
  assert.equal(renderCitationMarker(both, { group: true }), "<sup class=\"cite\">1,3</sup>", "a grouped marker lists the indices");
});

test("P7 citations: a marker for an unknown reference is dropped, not rendered as NaN", () => {
  assert.equal(citationMarker("nope", referenceList()), null);
  assert.equal(renderCitationMarker(null), "");
  assert.deepEqual(citationRefs(["nope", "keiding2012"], referenceList()).map((entry) => entry.id), ["keiding2012"]);
});

test("P7 citations: the reference list renders localized headings in both locales", () => {
  for (const locale of LOCALES) {
    const text = referenceList().map((reference) => DICTIONARY[locale][`citation.${reference.id}`] ?? reference.citation).join(" ");
    assert.ok(text.length > 0);
  }
  for (const locale of LOCALES) {
    assert.ok(DICTIONARY[locale]["citation.heading"].length > 0, `${locale}: citation heading missing`);
    assert.ok(DICTIONARY[locale]["citation.note"].length > 0, `${locale}: citation note missing`);
    assert.match(DICTIONARY[locale]["citation.note"], /文献估计|literature estimate/i);
  }
});

test("P7 citations: the literature sources travel with the liver estimate in the evidence export", () => {
  for (const locale of LOCALES) {
    const t = createTranslator(locale);
    const result = simulate({ ...createDefaultInput(), scenario: "abdominal_liver_cta", evaluationId: "abdominal_liver_cta" });
    const bundle = buildEvidenceBundle({ locale, t, result });
    const rows = bundle.sections.find((section) => section.id === "p6").rows;
    const citationRow = rows.find((row) => row.label === DICTIONARY[locale]["p6.liverCitationLabel"]);
    assert.ok(citationRow, `${locale}: the exported liver estimate must carry its literature sources`);
    for (const reference of referenceList()) {
      assert.ok(citationRow.value.includes(t(`citation.${reference.id}`)), `${locale}: ${reference.id} must appear in the exported sources`);
    }
  }
});
