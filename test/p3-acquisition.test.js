import test from "node:test";
import assert from "node:assert/strict";

// verify-loop sentinel — written before shared/acquisition-protocol.mjs existed.
import {
  ACQUISITION_PROTOCOL_VERSION, ACQUISITION_MODES, ACQUISITION_MODE_REGISTRY,
  OEM_SCAN_PROTOCOLS, BASELINE_PROTOCOL_ID, getAcquisitionMode, getScanProtocol, listScanProtocols,
  protocolHuFactor, acquisitionModeIndex, applyAcquisitionTemporalBlur,
  protocolConcentrationToHu, compareProtocols, acquisitionModeContrast
} from "../shared/acquisition-protocol.mjs";
import { concentrationToHu, getImagingCondition } from "../shared/imaging.mjs";

test("the acquisition-protocol version and the discrete mode set are pinned", () => {
  assert.equal(ACQUISITION_PROTOCOL_VERSION, "p3-acquisition-v1");
  assert.deepEqual(ACQUISITION_MODES, ["dual_source_high_pitch_prospective", "wide_detector_one_beat_axial", "single_source_helical"]);
  for (const modeId of ACQUISITION_MODES) {
    const mode = ACQUISITION_MODE_REGISTRY[modeId];
    assert.ok(mode && Number.isFinite(mode.huFactor) && Number.isFinite(mode.temporalBlurS), `${modeId}: bad mode`);
    assert.ok(mode.rLoopPattern, `${modeId}: missing R-R pattern label`);
  }
});

test("the OEM protocol registry is discrete: PCCT variants and EID-CT variants (120/80, dual-source + wide-detector)", () => {
  const protocols = listScanProtocols();
  assert.ok(protocols.length >= 8, `expected >= 8 discrete protocols, saw ${protocols.length}`);
  const pcct = protocols.filter((p) => p.oemClass === "pcct");
  const eid = protocols.filter((p) => p.oemClass === "eid");
  assert.ok(pcct.length >= 4, "PCCT variants must be present");
  assert.ok(eid.length >= 4, "EID-CT variants must be present");
  // EID-CT must include both 120 and 80, and both dual-source and wide-detector flavors.
  assert.ok(eid.some((p) => p.spectrum === "120kVp"));
  assert.ok(eid.some((p) => p.spectrum === "80kVp"));
  assert.ok(eid.some((p) => p.acquisitionMode === "dual_source_high_pitch_prospective"));
  assert.ok(eid.some((p) => p.acquisitionMode === "wide_detector_one_beat_axial"));
  // There is no continuous kVp axis: every protocol's spectrum is a fixed registry value.
  for (const p of protocols) assert.ok(["70keV", "40keV", "120kVp", "100kVp", "80kVp"].includes(p.spectrum), `${p.id}: unexpected spectrum ${p.spectrum}`);
});

test("the acquisition (R-R) mode is a discrete factor that changes HU", () => {
  const curve = [];
  for (let i = 0; i <= 80; i += 1) {
    const t = i * 0.25;
    curve.push({ tS: t, mgIml: 10 * Math.exp(-((t - 20) ** 2) / (2 * 5 ** 2)) });
  }
  const contrast = acquisitionModeContrast(curve);
  // Same 120 kVp EID base; the only difference is the discrete acquisition mode.
  assert.notEqual(contrast.prospective.peakHu, contrast.axial.peakHu, "R-R mode must change peak HU");
  assert.ok(contrast.peakHuDelta > 0, "prospective high-pitch should not equal the axial one-beat");
  assert.ok(contrast.peakHuRatio > 1, "high-pitch prospective should peak higher than wide-detector axial");
});

test("the discrete acquisition mode is NOT a continuous axis: it is an indexed factor", () => {
  for (const modeId of ACQUISITION_MODES) {
    const index = ACQUISITION_MODES.indexOf(modeId);
    assert.ok(Number.isInteger(index) && index >= 0);
    // The factor comes from the discrete registry, not an interpolated parameter.
    assert.equal(ACQUISITION_MODE_REGISTRY[modeId].huFactor, getAcquisitionMode(modeId).huFactor);
  }
  // acquisitionModeIndex returns a discrete integer index for a protocol.
  assert.equal(acquisitionModeIndex("eid_120_ds_hp"), 0);
  assert.equal(acquisitionModeIndex("eid_120_wd_ob"), 1);
  assert.equal(acquisitionModeIndex("eid_120_ss_helical"), 2);
});

test("the baseline protocol's unit mode factor keeps the P1 HU conversion byte-identical", () => {
  const base = getScanProtocol(BASELINE_PROTOCOL_ID);
  assert.equal(base.huFactor, 1.0);
  const imaging = getImagingCondition(base.baseImagingId);
  for (const c of [0, 1.5, 12.34, 40]) {
    assert.equal(protocolConcentrationToHu(c, BASELINE_PROTOCOL_ID, { attenuation: 0.9 }), concentrationToHu(c, imaging, { attenuation: 0.9 }));
  }
});

test("the acquisition temporal window smooths (lowers) the sampled peak", () => {
  const curve = [];
  for (let i = 0; i <= 120; i += 1) {
    const t = i * 0.1;
    curve.push({ tS: t, mgIml: 10 * Math.exp(-((t - 6) ** 2) / (2 * 1.0 ** 2)) });
  }
  const sharp = applyAcquisitionTemporalBlur(curve, "dual_source_high_pitch_prospective");
  const smooth = applyAcquisitionTemporalBlur(curve, "wide_detector_one_beat_axial");
  const peak = (series) => Math.max(...series.map((p) => p.mgIml));
  assert.ok(peak(smooth) < peak(sharp), "wider temporal window must lower the peak");
});

test("compareProtocols returns one HU curve per discrete protocol with per-protocol mode labels", () => {
  const curve = [{ tS: 0, mgIml: 0 }, { tS: 1, mgIml: 8 }, { tS: 2, mgIml: 4 }];
  const rows = compareProtocols(curve, ["eid_120_ds_hp", "eid_120_wd_ob", "pcct_cdte_wd_ob"]);
  assert.equal(rows.length, 3);
  for (const row of rows) {
    assert.ok(row.peakHu > 0);
    assert.ok(row.acquisitionMode && row.rLoopPattern);
    assert.ok(["sourced_literature_estimate", "illustrative_placeholder"].includes(row.calibrationStatus));
  }
});

test("the acquisition-protocol registry is deterministic", () => {
  const a = listScanProtocols().map((p) => p.id);
  const b = listScanProtocols().map((p) => p.id);
  assert.deepEqual(a, b);
  const curve = [{ tS: 0, mgIml: 0 }, { tS: 1, mgIml: 8 }];
  assert.equal(JSON.stringify(compareProtocols(curve, ["eid_80_ds_hp"])), JSON.stringify(compareProtocols(curve, ["eid_80_ds_hp"])));
});
