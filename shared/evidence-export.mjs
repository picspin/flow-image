/*
 * Research-evidence export.
 *
 * The page carries a lot of engineering detail (mesh metrics, gate values,
 * per-condition noise tables, surrogate errors). A clinician does not need to
 * read those tables in the page body; they need to be able to *keep* them as
 * interpretable scientific evidence for the calculation. This module converges
 * the current computation into one normalized evidence document and renders it
 * as JSON, Markdown, or CSV.
 *
 * The document is normalized on purpose: sections of labeled rows plus data
 * tables. JSON keeps the full structure, Markdown renders it for reading, and
 * CSV flattens it into a long `section,item,value,unit` table that opens
 * directly in a spreadsheet. All three formats therefore describe exactly the
 * same numbers, which is what makes the export auditable.
 *
 * Pure and platform-neutral: it returns strings and never touches the DOM, the
 * network, or the filesystem, so the same builders run in Node tests and in the
 * browser.
 */

import { assessStenosisRoi } from "./stenosis-assessment.mjs";
import { scenarioValidation } from "./scenario-validation.mjs";
import { referenceList } from "./citations.mjs";

export const EVIDENCE_EXPORT_VERSION = "evidence-export-v2";

const finite = (value) => Number.isFinite(value);
const round = (value, digits) => (finite(value) ? Number(value.toFixed(digits)) : null);
const percent = (value, digits = 1) => (finite(value) ? Number((value * 100).toFixed(digits)) : null);

function row(label, value, unit = "", note = "") {
  return { label, value: value == null || value === "" ? "—" : value, unit, note };
}

/** A section of labeled rows. Titles and labels are already localized. */
function section(id, title, rows) {
  return { id, title, rows };
}

/** A data table: localized title, localized column headers, and raw cells. */
function table(id, title, columns, rows) {
  return { id, title, columns, rows };
}

function studySection(t, result) {
  const imaging = result.metadata.imaging;
  const evaluation = result.metadata.evaluation;
  return section("study", t("export.section.study"), [
    row(t("controls.scenario"), evaluation.label),
    row(t("controls.ctType"), t(`ctType.${imaging.ctType}`)),
    row(t("controls.tubeVoltage"), imaging.spectrum),
    row(t("iq.huFit"), evaluation.targetHu, "HU"),
    row(t("iq.window"), `${evaluation.windowWidth} / ${evaluation.windowLevel}`, "HU")
  ]);
}

function patientSection(t, result) {
  const patient = result.input.patient;
  const cbvBasis = patient.cbvBasis === "TBW"
    ? t("controls.cbvTbw")
    : patient.cbvBasis === "BSA" ? t("controls.cbvBsa") : t("controls.cbvLbw");
  return section("patient", t("export.section.patient"), [
    row(t("controls.sex"), patient.sex === "female" ? t("controls.sexFemale") : t("controls.sexMale")),
    row(t("controls.age"), patient.ageY, t("controls.ageUnit")),
    row(t("controls.height"), patient.heightCm, t("controls.heightUnit")),
    row(t("controls.weight"), patient.weightKg, t("controls.weightUnit")),
    row(t("controls.co"), round(result.coLMin, 2), t("controls.coUnit")),
    row(t("controls.coSource"), t(`metric.coSource.${result.metadata.coSource}`)),
    row(t("metric.coCbv"), round(result.centralBloodVolumeMl, 1), "mL", cbvBasis),
    row(t("metric.transportPool"), round(result.transportPoolVolumeMl, 1), "mL", t("metric.transportPoolHelper"))
  ]);
}

function protocolSection(t, result) {
  const agent = result.metadata.contrast;
  const extension = result.input.extension;
  return section("protocol", t("export.section.protocol"), [
    row(t("controls.agent"), agent.name),
    row(t("controls.temperature"), agent.temperatureC, "°C"),
    row(t("controls.rate"), round(result.input.rateMlS, 2), t("controls.rateUnit")),
    row(t("controls.contrast"), result.input.contrastVolumeMl, t("controls.volumeUnit")),
    row(t("controls.saline"), result.input.salineVolumeMl, t("controls.volumeUnit")),
    row(t("controls.catheter"), result.input.catheter.gauge, "G", `${extension.innerDiameterMm} mm × ${extension.lengthM} m`)
  ]);
}

