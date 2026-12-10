import {
  CATHETERS, CONTRAST_AGENTS, CONTRAST_VOLUME_STEP_ML, EVALUATION_CONDITIONS, IMAGING_CONDITIONS,
  createDefaultInput, estimateCoLMin, interpolateTemperature, isContrastVolumeStep, optimizeProtocol, simulate
} from "../shared/zero-d.mjs";
import { CROSS_VENDOR_DEMO_CONDITION_IDS, energyLadderRange, listCtTypes, patientAttenuationFactor, resolveImagingConditionId } from "../shared/imaging.mjs";
import { assessImageQuality, rankImagingConditions } from "../shared/image-quality.mjs";
import { GEOMETRIES } from "../shared/local-mixing.mjs";
import { BIFURCATION_CALIBRATIONS, getStenosisKernel } from "../shared/transfer-kernels.mjs";
import { assessStenosisRoi } from "../shared/stenosis-assessment.mjs";
import { liverPortalVeinDelayS } from "../shared/liver-dual-input.mjs";
import { HOME_METRIC_IDS, homeMetrics } from "../shared/home-metrics.mjs";
import { catalogEntries, catalogSummary } from "../shared/contrast-catalog.mjs";
import { referenceList, renderCitationMarker } from "../shared/citations.mjs";
import { bifurcationFamilyFor, scenarioValidation, validationPanelsFor } from "../shared/scenario-validation.mjs";
import { buildCrossVendorDemo, fixedDemoInput } from "../shared/cross-vendor-demo.mjs";
import { buildP2Report } from "../shared/p2-pipeline.mjs";
import { buildP3Report } from "../shared/p3-pipeline.mjs";
import { buildReferenceCase, evaluateAifCoupling, evaluateSolverConvergence, fieldSurrogateTrainingSeam, loadReproducibilityComparison, setReferenceArtifacts } from "../shared/cfd-reference.mjs";

// P5 committed OpenFOAM artifacts, fetched from web/p5/. A missing file leaves
// the contract on its labeled fallback, so the page still renders.
async function loadP5Artifacts() {
  const fetchText = async (path) => { try { const response = await fetch(path, { cache: "no-store" }); return response.ok ? await response.text() : null; } catch { return null; } };
  const [receipt, tecCsv, receiptRun2, inletTable] = await Promise.all([fetchText("./p5/receipt.json"), fetchText("./p5/cfd-tec.csv"), fetchText("./p5/receipt-run2.json"), fetchText("./p5/inlet-aif.table")]);
  setReferenceArtifacts({ receipt, tecCsv, receiptRun2, inletTable });
}
import { DEFAULT_LOCALE, createTranslator, isLocale } from "../shared/i18n.mjs";
import { DEFAULT_CARD_ID, UI_CARDS, getCard, nextCardId } from "../shared/ui-cards.mjs";
import { buildEvidenceBundle, evidenceFileName, listEvidenceFormats, renderEvidence } from "../shared/evidence-export.mjs";
import { mountFlowBanner } from "./flow-banner.mjs";

const $ = (id) => document.getElementById(id);
const defaults = createDefaultInput();
const STORAGE_KEY = "flowline.locale";
let locale = readStoredLocale();
let t = createTranslator(locale);
let candidateInput = null;
let lowRateCandidateInput = null;
// The last computed report objects, kept so the evidence export describes the
// same numbers the page is showing instead of recomputing a second time.
const lastReport = { result: null, imageQuality: null, p1: null, p2: null, p3: null, p5: null };

function readStoredLocale() {
  try {
    const stored = globalThis.localStorage?.getItem(STORAGE_KEY);
    return isLocale(stored) ? stored : DEFAULT_LOCALE;
  } catch { return DEFAULT_LOCALE; }
}
function persistLocale(value) {
  try { globalThis.localStorage?.setItem(STORAGE_KEY, value); } catch { /* storage may be unavailable */ }
}

function setOptions(id, entries) {
  $(id).innerHTML = entries.map(([value, label]) => `<option value="${value}">${label}</option>`).join("");
}
// The catalog is retained verbatim in the shared module. The selector intentionally
// exposes only agents with verified density at both temperature anchors: a model
// cannot invent a density for the catalog's blank cells.
const runnableAgents = Object.entries(CONTRAST_AGENTS).filter(([, agent]) => agent.densityGml[20] != null && agent.densityGml[37] != null);

// Agent and imaging option labels come from the shared engine (product names and
// detector/energy identifiers), so they are language-neutral and are built once.
// Rebuilding them per locale would reset the user's current selection.
function selectedImagingId() {
  // The range input stores a ladder index, not a physical kVp/keV value.
  return resolveImagingConditionId($("ct-type").value, currentEnergy());
}

// The energy slider is driven by the detector class's own discrete ladder: a
// kVp ladder for EID-CT and a keV ladder for PCCT. The ladder is not uniform in
// the real world (70/80/100/120/140 kVp), so the slider maps its integer index
// onto the ladder rather than pretending a linear range.
function energyLadderForCurrentType() {
  return energyLadderRange($("ct-type").value);
}
function populateEnergySlider({ preserve = true } = {}) {
  const range = energyLadderForCurrentType();
  const slider = $("tube-voltage");
  const previous = preserve ? range.steps[Number(slider.value)] : null;
  slider.min = "0";
  slider.max = String(range.steps.length - 1);
  slider.step = "1";
  const index = previous != null && range.steps.includes(previous) ? range.steps.indexOf(previous) : 0;
  slider.value = String(index);
  $("tube-voltage-hint").textContent = t("controls.tubeVoltageRange", { min: range.min, max: range.max, unit: range.unit });
}
function currentEnergy() {
  const range = energyLadderForCurrentType();
  return range.steps[Number($("tube-voltage").value)];
}
function setImagingSelection(imagingId) {
  const imaging = IMAGING_CONDITIONS[imagingId];
  if (!imaging) return;
  $("ct-type").value = imaging.ctType;
  const range = energyLadderForCurrentType();
  $("tube-voltage").min = "0";
  $("tube-voltage").max = String(range.steps.length - 1);
  $("tube-voltage").step = "1";
  $("tube-voltage").value = String(range.steps.indexOf(imaging.tubeVoltage));
  $("tube-voltage-hint").textContent = t("controls.tubeVoltageRange", { min: range.min, max: range.max, unit: range.unit });
}
function ctTypeOptions() {
  return listCtTypes().map((type) => [type.id, t(`ctType.${type.id}`)]);
}
const displayGeometries = () => Object.values(GEOMETRIES).filter((geometry) => !["stenosis_50", "stenosis_75"].includes(geometry.id));
function initOptionLists() {
  setOptions("agent", runnableAgents.map(([id, agent]) => [id, agent.name]));
  setOptions("ct-type", ctTypeOptions());
  setImagingSelection(defaults.imagingId);
  $("agent").value = defaults.agentId;
  // P6 exposes the three clinical stenosis intervals; older 50/75 aliases stay
  // only in the baseline fixtures and never appear as clinician-facing choices.
  setOptions("p1-geometry", [["", t("p1.geometryNone")], ...displayGeometries().map((g) => [g.id, t(`p1.geo.${g.id}`)])]);
}

