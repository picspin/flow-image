import {
  CATHETERS, CONTRAST_AGENTS, EVALUATION_CONDITIONS, IMAGING_CONDITIONS,
  createDefaultInput, estimateCoLMin, optimizeProtocol, simulate
} from "../shared/zero-d.mjs";

const $ = (id) => document.getElementById(id);
const defaults = createDefaultInput();
let candidateInput = null;

function setOptions(id, map) {
  $(id).innerHTML = Object.values(map).map((item) => `<option value="${item.id}">${item.label ?? item.name}</option>`).join("");
}
// The catalog is retained verbatim in the shared module. The selector intentionally
// exposes only agents with verified density at both temperature anchors: a model
// cannot invent a density for the catalog's blank cells.
const runnableAgents = Object.fromEntries(Object.entries(CONTRAST_AGENTS).filter(([, agent]) => agent.densityGml[20] != null && agent.densityGml[37] != null));
setOptions("agent", runnableAgents);
setOptions("imaging", IMAGING_CONDITIONS);
$("agent").value = defaults.agentId;
$("imaging").value = defaults.imagingId;

function number(id) { return Number($(id).value); }
function setOutput(id, value) { $(id).textContent = value; }
function formatted(n, digits = 1) { return Number(n).toFixed(digits).replace(/\.0$/, ""); }

function readInput() {
  const scenario = $("scenario").value;
  const coSource = $("co-source").value;
  const patient = {
    sex: $("sex").value, heightCm: number("height"), weightKg: number("weight"), ageY: number("age"),
    heartRateBpm: 70, coSource, measuredCoLMin: coSource === "estimated_from_demographics" ? null : number("co"), cbvBasis: $("cbv-basis").value
  };
  return {
    scenario, evaluationId: scenario, imagingId: $("imaging").value, agentId: $("agent").value,
    temperatureC: number("temperature"), rateMlS: number("rate"), contrastVolumeMl: number("contrast-volume"),
    salineVolumeMl: number("saline-volume"), catheter: CATHETERS[$("catheter").value], patient, durationS: 65, timestepS: 0.25
  };
}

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
  $("calibration-note").textContent = `${imaging.huPerMgIMl} HU/(mgI/mL) · noise penalty ${imaging.noisePenalty} · CNR reference ≥ ${imaging.cnrReferenceMin}. Calibration values are illustrative placeholders.`;
  $("property-strip").innerHTML = `<span>μ @ ${input.temperatureC}°C: ${propertyAt(agent.viscosityMpaS, input.temperatureC).toFixed(2)} mPa·s</span><span>ρ @ ${input.temperatureC}°C: ${propertyAt(agent.densityGml, input.temperatureC).toFixed(3)} g/mL</span><span>${agent.region}</span><span>${agent.sourceStatus.replace("_", " ")}</span>`;
}

function propertyAt(table, temp) { return table[20] + ((temp - 20) / 17) * (table[37] - table[20]); }

