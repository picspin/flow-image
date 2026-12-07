import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  buildReferenceCase, CFD_ACCEPTANCE, evaluateAifCoupling, evaluateSolverConvergence, setReferenceArtifacts
} from "../shared/cfd-reference.mjs";

assert.equal(process.argv.length, 3, "usage: node scripts/check-fresh-cfd.mjs SOLVER_OUTPUT_DIR");
const dir = resolve(process.argv[2]);
const receipt = JSON.parse(readFileSync(join(dir, "receipt.json"), "utf8"));
const tecCsv = readFileSync(join(dir, "cfd-tec.csv"), "utf8");
const inletTable = readFileSync(new URL("../container/p5/case/0/inlet-aif.table", import.meta.url), "utf8");
assert.equal(receipt.geometry, "straight");
assert.equal(receipt.mesher, "blockMesh");
assert.equal(receipt.mesh.meshOk, true, "generated checkMesh receipt must pass");
assert.equal(receipt.solver.application, "icoFoam");
assert.ok(receipt.solver.timeSteps > 0 && receipt.solver.executionTimeS > 0);
setReferenceArtifacts({ receipt, tecCsv, inletTable });
const run = buildReferenceCase();
assert.equal(run.provenance.real, true, "fixture fallback must fail CI");
assert.equal(run.mesh.gate.pass, true);
assert.equal(evaluateSolverConvergence(run.solver).pass, true);
assert.equal(run.coupling.inletTableVerified, true);
assert.equal(evaluateAifCoupling(run.coupling).pass, true);
assert.ok(run.tec.points.length > 20 && run.tec.points.every(p => Number.isFinite(p.cfdOutletMgIml) && p.cfdOutletMgIml >= 0));
const reference = JSON.parse(readFileSync(new URL("../container/p5/reference-run/receipt.json", import.meta.url), "utf8"));
const relativePeakError = Math.abs(run.tec.cfdPeak.value - reference.tec.peakMgIml) / reference.tec.peakMgIml;
assert.ok(relativePeakError <= CFD_ACCEPTANCE.reproduciblePeakHuRel, `relative peak drift: ${relativePeakError}`);
console.log(JSON.stringify({
  kind: "straight-tube numerical regression",
  physicsScope: "synthetic geometry; not clinical validation",
  samples: run.tec.points.length,
  cfdPeakMgIml: run.tec.cfdPeak.value,
  peakTimeErrorS: run.coupling.peakTimeErrorS,
  relativePeakError,
  finalResidual: run.solver.finalResidual
}, null, 2));