function resultsSection(t, result) {
  const m = result.metrics;
  const pressure = m.contrastPressure;
  const rows = [
    row(t("metric.roiPeak"), round(m.peakHu, 1), "HU", `${result.metadata.evaluation.label} ${t("iq.huFit")} ${m.targetHu} HU`),
    row(t("metric.timeToPeak"), round(m.peakTimeS, 2), "s"),
    row(t("metric.targetWindow"), round(m.timeAboveTargetS, 2), "s", `≥ ${m.targetHu} HU`),
    row(t("metric.totalIodine"), round(m.totalIodineG, 2), "gI"),
    row(t("metric.effectiveRate"), round(m.effectiveContrastRateMlS, 2), "mL/s"),
    row(t("metric.systemPressure"), round(pressure.totalPsi, 1), "psi", `${t("controls.catheter")} ${round(pressure.catheterPsi, 1)} psi`),
    row(t("metric.cnrProxy"), round(m.cnrProxyAtPeak, 2), "", `${t("metric.cnrHelper", { reference: result.metadata.imaging.cnrReferenceMin })}`)
  ];
  // P7: the injection-safety indicators travel beside HU, CNR, and pressure. The
  // advisory label travels with them so no reader mistakes them for a diagnosis.
  const safety = m.injectionSafety;
  if (safety) {
    rows.push(
      row(t("safety.gauge"), safety.gauge, "G", safety.ratedMaxMlS == null ? "" : `${t("safety.ratedMax")} ${round(safety.ratedMaxMlS, 1)} mL/s`),
      row(t("safety.needleTip"), round(safety.needleTipPressurePsi, 2), "psi"),
      row(t("safety.pressureMargin"), round(safety.pressureMarginPsi, 1), "psi", `${t("safety.pressureLimit")} ${safety.pressureLimitPsi} psi`),
      row(t("safety.riskLevel"), t(`metric.safety${safety.riskLevel[0].toUpperCase()}${safety.riskLevel.slice(1)}`), "", t("safety.advisoryNote")),
      row(t("safety.extravasation"), safety.extravasationRiskFraction == null ? null : percent(safety.extravasationRiskFraction, 2), "%")
    );
    if (safety.flags.length) rows.push(row(t("safety.heading"), safety.flags.map((flag) => t(`safety.flag.${flag.id}`)).join(" ")));
  }
  return section("results", t("export.section.results"), rows);
}

function imageQualitySection(t, imageQuality) {
  if (!imageQuality) return null;
  const { assessment, ranked } = imageQuality;
  const suitable = ranked.filter((entry) => entry.pass);
  const best = ranked[0];
  const conditionLabel = (entry) => `${t(`ctType.${entry.ctType}`)} ${entry.spectrum}`;
  // A caller may supply the ranked condition table without a per-condition
  // assessment; the table still travels and the summary rows degrade to "—".
  const rows = [];
  if (assessment) {
    rows.push(
      row(t("iq.noise"), round(assessment.noiseHu, 1), "HU", `≤ ${assessment.maxNoiseHu} HU`),
      row(t("iq.cnr"), round(assessment.cnr, 2), "", `≥ ${assessment.cnrMin}`),
      row(t("iq.huFit"), assessment.huPass ? t("iq.pass") : t("iq.fail")),
      row(t("iq.gateCnr"), assessment.cnrPass ? t("iq.pass") : t("iq.fail")),
      row(t("iq.gateNoise"), assessment.noisePass ? t("iq.pass") : t("iq.fail"))
    );
  }
  rows.push(
    row(t("iq.recommended"), best ? conditionLabel(best) : "—"),
    row(t("iq.suitable"), suitable.length),
    row(t("iq.notSuitable"), ranked.length - suitable.length)
  );
  return {
    section: section("imageQuality", t("iq.heading"), rows),
    table: table("imageQuality.conditions", t("iq.heading"),
      [t("iq.colCondition"), t("iq.colNoise"), t("iq.colCnr"), t("iq.colVerdict")],
      ranked.map((entry) => [conditionLabel(entry), round(entry.noiseHu, 1), round(entry.cnr, 2), entry.pass ? t("iq.suitable") : t("iq.notSuitable")]))
  };
}