function applyStaticText() {
  document.documentElement.lang = locale === "zh" ? "zh-CN" : "en";
  for (const node of document.querySelectorAll("[data-i18n]")) node.textContent = t(node.dataset.i18n);
  for (const node of document.querySelectorAll("[data-i18n-attr]")) {
    for (const pair of node.dataset.i18nAttr.split(",")) {
      const [attribute, key] = pair.split(":").map((part) => part.trim());
      node.setAttribute(attribute, t(key));
    }
  }
  for (const button of document.querySelectorAll("[data-locale]")) {
    const active = button.dataset.locale === locale;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  }
  // Rebuild the localized option lists (CT type, geometry) while preserving the
  // current selection: option VALUES stay language-neutral.
  const chosenType = $("ct-type").value;
  setOptions("ct-type", ctTypeOptions());
  $("ct-type").value = chosenType;
  const chosen = $("p1-geometry").value;
  setOptions("p1-geometry", [["", t("p1.geometryNone")], ...displayGeometries().map((g) => [g.id, t(`p1.geo.${g.id}`)])]);
  $("p1-geometry").value = chosen;
  // Breadcrumb labels are localized, so rebuild them with the new locale.
  renderBreadcrumbs();
}

function number(id) { return Number($(id).value); }
function setOutput(id, value) { $(id).textContent = value; }
function formatted(n, digits = 1) { return Number(n).toFixed(digits).replace(/\.0$/, ""); }

// --- Card navigation --------------------------------------------------------------
// One pane is visible at a time. The card list comes from shared/ui-cards.mjs so
// the same structure drives the Mini Program frontend. The current card is kept
// in memory (not persisted) so a reload starts at home, and the breadcrumb is
// rebuilt on every locale change because its labels are localized.
let activeCardId = DEFAULT_CARD_ID;

function renderBreadcrumbs() {
  const nav = $("breadcrumbs");
  const current = getCard(activeCardId) ?? getCard(DEFAULT_CARD_ID);
  nav.innerHTML = UI_CARDS.map((card) => {
    const active = card.id === current.id;
    return `<button type="button" class="crumb${active ? " active" : ""}" data-card="${card.id}" aria-current="${active ? "page" : "false"}">` +
      `<span class="crumb-index">${card.index}</span><span class="crumb-label">${t(card.titleKey)}</span></button>`;
  }).join("");
  for (const button of nav.querySelectorAll(".crumb")) {
    button.addEventListener("click", () => showCard(button.dataset.card));
  }
}

function showCard(cardId) {
  const card = getCard(cardId) ?? getCard(DEFAULT_CARD_ID);
  activeCardId = card.id;
  for (const pane of document.querySelectorAll(".card-pane[data-card]")) pane.hidden = pane.dataset.card !== card.id;
  renderBreadcrumbs();
  // The evidence export and the SNR fold read from the DOM, so re-render the
  // active card's panels when it becomes visible (P5/P6/P3 all render on refresh
  // already; this keeps the hidden panes' numbers fresh for the export).
  window.scrollTo({ top: 0, behavior: "auto" });
}

function readInput() {
  const scenario = $("scenario").value;
  // The dose control is 1 mL stepped; the slider enforces it and this guards the
  // contract if the DOM is driven programmatically.
  const contrastVolumeMl = number("contrast-volume");
  if (!isContrastVolumeStep(contrastVolumeMl)) throw new Error(`contrast volume ${contrastVolumeMl} mL is not a ${CONTRAST_VOLUME_STEP_ML} mL step`);
  const coSource = $("co-source").value;
  const patient = {
    sex: $("sex").value, heightCm: number("height"), weightKg: number("weight"), ageY: number("age"),
    heartRateBpm: 70, coSource, measuredCoLMin: coSource === "estimated_from_demographics" ? null : number("co"), cbvBasis: $("cbv-basis").value
  };
  return {
    scenario, evaluationId: scenario, imagingId: selectedImagingId(), agentId: $("agent").value,
    temperatureC: number("temperature"), rateMlS: number("rate"), contrastVolumeMl,
    salineVolumeMl: number("saline-volume"), catheter: CATHETERS[$("catheter").value], patient, durationS: 65, timestepS: 0.25
  };
}

function propertyAt(table, temp) { return interpolateTemperature(table, temp, "displayed contrast property"); }

function updateControls(input) {
  setOutput("temperature-out", `${input.temperatureC} °C`);
  setOutput("rate-out", formatted(input.rateMlS, 1));
  setOutput("contrast-volume-out", `${input.contrastVolumeMl} mL`);
  setOutput("saline-volume-out", `${input.salineVolumeMl} mL`);
  setOutput("height-out", `${input.patient.heightCm} cm`);
  setOutput("weight-out", `${input.patient.weightKg} kg`);
  setOutput("age-out", `${input.patient.ageY}`);

  const estimatedCo = estimateCoLMin(input.patient);
  if (input.patient.coSource === "estimated_from_demographics") {
    $("co").value = estimatedCo.toFixed(1); $("co").disabled = true;
  } else $("co").disabled = false;
  setOutput("co-out", `${formatted(number("co"), 1)} L/min`);

  const agent = CONTRAST_AGENTS[input.agentId];
  const imaging = IMAGING_CONDITIONS[input.imagingId];
  setOutput("tube-voltage-out", imaging.spectrum);
  $("calibration-note").textContent = t("calibration.note", { hu: imaging.huPerMgIMl, penalty: imaging.noisePenalty, cnr: imaging.cnrReferenceMin, status: t(`calibration.status.${imaging.calibrationStatus}`), version: imaging.calibrationVersion, date: imaging.calibrationDate });
  $("property-strip").innerHTML = `<span>${t("property.stripViscosity", { temperature: input.temperatureC, value: propertyAt(agent.viscosityMpaS, input.temperatureC).toFixed(2) })}</span><span>${t("property.stripDensity", { temperature: input.temperatureC, value: propertyAt(agent.densityGml, input.temperatureC).toFixed(3) })}</span><span>${agent.region}</span><span>${agent.sourceStatus.replace("_", " ")}</span>`;
}

