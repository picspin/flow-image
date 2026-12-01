import test from "node:test";
import assert from "node:assert/strict";

// verify-loop sentinel — written before the P2 BodyDonor import contract module existed.
import { BODYDONOR_CONTRACT_VERSION, parseBodyDonorImport, buildFailureReceipt, validateSegmentationMetadata } from "../shared/bodydonor-contract.mjs";
import { buildCleanMesh } from "../shared/geometry-builders.mjs";
import { serializeStlAscii } from "../shared/stl-io.mjs";

test("the BodyDonor import contract version is pinned", () => {
  assert.equal(BODYDONOR_CONTRACT_VERSION, "p2-bodydonor-v1");
});

test("a valid STL + metadata imports successfully and carries provenance", () => {
  const stl = serializeStlAscii(buildCleanMesh("straight"), "aorta");
  const result = parseBodyDonorImport({
    stlText: stl,
    metadata: { vesselBed: "aorta", segmentationSource: "BodyDonor", patientPseudonym: "anon-001", units: "mm" }
  });
  assert.equal(result.ok, true);
  assert.equal(result.receipt.contractVersion, BODYDONOR_CONTRACT_VERSION);
  assert.equal(result.receipt.vesselBed, "aorta");
  assert.ok(result.mesh.faces.length > 0);
});

test("missing required metadata is rejected with a structured failure receipt", () => {
  const stl = serializeStlAscii(buildCleanMesh("straight"), "aorta");
  const result = parseBodyDonorImport({ stlText: stl, metadata: { units: "mm" } });
  assert.equal(result.ok, false);
  assert.equal(result.receipt.contractVersion, BODYDONOR_CONTRACT_VERSION);
  assert.ok(result.receipt.errors.some((e) => /vesselBed|segmentationSource/.test(e)));
  assert.equal(result.mesh, null);
});

test("an empty or unparseable STL is rejected, not silently accepted", () => {
  const result = parseBodyDonorImport({ stlText: "not an stl at all", metadata: { vesselBed: "aorta", segmentationSource: "BodyDonor", units: "mm" } });
  assert.equal(result.ok, false);
  assert.ok(result.receipt.errors.length > 0);
});

test("validateSegmentationMetadata reports each missing field", () => {
  const check = validateSegmentationMetadata({ vesselBed: "aorta" });
  assert.equal(check.valid, false);
  assert.ok(check.missing.includes("segmentationSource"));
  assert.ok(check.missing.includes("units"));
});

test("a failure receipt is deterministic and machine-readable", () => {
  const a = buildFailureReceipt(["missing vesselBed"]);
  const b = buildFailureReceipt(["missing vesselBed"]);
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.equal(a.contractVersion, BODYDONOR_CONTRACT_VERSION);
  assert.equal(a.ok, false);
});