function p1Section(t, demo) {
  if (!demo) return null;
  return table("p1", t("p1.heading"),
    [t("p1.colCondition"), t("p1.colSlope"), t("p1.colPeakHu"), t("p1.colPeakTime"), t("p1.colCnr"), t("p1.colNoise")],
    demo.table.map((entry) => [t(`p1.condition.${entry.imagingId}`), round(entry.huPerMgIMl, 1), round(entry.peakHu, 1), round(entry.peakTimeS, 2), round(entry.cnrProxyAtPeak, 2), round(entry.noisePenalty, 2)]));
}

function p2Sections(t, report) {
  if (!report) return null;
  const m = report.metadata;
  const summary = section("p2", t("export.section.p2"), [
    row(t("p2.successRate"), percent(report.regression.successRate, 0), "%"),
    row(t("p2.negativeVolume"), report.cleaning.receipt.negativeVolumeCount, "", t("p2.placeholder")),
    row(t("p2.triangles"), report.cleaning.receipt.triangleCount),
    row(t("p2.passivePeak"), round(report.variableProperty.passivePeakMgMl, 2), "mgI/mL"),
    row(t("p2.variablePeak"), round(report.variableProperty.variablePeakMgMl, 2), "mgI/mL"),
    row(t("p2.peakReduction"), percent(report.variableProperty.peakReduction), "%"),
    row(t("p2.interfaceMm"), round(report.stratification.interfaceMm, 2), "mm"),
    row(t("p2.pulsatilityIndex"), round(report.pulsatile.pulsatilityIndex, 2)),
    row(t("p2.wss"), round(report.pulsatile.wss.timeAveragedPa, 2), "Pa"),
    row(t("p2.nozzleDrop"), round(report.nozzle.pressureDropPsi, 1), "psi"),
    row(t("p2.nozzleVerdict"), report.nozzle.referenceVerdict === "within" ? t("p2.verdictWithin") : t("p2.verdictOutside")),
    row(t("export.provenance"), m.calibrationStatus)
  ]);
  const regression = table("p2.regression", t("p2.regressionHeading"),
    [t("p2.colCase"), t("p2.colDefect"), t("p2.colResult")],
    report.regression.cases.map((entry) => [entry.id, entry.defect, entry.success ? t("p2.pass") : t("p2.fail")]));
  return { sections: [summary], tables: [regression] };
}

function p3Sections(t, report) {
  if (!report) return null;
  const acq = report.acquisition.modeContrast;
  const summary = section("p3", t("export.section.p3"), [
    row(t("p3.gatePeakErr"), percent(report.surrogate.heldOut.maxPeakRelErr), "%", t("p3.gatePeakLimit")),
    row(t("p3.peakErrMean"), percent(report.surrogate.heldOut.meanPeakRelErr, 2), "%"),
    row(t("p3.gateInference"), round(report.surrogate.inferenceMs, 3), "ms", t("p3.gateInferenceLimit")),
    row(t("p3.trainingCount"), report.surrogate.trainingCount),
    row(t("p3.inverseHitRate"), percent(report.inverse.standardCaseSet.hitRate, 0), "%"),
    row(t("p3.inverseIodineSaving"), percent(report.inverse.standardCaseSet.iodineSavingFraction), "%"),
    row(t("p3.calibratedErr"), round(report.calibration.prediction.calibrated.peakTimeErrS, 2), "s"),
    row(t("p3.uncalibratedErr"), round(report.calibration.prediction.uncalibrated.peakTimeErrS, 2), "s"),
    row(t("p3.fittedCo"), round(report.calibration.fit.parameters.coLMin, 2), t("controls.coUnit")),
    row(t("p3.acqDelta"), round(acq.peakHuDelta, 1), "HU")
  ]);
  return {
    sections: [summary],
    tables: [
      table("p3.inverse", t("p3.inverseHeading"),
        [t("p3.colCaseId"), t("p3.colFeasible"), t("p3.colPeak"), t("p3.colRounds")],
        report.inverse.solutions.map((entry) => [entry.id, entry.feasible ? t("p3.caseFeasible") : t("p3.caseInfeasible"), entry.feasible ? round(entry.prediction.peakHu, 0) : "—", entry.roundsUsed])),
      table("p3.field", t("p3.fieldHeading"),
        [t("p3.colFamily"), t("p3.colFnoErr"), t("p3.colHybridErr"), t("p3.colRecovered")],
        report.fieldSurrogate.families.map((entry) => [t(`p3.family.${entry.family}`), round(entry.fnoMaxErr, 3), round(entry.hybridMaxErr, 3), `${percent(entry.recoveredFraction, 0)}%`])),
      table("p3.acquisition", t("p3.acquisitionHeading"),
        [t("p3.colProtocol"), t("p3.colOemClass"), t("p3.colSpectrum"), t("p3.colAcqMode"), t("p3.colHuFactor")],
        report.acquisition.protocols.map((entry) => [entry.id, entry.oemClass, entry.spectrum, entry.acquisitionMode, round(entry.huFactor, 2)]))
    ]
  };
}