function drawChart(result) {
  const svg = $("chart"); svg.replaceChildren();
  const W = 920, H = 390, L = 59, R = 18, T = 18, B = 44;
  const w = W - L - R, h = H - T - B;
  const duration = result.points.at(-1).tS;
  const aortaHu = result.points.map((p) => p.aorticMgMl * result.metadata.imaging.huPerMgIMl);
  const roi = result.points.map((p) => p.hu);
  const maxY = Math.max(400, Math.ceil(Math.max(...aortaHu, ...roi, result.metrics.targetHu) / 100) * 100);
  const x = (t) => L + (t / duration) * w;
  const y = (v) => T + h - (v / maxY) * h;
  const add = (tag, attrs, text = null) => { const node = document.createElementNS("http://www.w3.org/2000/svg", tag); Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, v)); if (text) node.textContent = text; svg.append(node); return node; };

  for (let tick = 0; tick <= maxY; tick += 100) { add("line", { x1: L, x2: W - R, y1: y(tick), y2: y(tick), class: "grid" }); add("text", { x: L - 10, y: y(tick) + 3.5, "text-anchor": "end" }, String(tick)); }
  for (let tick = 0; tick <= duration; tick += 10) { add("line", { x1: x(tick), x2: x(tick), y1: T, y2: H - B, class: "grid", opacity: ".55" }); add("text", { x: x(tick), y: H - 18, "text-anchor": "middle" }, `${tick}s`); }
  add("line", { x1: L, x2: W - R, y1: y(result.metrics.targetHu), y2: y(result.metrics.targetHu), stroke: "#d58a2d", "stroke-width": "1.25", "stroke-dasharray": "5 5" });
  add("text", { x: W - R, y: y(result.metrics.targetHu) - 5, "text-anchor": "end", fill: "#a56619" }, `${result.metrics.targetHu} HU target`);
  add("line", { x1: L, x2: W - R, y1: H - B, y2: H - B, class: "axis" }); add("line", { x1: L, x2: L, y1: T, y2: H - B, class: "axis" });
  add("text", { x: 15, y: T + h / 2, transform: `rotate(-90 15 ${T + h / 2})`, "text-anchor": "middle" }, "enhancement (HU)");

  const path = (values) => values.map((v, i) => `${i ? "L" : "M"}${x(result.points[i].tS).toFixed(2)},${y(v).toFixed(2)}`).join(" ");
  add("path", { d: path(aortaHu), fill: "none", stroke: "#8d9c99", "stroke-width": "2" });
  const roiPath = path(roi);
  add("path", { d: `${roiPath} L${x(duration)},${y(0)} L${x(0)},${y(0)} Z`, fill: "#087c73", opacity: ".1" });
  add("path", { d: roiPath, fill: "none", stroke: "#087c73", "stroke-width": "3", "stroke-linejoin": "round" });
  add("circle", { cx: x(result.metrics.peakTimeS), cy: y(result.metrics.peakHu), r: 4, fill: "#087c73" });
  add("text", { x: Math.min(x(result.metrics.peakTimeS) + 8, W - 135), y: y(result.metrics.peakHu) - 9, fill: "#087c73", "font-weight": "500" }, `${formatted(result.metrics.peakHu)} HU · ${formatted(result.metrics.peakTimeS)} s`);
  $("roi-label").textContent = result.metadata.evaluation.label;
}