function drawChart(result) {
  const svg = $("chart"); svg.replaceChildren();
  const W = 920, H = 390, L = 59, R = 18, T = 18, B = 44;
  const w = W - L - R, h = H - T - B;
  const duration = result.points.at(-1).tS;
  const aortaHu = result.points.map((p) => p.aorticMgMl * result.metadata.imaging.huPerMgIMl);
  const roi = result.points.map((p) => p.hu);
  const maxY = Math.max(400, Math.ceil(Math.max(...aortaHu, ...roi, result.metrics.targetHu) / 100) * 100);
  const x = (time) => L + (time / duration) * w;
  const y = (value) => T + h - (value / maxY) * h;
  const add = (tag, attrs, text = null) => { const node = document.createElementNS("http://www.w3.org/2000/svg", tag); Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, v)); if (text) node.textContent = text; svg.append(node); return node; };

  for (let tick = 0; tick <= maxY; tick += 100) { add("line", { x1: L, x2: W - R, y1: y(tick), y2: y(tick), class: "grid" }); add("text", { x: L - 10, y: y(tick) + 3.5, "text-anchor": "end" }, String(tick)); }
  for (let tick = 0; tick <= duration; tick += 10) { add("line", { x1: x(tick), x2: x(tick), y1: T, y2: H - B, class: "grid", opacity: ".55" }); add("text", { x: x(tick), y: H - 18, "text-anchor": "middle" }, t("chart.tickSeconds", { value: tick })); }
  add("line", { x1: L, x2: W - R, y1: y(result.metrics.targetHu), y2: y(result.metrics.targetHu), stroke: "var(--amber)", "stroke-width": "1.25", "stroke-dasharray": "5 5" });
  add("text", { x: W - R, y: y(result.metrics.targetHu) - 5, "text-anchor": "end", fill: "var(--amber)" }, t("chart.targetLabel", { value: result.metrics.targetHu }));
  add("line", { x1: L, x2: W - R, y1: H - B, y2: H - B, class: "axis" }); add("line", { x1: L, x2: L, y1: T, y2: H - B, class: "axis" });
  add("text", { x: 15, y: T + h / 2, transform: `rotate(-90 15 ${T + h / 2})`, "text-anchor": "middle" }, t("chart.axisY"));

  const path = (values) => values.map((v, i) => `${i ? "L" : "M"}${x(result.points[i].tS).toFixed(2)},${y(v).toFixed(2)}`).join(" ");
  add("path", { d: path(aortaHu), fill: "none", stroke: "var(--slate-9)", "stroke-width": "2" });
  const roiPath = path(roi);
  add("path", { d: `${roiPath} L${x(duration)},${y(0)} L${x(0)},${y(0)} Z`, fill: "var(--teal)", opacity: ".1" });
  add("path", { d: roiPath, fill: "none", stroke: "var(--teal)", "stroke-width": "3", "stroke-linejoin": "round" });
  add("circle", { cx: x(result.metrics.peakTimeS), cy: y(result.metrics.peakHu), r: 4, fill: "var(--teal)" });
  add("text", { x: Math.min(x(result.metrics.peakTimeS) + 8, W - 135), y: y(result.metrics.peakHu) - 9, fill: "var(--teal)", "font-weight": "500" }, t("chart.peakLabel", { hu: formatted(result.metrics.peakHu), time: formatted(result.metrics.peakTimeS) }));
  $("roi-label").textContent = result.metadata.evaluation.label;
}

function metric(label, value, helper, tone = "") { return `<div class="metric ${tone}"><span>${label}</span><strong>${value}</strong><em>${helper}</em></div>`; }
function renderMetrics(result) {
  const m = result.metrics; const p = m.contrastPressure;
  const safety = m.injectionSafety;
  // The sidebar is ten metrics, ordered by the shared registry so the page and
  // the evidence export agree. The SNR metric comes from the image-quality
  // module and the safety metric from the L1 pressure path (advisory only).
  const metrics = homeMetrics({ result, imageQuality: lastReport.imageQuality?.assessment ?? null });
  const helperFor = (id) => {
    switch (id) {
      case "roiPeak": return t("metric.roiPeakHelper", { label: result.metadata.evaluation.label, target: m.targetHu });
      case "timeToPeak": return t("metric.timeToPeakHelper");
      case "targetWindow": return t("metric.targetWindowHelper", { target: m.targetHu });
      case "totalIodine": return t("metric.totalIodineHelper");
      case "effectiveRate": return result.phasePlan[0].limited ? t("metric.rateClamped") : t("metric.rateConstant");
      case "systemPressure": return t("metric.systemPressureHelper", { catheter: formatted(p.catheterPsi) });
      case "cnrProxy": return t("metric.cnrHelper", { reference: result.metadata.imaging.cnrReferenceMin });
      case "snr": return t("metric.snrHelper");
      case "injectionSafety": return t("metric.safetyHelper");
      case "coCbv": return t("metric.coCbvHelper", { source: t(`metric.coSource.${result.metadata.coSource}`), cbv: formatted(Math.round(result.centralBloodVolumeMl)) });
      default: return "";
    }
  };
  const valueFor = (entry) => {
    if (entry.value == null) return "—";
    if (entry.id === "injectionSafety") return t(`metric.safety${entry.value[0].toUpperCase()}${entry.value.slice(1)}`);
    if (entry.id === "snr") return formatted(entry.value);
    return `${formatted(entry.value)}${entry.unit ? ` ${entry.unit}` : ""}`;
  };
  $("metrics").innerHTML = metrics.map((entry) => metric(t(entry.labelKey), valueFor(entry), helperFor(entry.id), entry.tone)).join("");
  $("property-state").innerHTML = [
    `<span>${t("property.contrastViscosity", { value: formatted(result.phasePlan[0].viscosityMpaS, 2), temp: result.metadata.contrast.temperatureC })}</span>`,
    `<span>${t("property.contrastDensity", { value: formatted(result.phasePlan[0].densityKgM3) })}</span>`,
    `<span>${t("property.salineViscosity", { regime: t(`regime.${m.salinePressure.catheterRegime}`) })}</span>`,
    `<span>${result.phasePlan[0].limited ? t("property.phaseClamped") : t("property.phaseBelow")}</span>`
  ].join("");
  $("contract").textContent = JSON.stringify({
    patient: { co_l_min: Number(result.coLMin.toFixed(2)), co_source: result.metadata.coSource, cbv_basis: result.metadata.cbvBasis },
    injection: { catheter: result.input.catheter.gauge, extension: `${result.input.extension.innerDiameterMm} mm × ${result.input.extension.lengthM} m`, pressure_limit_psi: 300 },
    imaging: { id: result.metadata.imaging.id, noise_penalty: result.metadata.imaging.noisePenalty, cnr_ref_min: result.metadata.imaging.cnrReferenceMin },
    display: { ww: result.metadata.evaluation.windowWidth, wl: result.metadata.evaluation.windowLevel, roi_sampling: result.metadata.evaluation.roiSampling }
  }, null, 2);
  $("phase-contrast").style.flex = result.phasePlan[0].durationS;
  $("phase-saline").style.flex = result.phasePlan[1].durationS;
  $("phase-contrast").textContent = t("phase.contrast", { duration: formatted(result.phasePlan[0].durationS) });
  $("phase-saline").textContent = t("phase.saline", { duration: formatted(result.phasePlan[1].durationS) });
  renderSafetyPanel(result);
}