function p6Section(t, result) {
  const scenario = result.metadata.evaluation.id;
  const scope = scenarioValidation(scenario);
  const kernel = result.metadata.targetKernel;
  const calibration = result.metadata.bifurcationCalibration;
  const dual = result.metadata.dualInput;
  const liver = result.metadata.liverDualInput;
  const rows = [];
  // The evidence export follows the SAME scenario scoping as the page: a
  // scenario only carries the local-validation rows its injection site has.
  if (scope?.coronaryBifurcation || scope?.carotidBifurcation || scope?.aortoiliacBifurcation) {
    rows.push(
      row(t("p6.bifurcationStatus"), calibration.status),
      row(t("p6.caseCount"), calibration.caseCount, "", calibration.artifactRoot ?? ""),
      row(t("p6.kernelDelay"), round(kernel.delayS, 4), "s"),
      row(t("p6.kernelDispersion"), round(kernel.dispersionS, 4), "s"),
      row(t("p6.kernelAttenuation"), round(kernel.attenuation, 4))
    );
  }
  if (scope?.stenosisGrades) {
    const stenosis = assessStenosisRoi({
      aif: result.points.map((point) => ({ tS: point.tS, mgIml: point.aorticMgMl })),
      gradeId: "stenosis_50_69",
      targetHu: result.metadata.evaluation.targetHu,
      huPerMgIMl: result.metadata.imaging.huPerMgIMl
    });
    rows.push(
      row(t("p6.stenosis"), stenosis.grade.label),
      row(t("p6.filling"), stenosis.downstreamSpatialFilling.uniformity),
      row(t("p6.pseudoRisk"), stenosis.downstreamSpatialFilling.pseudoFillingDefectRisk),
      row(t("p6.ctFfrBoundary"), stenosis.downstreamSpatialFilling.ctFfrInterpretation)
    );
  }
  // The liver block states precisely what is enabled and what is gated: the
  // injection protocol is enabled (its own rows already travel in the protocol
  // and results sections), and the liver-bed enhancement prediction is a gated
  // literature estimate with its citations.
  if (scope?.liverDualInput || scope?.liverBedEnhancement) {
    rows.push(row(t("p6.liverHeading"), t("p6.liverScope")));
  }
  if ((scope?.liverDualInput || scope?.liverBedEnhancement) && dual && liver) {
    const p = liver.parameters;
    const gates = liver.gates.gates;
    rows.push(row(t("p6.liverProvenance"), liver.provenanceClass, "", `locallyValidated=${liver.locallyValidated}`));
    rows.push(row(t("p6.liverArterialWeight"), round(p.arterialWeight, 3)));
    rows.push(row(t("p6.liverPortalWeight"), round(p.portalWeight, 3)));
    rows.push(row(t("p6.liverArterialDelay"), round(p.hepaticArterialDelayS, 3), "s"));
    rows.push(row(t("p6.liverPortalDelay"), round(p.hepaticArterialDelayS + p.splanchnicTransitS, 3), "s"));
    rows.push(row(t("p6.liverArterialPhase"), round(liver.arterialPhasePeakTimeS, 2), "s", `${round(liver.arterialPhasePeakHu, 1)} HU`));
    rows.push(row(t("p6.liverPortalPhase"), round(liver.portalPhasePeakTimeS, 2), "s", `${round(liver.portalPhasePeakHu, 1)} HU`));
    rows.push(row(t("p6.liverGateWeights"), gates.weightsSumToOne.pass ? t("p6.liverGatePass") : t("p6.liverGateFail")));
    rows.push(row(t("p6.liverGateOrder"), gates.delayOrdering.pass ? t("p6.liverGatePass") : t("p6.liverGateFail")));
    rows.push(row(t("p6.liverGatePhases"), gates.arterialBeforePortal.pass ? t("p6.liverGatePass") : t("p6.liverGateFail")));
    rows.push(row(t("p6.liverGateMagnitude"), gates.magnitude.pass ? t("p6.liverGatePass") : t("p6.liverGateFail")));
    // The literature citations travel with the estimate.
    rows.push(row(t("p6.liverCitationLabel"), referenceList().map((reference) => t(`citation.${reference.id}`)).join(" ")));
  }
  // A scenario with no local-validation evidence emits no section at all: an
  // empty panel would read as "validated, nothing to show".
  if (rows.length === 0) return null;
  return section("p6", t("p6.heading"), rows);
}