function metric(label, value, helper, tone = "") { return `<div class="metric ${tone}"><span>${label}</span><strong>${value}</strong><em>${helper}</em></div>`; }
function renderMetrics(result) {
  const m = result.metrics; const p = m.contrastPressure;
  const pressureTone = p.totalPsi >= 299.9 ? "warning" : "good";
  const cnrTone = m.cnrSatisfiesSoftConstraint ? "good" : "warning";
  $("metrics").innerHTML = [
    metric("ROI peak", `${formatted(m.peakHu)} HU`, `${result.metadata.evaluation.label} · target ${m.targetHu} HU`, m.peakHu >= m.targetHu ? "good" : "warning"),
    metric("Time to peak", `${formatted(m.peakTimeS)} s`, "from injection start"),
    metric("Target window", `${formatted(m.timeAboveTargetS)} s`, `≥ ${m.targetHu} HU`),
    metric("Total iodine", `${formatted(m.totalIodineG)} gI`, "contrast phase only"),
    metric("Effective contrast rate", `${formatted(m.effectiveContrastRateMlS, 2)} mL/s`, `${result.phasePlan[0].limited ? "pressure-clamped" : "constant-flow"}`),
    metric("System pressure", `${formatted(p.totalPsi)} psi`, `catheter ${formatted(p.catheterPsi)} · extension ${formatted(p.extensionPsi)} · minor ${formatted(p.minorPsi)}`, pressureTone),
    metric("CNR proxy", `${formatted(m.cnrProxyAtPeak)}`, `reference ≥ ${result.metadata.imaging.cnrReferenceMin}`, cnrTone),
    metric("CO / CBV", `${formatted(result.coLMin, 1)} L/min`, `${result.metadata.coSource} · ${formatted(result.centralBloodVolumeMl)} mL (${result.metadata.cbvBasis})`)
  ].join("");
  $("property-state").innerHTML = `<span>contrast μ: ${formatted(result.phasePlan[0].viscosityMpaS, 2)} mPa·s @ ${result.metadata.contrast.temperatureC}°C</span><span>contrast ρ: ${formatted(result.phasePlan[0].densityKgM3)} kg/m³</span><span>saline μ: 0.70 mPa·s → ${m.salinePressure.catheterRegime}</span><span>contrast phase: ${result.phasePlan[0].limited ? "300 psi hard-clamped" : "below pressure limit"}</span>`;
  $("contract").textContent = JSON.stringify({
    patient: { co_l_min: Number(result.coLMin.toFixed(2)), co_source: result.metadata.coSource, cbv_basis: result.metadata.cbvBasis },
    injection: { catheter: result.input.catheter.gauge, extension: `${result.input.extension.innerDiameterMm} mm × ${result.input.extension.lengthM} m`, pressure_limit_psi: 300 },
    imaging: { id: result.metadata.imaging.id, noise_penalty: result.metadata.imaging.noisePenalty, cnr_ref_min: result.metadata.imaging.cnrReferenceMin },
    display: { ww: result.metadata.evaluation.windowWidth, wl: result.metadata.evaluation.windowLevel, roi_sampling: result.metadata.evaluation.roiSampling }
  }, null, 2);
  $("phase-contrast").style.flex = result.phasePlan[0].durationS;
  $("phase-saline").style.flex = result.phasePlan[1].durationS;
  $("phase-contrast").textContent = `contrast · ${formatted(result.phasePlan[0].durationS)} s`;
  $("phase-saline").textContent = `saline · ${formatted(result.phasePlan[1].durationS)} s`;
}

function refresh() {
  const input = readInput(); updateControls(input);
  // update after CO fallback changes its UI slider
  const result = simulate(readInput()); drawChart(result); renderMetrics(result);
}

function applyInput(input) {
  $("scenario").value = input.scenario; $("imaging").value = input.imagingId; $("agent").value = input.agentId;
  $("temperature").value = input.temperatureC; $("rate").value = input.rateMlS; $("contrast-volume").value = input.contrastVolumeMl; $("saline-volume").value = input.salineVolumeMl;
  $("catheter").value = input.catheter.gauge; $("sex").value = input.patient.sex; $("height").value = input.patient.heightCm; $("weight").value = input.patient.weightKg; $("age").value = input.patient.ageY;
  $("co-source").value = input.patient.coSource; $("co").value = input.patient.measuredCoLMin ?? 5; $("cbv-basis").value = input.patient.cbvBasis; refresh();
}

$("controls").addEventListener("input", refresh);
$("controls").addEventListener("change", refresh);
$("reset").addEventListener("click", () => { applyInput(defaults); $("candidate").hidden = true; });
$("optimize").addEventListener("click", () => {
  const input = readInput(); const targetHu = EVALUATION_CONDITIONS[input.scenario].targetHu;
  const proposal = optimizeProtocol(input, { targetHu, minimumPlatformS: 4 });
  candidateInput = proposal.result.input;
  $("candidate").hidden = false;
  $("candidate-copy").textContent = `${formatted(candidateInput.rateMlS, 1)} mL/s × ${candidateInput.contrastVolumeMl} mL; ${formatted(proposal.result.metrics.totalIodineG)} gI; peak ${formatted(proposal.result.metrics.peakHu)} HU; target window ${formatted(proposal.result.metrics.timeAboveTargetS)} s. The score includes the imaging noise/CNR soft constraint.`;
});
$("apply-candidate").addEventListener("click", () => { if (candidateInput) applyInput(candidateInput); });
refresh();