// P7 item 5: the injection-safety indicators sit beside HU, CNR, and total
// pressure. Every value is advisory; the panel states so and never reads as a
// diagnosis. The risk level and the flags come from shared/injection-safety.mjs.
function renderSafetyPanel(result) {
  const safety = result.metrics.injectionSafety;
  const riskLabel = t(`metric.safety${safety.riskLevel[0].toUpperCase()}${safety.riskLevel.slice(1)}`);
  const flagText = safety.flags.length === 0 ? t("safety.rateWithin") : safety.flags.map((flag) => t(`safety.flag.${flag.id}`)).join(" ");
  $("safety").innerHTML = [
    figure(t("safety.gauge"), safety.gauge),
    figure(t("safety.plannedRate"), `${formatted(safety.plannedRateMlS, 1)} mL/s`),
    figure(t("safety.ratedMax"), safety.ratedMaxMlS == null ? "—" : `${formatted(safety.ratedMaxMlS, 1)} mL/s`),
    figure(t("safety.rateMargin"), safety.rateMarginMlS == null ? "—" : `${formatted(safety.rateMarginMlS, 1)} mL/s`),
    figure(t("safety.needleTip"), `${formatted(safety.needleTipPressurePsi)} psi`),
    figure(t("safety.pressureMargin"), `${formatted(safety.pressureMarginPsi)} psi`),
    figure(t("safety.riskLevel"), riskLabel),
    figure(t("safety.extravasation"), safety.extravasationRiskFraction == null ? "—" : `${(safety.extravasationRiskFraction * 100).toFixed(2)}%`)
  ].join("");
  $("safety").insertAdjacentHTML("beforeend", `<p class="iq-note">${flagText}</p><p class="iq-note">${t("safety.venflonNote")}</p>`);
}

// SNR / noise layer: HU alone is not a protocol recommendation, so this panel
// pairs the current condition's estimated noise and CNR with the anatomy window
// and ranks the discrete conditions within this model.
function renderImageQuality(result) {
  const evaluationId = result.metadata.evaluation.id;
  const attenuation = patientAttenuationFactor({ weightKg: result.input.patient.weightKg, detectorType: result.metadata.imaging.detectorType });
  const assessment = assessImageQuality({ peakHu: result.metrics.peakHu, imaging: result.metadata.imaging, evaluationId, attenuation });
  const ranked = rankImagingConditions({ peakRoiMgMl: result.metrics.peakRoiMgMl, evaluationId, weightKg: result.input.patient.weightKg });
  const best = ranked[0];
  // Labels are built from the localized CT-type name plus the registry spectrum,
  // so every registered condition renders without a per-condition locale key.
  const conditionLabel = (row) => `${t(`ctType.${row.ctType}`)} ${row.spectrum}`;
  $("iq-summary").innerHTML = [
    figure(t("iq.noise"), `${formatted(assessment.noiseHu)} HU`),
    figure(t("iq.cnr"), formatted(assessment.cnr)),
    figure(t("iq.window"), EVALUATION_CONDITIONS[evaluationId].label),
    figure(t("iq.recommended"), conditionLabel(best)),
    figure(t("iq.gateHu"), assessment.huPass ? t("iq.pass") : t("iq.fail")),
    figure(t("iq.gateCnr"), assessment.cnrPass ? t("iq.pass") : t("iq.fail")),
    figure(t("iq.gateNoise"), assessment.noisePass ? t("iq.pass") : t("iq.fail"))
  ].join("");
  // Suitable conditions stay visible; unsuitable ones are folded behind a
  // toggle so the page is not dominated by a long failing list.
  const rowHtml = (row, folded) => `<tr${folded ? ' class="iq-folded" hidden' : ""}>
    <td>${conditionLabel(row)}</td>
    <td>${formatted(row.noiseHu)}</td>
    <td>${formatted(row.cnr)}</td>
    <td class="${row.pass ? "ok" : "bad"}">${row.pass ? t("iq.suitable") : t("iq.notSuitable")}</td>
  </tr>`;
  const suitable = ranked.filter((row) => row.pass);
  const unsuitable = ranked.filter((row) => !row.pass);
  $("iq-table-body").innerHTML = [...suitable.map((row) => rowHtml(row, false)), ...unsuitable.map((row) => rowHtml(row, true))].join("");
  const toggle = $("iq-toggle");
  toggle.hidden = unsuitable.length === 0;
  toggle.dataset.count = String(unsuitable.length);
  toggle.setAttribute("aria-expanded", "false");
  toggle.textContent = t("iq.showAll", { count: unsuitable.length });
  $("iq-summary").insertAdjacentHTML("beforeend", `<p class="iq-note">${t("iq.unsuitableSummary", { count: unsuitable.length })}</p>`);
  lastReport.imageQuality = { assessment, ranked };
}

function refresh() {
  const input = readInput(); updateControls(input);
  // update after CO fallback changes its UI slider
  const result = simulate(readInput()); drawChart(result);
  lastReport.result = result;
  // The sidebar's SNR metric reads the image-quality assessment, so score the
  // image quality before the metrics render.
  renderImageQuality(result);
  renderMetrics(result);
  renderCatalogPanel();
  renderCrossVendorDemo();
  renderP2Panel();
  renderP5Panel();
  renderP6Panel(result);
  renderP3Panel();
}

const DEMO_COLORS = { eid_wide_detector_120: "var(--accent)", eid_wide_detector_80: "var(--amber)", pcct_cdte_70: "var(--teal)", pcct_deep_silicon_70: "var(--violet)" };