function p5Section(t, p5) {
  if (!p5) return null;
  const { result, solver, coupling, training, repro } = p5;
  const rows = [
    row(t("export.provenance"), result.provenance.real ? result.provenance.source : t("p5.fixtureOnly")),
    row(t("p5.meshGate"), result.mesh.receipt.negativeVolumeCount, "", `${t("p2.cellCount")} ${result.mesh.receipt.cellCount ?? "—"}`),
    row(t("p5.solverGate"), solver.pass ? t("p5.pass") : t("p5.fail"), "", `${t("export.residual")} ${result.solver.finalResidual} ${t("export.timeSteps", { count: result.solver.iterations })}`),
    row(t("p5.peakTimeGate"), round(coupling.peakTimeErrorS, 2), "s"),
    row(t("p5.reproducibility"), repro ? percent(repro.peakHuRelativeDifference, 3) : null, "%"),
    row(t("p5.trainingSeam"), percent(training.comparison.amplitudeCorrectedPeakError), "%", `in-sample n=${training.comparison.fitCaseCount}`)
  ];
  if (result.provenance.real) {
    rows.push(row(t("export.cfdNonOrthogonality"), round(result.mesh.receipt.maxNonOrthogonalityDeg, 1), "°"));
    rows.push(row(t("export.cfdSkewness"), round(result.mesh.receipt.maxSkewness, 3)));
    rows.push(row(t("export.cfdOutletPeak"), round(result.tec.cfdPeak.value, 3), "mgI/mL", `${t("metric.timeToPeak")} ${round(result.tec.cfdPeak.timeS, 2)} s`));
  }
  return section("p5", t("export.section.p5"), rows);
}

/**
 * Build the normalized evidence document for the current computation. Every
 * label is already localized, so the JSON/Markdown/CSV outputs are self-contained.
 */
export function buildEvidenceBundle({ locale, generatedAt, t, result, imageQuality, p1, p2, p3, p5, boundary = [] }) {
  if (!result) throw new Error("evidence bundle requires a simulation result");
  if (typeof t !== "function") throw new Error("evidence bundle requires a translator");
  const quality = imageQualitySection(t, imageQuality);
  const p2Parts = p2Sections(t, p2);
  const p3Parts = p3Sections(t, p3);

  const sections = [studySection(t, result), patientSection(t, result), protocolSection(t, result), resultsSection(t, result)];
  const tables = [];
  if (quality) { sections.push(quality.section); tables.push(quality.table); }
  const p1Table = p1Section(t, p1);
  if (p1Table) tables.push(p1Table);
  if (p2Parts) { sections.push(...p2Parts.sections); tables.push(...p2Parts.tables); }
  if (p3Parts) { sections.push(...p3Parts.sections); tables.push(...p3Parts.tables); }
  const localValidation = p6Section(t, result);
  if (localValidation) sections.push(localValidation);
  const cfd = p5Section(t, p5);
  if (cfd) sections.push(cfd);

  return Object.freeze({
    version: EVIDENCE_EXPORT_VERSION,
    generatedAt: generatedAt ?? new Date().toISOString(),
    locale,
    title: t("export.heading"),
    scenario: result.metadata.evaluation.id,
    sections: Object.freeze(sections),
    tables: Object.freeze(tables),
    boundaryHeading: t("export.boundaryHeading"),
    boundary: Object.freeze(boundary.filter(Boolean))
  });
}

