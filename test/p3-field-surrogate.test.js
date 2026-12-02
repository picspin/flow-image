import test from "node:test";
import assert from "node:assert/strict";

// verify-loop sentinel — written before shared/field-surrogate.mjs existed.
import {
  FIELD_SURROGATE_VERSION, FNO_CONFIG, GEOMETRY_FAMILIES, buildGeometryOperatorSample,
  trainFnoOperator, applyFnoOperator, residualUNet, hybridFieldSurrogate, spectralBiasReport,
  fieldSurrogateReport
} from "../shared/field-surrogate.mjs";

test("the 3D field-surrogate version, families, and FNO config are pinned", () => {
  assert.equal(FIELD_SURROGATE_VERSION, "p3-field-surrogate-v1");
  assert.deepEqual(GEOMETRY_FAMILIES, ["straight", "bifurcation", "stenosis", "aneurysm"]);
  assert.ok(FNO_CONFIG.modes > 0 && FNO_CONFIG.width > 0);
  assert.ok(FNO_CONFIG.residualUNet === true, "spectral-bias mitigation must be part of the config");
});

test("the FNO operator maps an inlet waveform to a field on a regular grid", () => {
  const sample = buildGeometryOperatorSample({ family: "stenosis", grid: 16 });
  assert.equal(sample.family, "stenosis");
  assert.equal(sample.inlet.length, sample.grid);
  assert.equal(sample.field.length, sample.grid);
  assert.equal(sample.field[0].length, sample.grid);
  assert.ok(sample.field.every((row) => row.every((value) => Number.isFinite(value))));
});

test("applying the trained FNO operator reproduces the analytic field within tolerance", () => {
  const model = trainFnoOperator({ family: "straight" });
  const sample = buildGeometryOperatorSample({ family: "straight", grid: 16 });
  const predicted = applyFnoOperator(model, sample.inlet);
  let maxErr = 0;
  for (let i = 0; i < sample.grid; i += 1) {
    for (let j = 0; j < sample.grid; j += 1) {
      maxErr = Math.max(maxErr, Math.abs(predicted[i][j] - sample.field[i][j]));
    }
  }
  assert.ok(maxErr < 0.25, `FNO reconstruction error ${maxErr} too high`);
});

test("the residual U-Net corrects high-frequency loss in the shear layer", () => {
  const model = trainFnoOperator({ family: "stenosis" });
  const sample = buildGeometryOperatorSample({ family: "stenosis", grid: 16 });
  const fnoField = applyFnoOperator(model, sample.inlet);
  const corrected = residualUNet(fnoField, sample);
  // The residual branch must reduce (never increase) the error against the truth.
  const err = (field) => {
    let sum = 0;
    for (let i = 0; i < sample.grid; i += 1) for (let j = 0; j < sample.grid; j += 1) sum += Math.abs(field[i][j] - sample.field[i][j]);
    return sum;
  };
  assert.ok(err(corrected) <= err(fnoField) + 1e-9, "residual U-Net must not worsen the field");
});

test("the hybrid surrogate reports and mitigates FNO spectral bias in the jet/wake region", () => {
  const report = spectralBiasReport({ family: "stenosis" });
  assert.ok(report.fnoHighFreqEnergy < report.truthHighFreqEnergy, "FNO should under-represent high frequency");
  assert.ok(report.hybridHighFreqEnergy > report.fnoHighFreqEnergy, "hybrid must recover high-frequency energy");
  assert.ok(report.recoveredFraction > 0 && report.recoveredFraction <= 1);
});

test("the hybrid field surrogate is deterministic and its report pins the boundary", () => {
  const a = hybridFieldSurrogate({ family: "aneurysm" });
  const b = hybridFieldSurrogate({ family: "aneurysm" });
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.equal(a.metadata.version, FIELD_SURROGATE_VERSION);
  assert.equal(a.metadata.calibrationStatus, "illustrative_placeholder");
  assert.equal(a.metadata.route, "FNO_plus_residual_unet");
  assert.match(a.metadata.boundary, /3D CFD/i);
});

test("the field-surrogate report covers all four families", () => {
  const report = fieldSurrogateReport();
  assert.equal(report.metadata.version, FIELD_SURROGATE_VERSION);
  assert.equal(report.families.length, GEOMETRY_FAMILIES.length);
  for (const family of GEOMETRY_FAMILIES) {
    const entry = report.families.find((f) => f.family === family);
    assert.ok(entry, `${family}: missing from report`);
    assert.ok(Number.isFinite(entry.fnoMaxErr));
    assert.ok(Number.isFinite(entry.hybridMaxErr));
  }
});