// P1 core deliverable: one fixed protocol + patient -> one concentration curve ->
// four HU curves (EID 120, EID 80, PCCT CdTe 70 keV, PCCT deep-silicon 70 keV).
function renderCrossVendorDemo() {
  const geometry = $("p1-geometry").value || null;
  const demo = buildCrossVendorDemo({ geometry });
  const svg = $("p1-chart"); svg.replaceChildren();
  const W = 920, H = 360, L = 59, R = 18, T = 18, B = 44;
  const w = W - L - R, h = H - T - B;
  const curves = demo.comparison;
  const duration = curves[0].curve.at(-1).tS;
  const maxY = Math.max(100, Math.ceil(Math.max(...curves.flatMap((c) => c.curve.map((p) => p.hu))) / 100) * 100);
  const x = (time) => L + (time / duration) * w;
  const y = (value) => T + h - (Math.max(0, value) / maxY) * h;
  const add = (tag, attrs, text = null) => { const node = document.createElementNS("http://www.w3.org/2000/svg", tag); Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, v)); if (text) node.textContent = text; svg.append(node); return node; };

  for (let tick = 0; tick <= maxY; tick += 100) { add("line", { x1: L, x2: W - R, y1: y(tick), y2: y(tick), class: "grid" }); add("text", { x: L - 10, y: y(tick) + 3.5, "text-anchor": "end" }, String(tick)); }
  for (let tick = 0; tick <= duration; tick += 10) { add("line", { x1: x(tick), x2: x(tick), y1: T, y2: H - B, class: "grid", opacity: ".55" }); add("text", { x: x(tick), y: H - 18, "text-anchor": "middle" }, t("chart.tickSeconds", { value: tick })); }
  add("line", { x1: L, x2: W - R, y1: H - B, y2: H - B, class: "axis" }); add("line", { x1: L, x2: L, y1: T, y2: H - B, class: "axis" });
  add("text", { x: 15, y: T + h / 2, transform: `rotate(-90 15 ${T + h / 2})`, "text-anchor": "middle" }, t("p1.axisY"));

  for (const entry of curves) {
    const color = DEMO_COLORS[entry.imagingId] ?? "var(--slate-12)";
    const d = entry.curve.map((p, i) => `${i ? "L" : "M"}${x(p.tS).toFixed(2)},${y(p.hu).toFixed(2)}`).join(" ");
    add("path", { d, fill: "none", stroke: color, "stroke-width": "2.5", "stroke-linejoin": "round" });
    add("circle", { cx: x(entry.peakTimeS), cy: y(entry.peakHu), r: 3.5, fill: color });
  }
  // Inline legend labels are also in the shared locale dictionary.
  let legendX = L;
  for (const entry of curves) {
    const color = DEMO_COLORS[entry.imagingId] ?? "var(--slate-12)";
    const labelText = t(`p1.condition.${entry.imagingId}`);
    add("line", { x1: legendX, x2: legendX + 20, y1: T + 8, y2: T + 8, stroke: color, "stroke-width": "3" });
    add("text", { x: legendX + 25, y: T + 12, fill: "var(--slate-11)" }, labelText);
    legendX += 34 + labelText.length * 8.2;
  }

  const geoLabel = geometry ? t(`p1.geo.${geometry}`) : null;
  $("p1-stage").textContent = geometry ? t("p1.stageMixed", { geometry: geoLabel }) : t("p1.stage0d");

  $("p1-table-body").innerHTML = demo.table.map((row) => `<tr>
    <td><span class="swatch" style="background:${DEMO_COLORS[row.imagingId] ?? "var(--slate-12)"}"></span>${t(`p1.condition.${row.imagingId}`)}</td>
    <td>${formatted(row.huPerMgIMl, 0)}</td>
    <td>${formatted(row.peakHu)}</td>
    <td>${formatted(row.peakTimeS)}</td>
    <td>${formatted(row.cnrProxyAtPeak)}</td>
    <td>${formatted(row.noisePenalty, 2)}</td>
  </tr>`).join("");
  lastReport.p1 = demo;
}

function figure(label, value) { return `<div class="p2-figure"><span>${label}</span><strong>${value}</strong></div>`; }

// P2 deterministic spine: STL cleaning receipt, variable-property transport,
// stratification, pulsatile differential, and the FDA-nozzle anchor.
function renderP2Panel() {
  let report;
  try { report = buildP2Report(); } catch (error) { $("p2-cleaning").innerHTML = `<p class="p2-boundary">${t("panel.error")}</p>`; console.error("P2 panel failed to build", error); return; }
  const m = report.metadata;

  $("p2-cleaning").innerHTML = [
    figure(t("p2.successRate"), `${(report.regression.successRate * 100).toFixed(0)}%`),
    figure(t("p2.caseCount"), `${report.regression.successes}/${report.regression.caseCount}`),
    figure(t("p2.negativeVolume"), String(report.cleaning.receipt.negativeVolumeCount)),
    figure(t("p2.triangles"), String(report.cleaning.receipt.triangleCount))
  ].join("");
  $("p2-regression-body").innerHTML = report.regression.cases.map((c) => `<tr>
    <td>${c.id}</td><td>${c.defect}</td>
    <td class="${c.success ? "ok" : "bad"}">${c.success ? t("p2.pass") : t("p2.fail")}</td>
  </tr>`).join("");

  $("p2-variable").innerHTML = [
    figure(t("p2.passivePeak"), `${formatted(report.variableProperty.passivePeakMgMl, 2)} mgI/mL`),
    figure(t("p2.variablePeak"), `${formatted(report.variableProperty.variablePeakMgMl, 2)} mgI/mL`),
    figure(t("p2.peakReduction"), `${(report.variableProperty.peakReduction * 100).toFixed(1)}%`),
    figure(t("p2.meanViscosity"), `${formatted(report.variableProperty.meanViscosityMpaS, 2)} mPa·s`)
  ].join("");
  $("p2-stratification").innerHTML = [
    figure(t("p2.interfaceMm"), `${formatted(report.stratification.interfaceMm, 2)} mm`),
    figure(t("p2.richBelow"), report.stratification.richLayerBelow ? "✓" : "—")
  ].join("");
  $("p2-pulsatile").innerHTML = [
    figure(t("p2.steadyPeak"), `${formatted(report.pulsatile.steady.instantaneousPeakHu)} HU`),
    figure(t("p2.pulsatilePeak"), `${formatted(report.pulsatile.pulsatile.instantaneousPeakHu)} HU`),
    figure(t("p2.pulsatilityIndex"), formatted(report.pulsatile.pulsatilityIndex, 2)),
    figure(t("p2.wss"), `${formatted(report.pulsatile.wss.timeAveragedPa, 2)} Pa`),
    figure(t("p2.pressureTimeAvg"), `${formatted(report.pulsatile.pressureDrop.timeAveragedPa, 1)} Pa`)
  ].join("");
  $("p2-nozzle").innerHTML = [
    figure(t("p2.nozzleDrop"), `${formatted(report.nozzle.pressureDropPsi)} psi`),
    figure(t("p2.nozzleJet"), `${formatted(report.nozzle.jetLengthMm)} mm`),
    figure(t("p2.nozzleVerdict"), report.nozzle.referenceVerdict === "within" ? t("p2.verdictWithin") : t("p2.verdictOutside"))
  ].join("");
  void m;
  lastReport.p2 = report;
}