/** Serialize the evidence document as indented JSON. */
export function toEvidenceJson(bundle) {
  return `${JSON.stringify(bundle, null, 2)}\n`;
}

/**
 * Render the evidence document as a Markdown report: one section per topic, with
 * the data tables kept as Markdown tables so the numbers stay readable.
 */
export function toEvidenceMarkdown(bundle) {
  const lines = [`# ${bundle.title}`, "", `- version: ${bundle.version}`, `- generated: ${bundle.generatedAt}`, `- locale: ${bundle.locale}`, ""];
  for (const entry of bundle.sections) {
    lines.push(`## ${entry.title}`, "");
    for (const item of entry.rows) {
      const unit = item.unit ? ` ${item.unit}` : "";
      const note = item.note ? `  (${item.note})` : "";
      lines.push(`- **${item.label}**: ${item.value}${unit}${note}`);
    }
    lines.push("");
  }
  for (const entry of bundle.tables) {
    lines.push(`## ${entry.title}`, "", `| ${entry.columns.join(" | ")} |`, `| ${entry.columns.map(() => "---").join(" | ")} |`);
    for (const cells of entry.rows) lines.push(`| ${cells.map((cell) => String(cell ?? "—")).join(" | ")} |`);
    lines.push("");
  }
  if (bundle.boundary.length) {
    lines.push(`## ${bundle.boundaryHeading ?? ""}`.trim(), "");
    for (const note of bundle.boundary) lines.push(`- ${note}`);
    lines.push("");
  }  return `${lines.join("\n").trimEnd()}\n`;
}

function csvCell(value) {
  const text = value == null ? "" : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * Flatten the whole document into one long-format table. Every section row and
 * every table cell becomes a `section,item,value,unit,note` line, so a
 * spreadsheet can pivot any table back out of it.
 */
export function toEvidenceCsv(bundle) {
  const lines = ["section,item,value,unit,note"];
  const emit = (sectionName, item, value, unit = "", note = "") =>
    lines.push([sectionName, item, value, unit, note].map(csvCell).join(","));
  for (const entry of bundle.sections) {
    for (const item of entry.rows) emit(entry.title, item.label, item.value, item.unit, item.note);
  }
  for (const entry of bundle.tables) {
    const [, ...headers] = entry.columns;
    for (const cells of entry.rows) {
      const [label, ...rest] = cells;
      if (rest.length === 0) { emit(entry.title, label, "", ""); continue; }
      rest.forEach((cell, index) => emit(entry.title, `${label} / ${headers[index] ?? entry.columns[index + 1]}`, cell, ""));
    }
  }
  for (const note of bundle.boundary) emit(bundle.boundaryHeading ?? "boundary", "", "", "", note);
  return `${lines.join("\n")}\n`;
}

const FORMATS = Object.freeze({
  json: { extension: "json", render: toEvidenceJson },
  markdown: { extension: "md", render: toEvidenceMarkdown },
  csv: { extension: "csv", render: toEvidenceCsv }
});

export function listEvidenceFormats() { return Object.keys(FORMATS); }

/** Render the document in one of `json`, `markdown`, `csv`. */
export function renderEvidence(bundle, format) {
  const entry = FORMATS[format];
  if (!entry) throw new Error(`Unknown evidence format: ${format}`);
  return entry.render(bundle);
}

/** Deterministic download name, e.g. `flowline-evidence-ccta-20261204-101500.json`. */
export function evidenceFileName(bundle, format) {
  const entry = FORMATS[format];
  if (!entry) throw new Error(`Unknown evidence format: ${format}`);
  const stamp = String(bundle.generatedAt).replace(/[-:]/g, "").replace(/\..*$/, "").replace("T", "-");
  return `flowline-evidence-${bundle.scenario}-${stamp}.${entry.extension}`;
}
