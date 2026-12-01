/*
 * P2 BodyDonor import contract.
 *
 * Defines the boundary between a BodyDonor segmentation product (STL + metadata)
 * and the cleaning pipeline: a strict import that either returns a parsed mesh
 * with provenance or a structured failure receipt. Nothing is imported silently:
 * missing metadata and unparseable STL both produce a machine-readable receipt.
 */

import { parseStl, indexMesh, surfaceQualityReport } from "./stl-io.mjs";
import { runCleaningPipeline } from "./stl-cleaning.mjs";

export const BODYDONOR_CONTRACT_VERSION = "p2-bodydonor-v1";

export const REQUIRED_METADATA_FIELDS = Object.freeze(["vesselBed", "segmentationSource", "units"]);

/** Validate segmentation metadata; returns the missing-field list. */
export function validateSegmentationMetadata(metadata = {}) {
  const missing = REQUIRED_METADATA_FIELDS.filter((field) => metadata[field] == null || metadata[field] === "");
  return { valid: missing.length === 0, missing };
}

/** A deterministic, machine-readable failure receipt. */
export function buildFailureReceipt(errors, extra = {}) {
  return {
    contractVersion: BODYDONOR_CONTRACT_VERSION,
    ok: false,
    errors: [...errors].sort(),
    ...extra
  };
}

/**
 * Parse a BodyDonor import. Returns { ok, mesh, receipt }. On success the mesh is
 * the raw parsed mesh (cleaning is a separate, explicit step); on failure mesh is
 * null and the receipt lists every error.
 */
export function parseBodyDonorImport({ stlText = null, stlBytes = null, metadata = {}, clean = false } = {}) {
  const metaCheck = validateSegmentationMetadata(metadata);
  if (!metaCheck.valid) {
    return { ok: false, mesh: null, receipt: buildFailureReceipt(metaCheck.missing.map((m) => `missing metadata field: ${m}`)) };
  }
  if (stlText == null && stlBytes == null) {
    return { ok: false, mesh: null, receipt: buildFailureReceipt(["no STL payload supplied"]) };
  }

  let parsed;
  try {
    parsed = parseStl(stlBytes ?? stlText);
  } catch (error) {
    return { ok: false, mesh: null, receipt: buildFailureReceipt([`STL parse failed: ${error.message}`]) };
  }
  if (!parsed.triangles || parsed.triangles.length === 0) {
    return { ok: false, mesh: null, receipt: buildFailureReceipt(["STL contained no triangles"]) };
  }

  let mesh = indexMesh(parsed, 1e-5);  if (mesh.faces.length === 0) {
    return { ok: false, mesh: null, receipt: buildFailureReceipt(["STL produced no valid faces after indexing"]) };
  }
  let receipt = null;
  if (clean) {
    const result = runCleaningPipeline(mesh);
    mesh = result.mesh;
    receipt = result.receipt;
  }
  return {
    ok: true,
    mesh,
    receipt: {
      contractVersion: BODYDONOR_CONTRACT_VERSION,
      ok: true,
      vesselBed: metadata.vesselBed,
      segmentationSource: metadata.segmentationSource,
      units: metadata.units,
      patientPseudonym: metadata.patientPseudonym ?? null,
      format: parsed.format,
      triangleCount: mesh.faces.length,
      surfaceQuality: surfaceQualityReport(mesh),
      cleaning: receipt
    }
  };
}