// P6 shows compact clinician-facing calibration status, SCOPED to the current
// scenario's injection site (shared/scenario-validation.mjs). The actual receipt
// tables remain in the evidence export; P6 never brings a 3D solve into inverse
// search. A sub-panel the scenario does not validate is emptied and hidden.
function renderP6Panel(result) {
  const scenario = result.metadata.evaluation.id;
  const panels = validationPanelsFor(scenario);
  const show = (id) => panels.includes(id);
  const setPanel = (id, html) => { const node = $(id); node.hidden = !show(id); node.innerHTML = show(id) ? html : ""; };

  // Bifurcation: only the family this scenario's injection site validates.
  const family = bifurcationFamilyFor(scenario);
  if (family) {
    const calibration = BIFURCATION_CALIBRATIONS[family];
    const statusLabel = calibration.status === "calibrated_openfoam" ? t("p6.calibrated") : calibration.status;
    setPanel("p6-bifurcation", [
      figure(t("p6.bifurcationStatus"), statusLabel),
      figure(t("p6.caseCount"), `${calibration.caseCount}/${calibration.casePlan?.length ?? 0}`),
      figure(t("p6.kernelDelay"), `${formatted(calibration.delayS ?? 0, 3)} s`),
      figure(t("p6.kernelDispersion"), `${formatted(calibration.extraDispersionS ?? 0, 3)} s`),
      figure(t("p6.kernelAttenuation"), formatted(calibration.attenuation ?? 1, 3))
    ].join(""));
  } else setPanel("p6-bifurcation", "");

  // Stenosis: a coronary/arterial panel, shown only where the scenario validates it.
  if (show("p6-stenosis")) {
    const currentGeometry = $("p1-geometry").value;
    const stenosisId = ["stenosis_30_49", "stenosis_50_69", "stenosis_70_99"].includes(currentGeometry) ? currentGeometry : "stenosis_50_69";
    const stenosis = assessStenosisRoi({
      aif: result.points.map((point) => ({ tS: point.tS, mgIml: point.aorticMgMl })),
      gradeId: stenosisId,
      targetHu: result.metadata.evaluation.targetHu,
      huPerMgIMl: result.metadata.imaging.huPerMgIMl
    });
    setPanel("p6-stenosis", [
      figure(t("p6.stenosis"), getStenosisKernel(stenosisId).label),
      figure(t("p6.filling"), t(`p6.uniformity.${stenosis.downstreamSpatialFilling.uniformity}`)),
      figure(t("p6.pseudoRisk"), t(`p6.risk.${stenosis.downstreamSpatialFilling.pseudoFillingDefectRisk}`)),
      figure(t("p6.ctFfrBoundary"), "—")
    ].join(""));
  } else setPanel("p6-stenosis", "");

  // Liver: only under abdominal liver CTA.
  if (show("p6-liver")) { $("p6-liver").hidden = false; renderLiverPanel(result); } else setPanel("p6-liver", "");
  // The reference list is shown only when a panel actually cites it, so CCTA and
  // the other non-liver scenarios do not carry a list nothing points to.
  renderReferenceList(show("p6-liver"));
}

// The liver panel states precisely what is enabled (the injection protocol, which
// runs on the same L1 Hagen-Poiseuille path plus the hard pressure cutoff) and
// what is gated (the liver-bed enhancement prediction, a literature estimate).
// The estimate carries superscript citations resolving against the reference list.
function renderLiverPanel(result) {
  const dual = result.metadata.dualInput;
  const summary = result.metadata.liverDualInput;
  const refs = renderCitationMarker(referenceList().map((reference, index) => ({ index: index + 1, id: reference.id })), { group: true });
  if (!dual || !summary) {
    $("p6-liver").innerHTML = [
      figure(t("p6.liverHeading"), t("p6.liverEnabled")),
      figure(t("p6.liverGated"), t("p6.liverGated"))
    ].join("");
    return;
  }
  const p = summary.parameters;
  const gates = summary.gates.gates;
  const gate = (label, pass) => figure(label, pass ? t("p6.liverGatePass") : t("p6.liverGateFail"));
  $("p6-liver").innerHTML = [
    figure(t("p6.liverHeading"), t("p6.liverEnabled")),
    figure(t("p6.liverGated"), `${t("p6.liverEstimateNote")}${refs}`),
    figure(t("p6.liverArterialWeight"), formatted(p.arterialWeight, 2)),
    figure(t("p6.liverPortalWeight"), formatted(p.portalWeight, 2)),
    figure(t("p6.liverArterialDelay"), `${formatted(p.hepaticArterialDelayS, 1)} s`),
    figure(t("p6.liverPortalDelay"), `${formatted(liverPortalVeinDelayS(p), 1)} s`),
    figure(t("p6.liverArterialPhase"), `${formatted(summary.arterialPhasePeakTimeS, 1)} s`),
    figure(t("p6.liverPortalPhase"), `${formatted(summary.portalPhasePeakTimeS, 1)} s`),
    gate(t("p6.liverGateWeights"), gates.weightsSumToOne.pass),
    gate(t("p6.liverGateOrder"), gates.delayOrdering.pass),
    gate(t("p6.liverGatePhases"), gates.arterialBeforePortal.pass),
    gate(t("p6.liverGateMagnitude"), gates.magnitude.pass)
  ].join("");
}

// The reusable reference list: every citation marker in a panel resolves here.
// It is hidden when no panel cites it, so a scenario without citations does not
// carry an orphaned list.
function renderReferenceList(visible = true) {
  const node = $("p6-references");
  node.hidden = !visible;
  if (!visible) { $("reference-list").innerHTML = ""; return; }
  $("reference-list").innerHTML = referenceList().map((reference) => {
    const claim = t(`citation.claim.${reference.id}`);
    return `<li id="ref-${reference.id}"><span class="ref-short">${t(`citation.${reference.id}`)}</span><span class="ref-claim">${claim}</span></li>`;
  }).join("");
}

// P7 item 1: the contrast catalog with per-cell provenance and the registered
// EU-SmPC / operator-table conflicts. Conflicts are shown, never resolved
// silently: the EU main value is the one in the physics catalog.
function renderCatalogPanel() {
  const entries = catalogEntries();
  const summary = catalogSummary();
  $("catalog-summary").innerHTML = [
    figure(t("catalog.total"), String(summary.total)),
    figure(t("catalog.runnable"), String(summary.runnable)),
    figure(t("catalog.newlyAdded"), String(summary.newlyAdded)),
    figure(t("catalog.referenceOnly"), String(summary.referenceOnly)),
    figure(t("catalog.conflicts"), String(summary.conflictCount))
  ].join("");
  $("catalog-body").innerHTML = entries.map((entry) => {
    const provenanceLabels = [...new Set(Object.values(entry.provenance))].map((label) => t(`catalog.provenance.${label}`)).join(" / ");
    const badge = entry.newlyAdded ? ` <span class="new-badge">${t("catalog.newBadge")}</span>` : "";
    return `<tr>
      <td>${entry.name}${badge}</td>
      <td>${entry.genericName}</td>
      <td>${entry.iodineMgMl}</td>
      <td>${entry.viscosity37 == null ? "—" : formatted(entry.viscosity37, 1)}</td>
      <td>${entry.osmolality == null ? "—" : entry.osmolality}</td>
      <td>${provenanceLabels}</td>
      <td class="${entry.conflict ? "bad" : "ok"}">${entry.conflict ? t("catalog.conflictYes") : t("catalog.conflictNo")}</td>
      <td class="${entry.selectable ? "ok" : ""}">${entry.selectable ? t("catalog.selectableYes") : t("catalog.selectableNo")}</td>
    </tr>`;
  }).join("");
}

// P5 second compute layer: the machine-readable straight-tube CFD receipt.
// This panel exposes gates rather than representing the 0D receipt as a CFD run.
function renderP5Panel() {
  let result;
  try { result = buildReferenceCase(); }
  catch (error) { $("p5-cfd").innerHTML = `<p class="p2-boundary">${t("panel.error")}</p>`; console.error("P5 panel failed to build", error); return; }
  const solver = evaluateSolverConvergence(result.solver);
  const coupling = evaluateAifCoupling(result.coupling);
  const training = fieldSurrogateTrainingSeam(result);
  const repro = loadReproducibilityComparison(result);
  // A fixture run is never presented as a CFD solve: the gates are replaced by
  // an explicit provenance label when the committed receipt is absent.
  if (!result.provenance.real) { $("p5-cfd").innerHTML = `<p class="p2-boundary">${t("p5.fixtureOnly")}</p>`; lastReport.p5 = { result, solver, coupling, training, repro }; return; }
  $("p5-cfd").innerHTML = [
    figure(t("p5.meshGate"), String(result.mesh.receipt.negativeVolumeCount)),
    figure(t("p5.solverGate"), solver.pass ? t("p5.pass") : t("p5.fail")),
    figure(t("p5.peakTimeGate"), `${formatted(coupling.peakTimeErrorS, 2)} s`),
    figure(t("p5.reproducibility"), repro ? `${(repro.peakHuRelativeDifference * 100).toFixed(3)}%` : "—"),
    figure(t("p5.trainingSeam"), `${(training.comparison.amplitudeCorrectedPeakError * 100).toFixed(1)}%`)
  ].join("");
  lastReport.p5 = { result, solver, coupling, training, repro };
}

// P3 deterministic spine: the 0D regression surrogate (with gate numbers), the
// inverse optimizer's standard case set, the Test Bolus calibration, and the
// FNO + residual U-Net 3D field surrogate.
function renderP3Panel() {
  let report;
  try { report = buildP3Report({ imagingId: selectedImagingId() }); } catch (error) { $("p3-surrogate").innerHTML = `<p class="p2-boundary">${t("panel.error")}</p>`; console.error("P3 panel failed to build", error); return; }

  $("p3-surrogate").innerHTML = [
    figure(t("p3.gatePeakErr"), `${(report.surrogate.heldOut.maxPeakRelErr * 100).toFixed(1)}% ${t("p3.gatePeakLimit")}`),
    figure(t("p3.peakErrMean"), `${(report.surrogate.heldOut.meanPeakRelErr * 100).toFixed(2)}%`),
    figure(t("p3.gateInference"), `${report.surrogate.inferenceMs.toFixed(3)} ms ${t("p3.gateInferenceLimit")}`),
    figure(t("p3.trainingCount"), String(report.surrogate.trainingCount)),
    figure(t("p3.routeRegression"), report.surrogate.route)
  ].join("");

  $("p3-inverse").innerHTML = [
    figure(t("p3.inverseHitRate"), `${(report.inverse.standardCaseSet.hitRate * 100).toFixed(0)}%`),
    figure(t("p3.inverseMaxRounds"), `${report.inverse.standardCaseSet.maxRoundsUsed}/20`),
    figure(t("p3.inverseIodineSaving"), `${(report.inverse.standardCaseSet.iodineSavingFraction * 100).toFixed(1)}%`),
    figure(t("p3.inverseCaseCount"), String(report.inverse.standardCaseSet.caseCount))
  ].join("");
  $("p3-inverse-body").innerHTML = report.inverse.solutions.map((s) => `<tr>
    <td>${s.id}</td>
    <td class="${s.feasible ? "ok" : "bad"}">${s.feasible ? t("p3.caseFeasible") : t("p3.caseInfeasible")}</td>
    <td>${s.feasible ? `${formatted(s.prediction.peakHu, 0)} HU` : "—"}</td>
    <td>${s.roundsUsed}</td>
  </tr>`).join("");

  const fit = report.calibration.fit;
  const pred = report.calibration.prediction;
  $("p3-calibration").innerHTML = [
    figure(t("p3.calibratedErr"), `${formatted(pred.calibrated.peakTimeErrS, 2)} s`),
    figure(t("p3.uncalibratedErr"), `${formatted(pred.uncalibrated.peakTimeErrS, 2)} s`),
    figure(t("p3.fittedCo"), `${formatted(fit.parameters.coLMin, 2)} L/min`),
    figure(t("p3.fitResidual"), `${formatted(fit.residual.rmsMgMl, 3)} mgI/mL`)
  ].join("");

  $("p3-field-route").innerHTML = [
    figure(t("p3.routeFno"), report.fieldSurrogate.metadata.route)
  ].join("");
  $("p3-field-body").innerHTML = report.fieldSurrogate.families.map((f) => `<tr>
    <td>${t(`p3.family.${f.family}`)}</td>
    <td>${formatted(f.fnoMaxErr, 3)}</td>
    <td>${formatted(f.hybridMaxErr, 3)}</td>
    <td>${(f.recoveredFraction * 100).toFixed(0)}%</td>
  </tr>`).join("");

  const acq = report.acquisition.modeContrast;
  $("p3-acquisition").innerHTML = [
    figure(t("p3.acqProspective"), `${formatted(acq.prospectivePeakHu)} HU`),
    figure(t("p3.acqAxial"), `${formatted(acq.axialPeakHu)} HU`),
    figure(t("p3.acqDelta"), `${formatted(acq.peakHuDelta)} HU`),
    figure(t("p3.acqModeNote"), `×${formatted(acq.peakHuRatio, 2)}`)
  ].join("");
  $("p3-acquisition-body").innerHTML = report.acquisition.protocols.map((p) => `<tr>
    <td>${p.id}</td>
    <td>${p.oemClass}</td>
    <td>${p.spectrum}</td>
    <td>${p.acquisitionMode}</td>
    <td>${formatted(p.huFactor, 2)}</td>
  </tr>`).join("");
  lastReport.p3 = report;
}

function applyInput(input) {
  $("scenario").value = input.scenario; setImagingSelection(input.imagingId); $("agent").value = input.agentId;
  $("temperature").value = input.temperatureC; $("rate").value = input.rateMlS; $("contrast-volume").value = input.contrastVolumeMl; $("saline-volume").value = input.salineVolumeMl;
  $("catheter").value = input.catheter.gauge; $("sex").value = input.patient.sex; $("height").value = input.patient.heightCm; $("weight").value = input.patient.weightKg; $("age").value = input.patient.ageY;
  $("co-source").value = input.patient.coSource; $("co").value = input.patient.measuredCoLMin ?? 5; $("cbv-basis").value = input.patient.cbvBasis; refresh();
}

function setLocale(next) {
  if (!isLocale(next)) return;
  locale = next; t = createTranslator(locale); persistLocale(locale);
  applyStaticText(); refresh();
  if (!$('candidate').hidden) renderCandidates();
}

$("ct-type").addEventListener("change", () => { populateEnergySlider(); refresh(); });
$("tube-voltage").addEventListener("input", refresh);
$("controls").addEventListener("input", refresh);
$("controls").addEventListener("change", refresh);
$("p1-geometry").addEventListener("change", renderCrossVendorDemo);
$("reset").addEventListener("click", () => { applyInput(defaults); $("candidate").hidden = true; });
function renderCandidates() {
  const input = readInput(); const targetHu = EVALUATION_CONDITIONS[input.scenario].targetHu;
  const iodineProposal = optimizeProtocol(input, { targetHu, minimumPlatformS: 4, objective: "least_iodine" });
  const rateProposal = optimizeProtocol(input, { targetHu, minimumPlatformS: 4, objective: "least_rate" });
  candidateInput = iodineProposal.result.input;
  lowRateCandidateInput = rateProposal.result.input;
  $("candidate").hidden = false;
  const copy = (proposal) => t("candidate.copy", {
    rate: formatted(proposal.result.input.rateMlS, 1), volume: proposal.result.input.contrastVolumeMl,
    iodine: formatted(proposal.result.metrics.totalIodineG), peak: formatted(proposal.result.metrics.peakHu),
    window: formatted(proposal.platformS)
  });
  $("candidate-copy").textContent = copy(iodineProposal);
  $("candidate-low-rate-copy").textContent = copy(rateProposal);
}
$("optimize").addEventListener("click", renderCandidates);
$("optimize-low-rate").addEventListener("click", renderCandidates);
$("apply-candidate").addEventListener("click", () => { if (candidateInput) applyInput(candidateInput); });
$("apply-low-rate-candidate").addEventListener("click", () => { if (lowRateCandidateInput) applyInput(lowRateCandidateInput); });
// Fold / unfold the unsuitable SNR rows without recomputing the panel.
$("iq-toggle").addEventListener("click", () => {
  const button = $("iq-toggle");
  const expanded = button.getAttribute("aria-expanded") === "true";
  for (const row of document.querySelectorAll("#iq-table-body tr.iq-folded")) row.hidden = expanded;
  button.setAttribute("aria-expanded", String(!expanded));
  button.textContent = expanded ? t("iq.showAll", { count: Number(button.dataset.count) }) : t("iq.hideAll");
});
// Evidence export: the detailed engineering tables converge into one document
// and leave the page as JSON / Markdown / CSV instead of lengthening the page.
function currentEvidenceBundle() {
  if (!lastReport.result) return null;
  return buildEvidenceBundle({
    locale, t, result: lastReport.result,
    imageQuality: lastReport.imageQuality, p1: lastReport.p1,
    p2: lastReport.p2, p3: lastReport.p3, p5: lastReport.p5,
    boundary: [t("iq.boundary"), t("p2.boundary"), t("p3.boundary"), t("p5.boundary"), t("footer.text")]
  });
}
function downloadEvidence(format) {
  const bundle = currentEvidenceBundle();
  const status = $("export-status");
  if (!bundle) { status.textContent = t("panel.error"); return; }
  const name = evidenceFileName(bundle, format);
  const blob = new Blob([renderEvidence(bundle, format)], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url; anchor.download = name;
  document.body.append(anchor); anchor.click(); anchor.remove();
  URL.revokeObjectURL(url);
  status.textContent = t("export.downloaded", { name });
}
const EXPORT_BUTTONS = { "export-json": "json", "export-markdown": "markdown", "export-csv": "csv" };
for (const [id, format] of Object.entries(EXPORT_BUTTONS)) {
  if (listEvidenceFormats().includes(format)) $(id).addEventListener("click", () => downloadEvidence(format));
}
for (const button of document.querySelectorAll("[data-locale]")) {
  button.addEventListener("click", () => setLocale(button.dataset.locale));
}

// Expose a tiny hook so an automated headless check can switch language and read back.
globalThis.__flowline = {
  setLocale, getLocale: () => locale, refresh, buildEvidence: currentEvidenceBundle, renderEvidence,
  showCard, getCard: () => activeCardId, cardIds: () => UI_CARDS.map((card) => card.id), nextCardId
};

// Breadcrumb keyboard navigation: left/right arrows move one card with wrap.
document.addEventListener("keydown", (event) => {
  const target = event.target;
  if (target instanceof Element && target.closest("input, select, textarea")) return;
  if (event.key === "ArrowRight") showCard(nextCardId(activeCardId, 1));
  else if (event.key === "ArrowLeft") showCard(nextCardId(activeCardId, -1));
});

// Load the committed CFD artifacts before the first render so the P5 panel is
// never briefly shown as a fixture. A failed fetch leaves the labeled fallback.
await loadP5Artifacts();
// Presentation-only handle: lets a headless check confirm the banner mesh exists
// and responds to the pointer. It carries no calculation state.
globalThis.__flowlineBanner = await mountFlowBanner().catch(() => null);
initOptionLists();
applyStaticText();
showCard(DEFAULT_CARD_ID);
refresh();
