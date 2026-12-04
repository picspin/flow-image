# P5 handoff findings — containerized 3D CFD second compute layer

**Status:** P5 scope A complete. Two real OpenFOAM runs committed; `npm run verify` green twice; zh/en screenshots at `docs/p5-web-zh.png` and `docs/p5-web-en.png`.
**Remote actions:** none. Local commit only. Nothing pushed or merged.
**Research-use status:** research prototype only. No calibration is locally phantom-validated.

## Container stack (deliverable 1)

- Image: `flowline-cfd:p5`, built from `opencfd/openfoam-default:2412` (official OpenFOAM Foundation image).
- **Architecture:** the 2412 manifest publishes `linux/arm64`, so the stack runs **natively on this Apple Silicon (arm64) host**. Docker reports server arch `arm64`; `uname -m` inside the container is `aarch64`. **No amd64/QEMU emulation cost.**
- One command to build: `npm run cfd:build`. One command to run: `npm run cfd:run` (writes `container/p5/reference-run/`; `npm run cfd:run:repeat` writes the second run).
- **Meshing choice (justified):** OpenFOAM `blockMesh` for the structured straight tube, with **PyVista** owning the portable surface artifact (`.vtp`). For a simple reference geometry blockMesh is more reproducible and yields a direct cell-quality receipt; `snappyHexMesh` adds a stochastic surface-reconstruction/refinement step whose receipt is harder to gate. VMTK is reserved for centerline extraction on patient-derived geometry, which is a non-goal this round.
- Image build corrections found while building: `docker buildx build --platform` is unavailable in this CLI (use `docker build --platform`); PEP 668 blocks system pip (use a venv); `pyvista==0.44.2` needs `vtk<9.4.0` which has no arm64 wheel (pin `0.46.4`); the image's environment hook is `/openfoam/bash.rc`.

## Reference case (deliverable 2)

- **Straight tube only** (3 mm radius, 40 mm, 12×12×60 hex blocks = 8640 cells). Chain: PyVista geometry → `blockMesh` → `checkMesh` → `icoFoam` with a transient `scalarTransport` function object (contrast) → `surfaceFieldValue` outlet TEC.
- Coupled to the **0D AIF** through an inlet table. Two committed runs: outlet TEC peak **16.033773 mg/mL at 16.629 s**; 0D AIF peak at 16.25 s; coupling error **0.38 s** (gate 2 s); two-run peak difference **0.000%** (gate 1%); solver wall ~382 s per run on arm64.
- **Bifurcation is not run.** It stays a stretch goal and must be reported separately, only after this straight-tube gate is green.

## Mesh-quality receipt (deliverable 3)

- Aligned with P2 contract C: **negative volume hard gate = 0**; non-orthogonality ≤ 135°, skewness < 0.9, min volume > 1e-6.
- Real run: negative volume **0**, `Mesh OK`, max skewness 4.2e-14, min volume 1.6667e-10 m³ (0.1667 mm³), reported in both m³ and mm³.
- Cleaning regression success rate stays at or above 90% (currently **12/12 = 100%**, zero negative volume).

## Field surrogate (deliverable 4)

- `fieldSurrogateTrainingSeam()` ingests the straight-tube CFD TEC as a real-field dataset and reports the **analytic-field-trained vs CFD-field-trained peak error** comparison. The CFD-trained value is a least-squares amplitude fit **in-sample on one case**, so it reads 0.0% by construction and does not show generalisation.
- Status is deliberately `training_seam_only`: one straight-tube case enables ingestion and comparison but is **not** sufficient to claim retraining of the multi-family FNO/U-Net. The multi-family retrain remains open work.

## Verification framework (full)

- **Red first:** `test/p5-cfd.test.js` failed with `ERR_MODULE_NOT_FOUND` before `shared/cfd-reference.mjs` existed. It pins container build failure, negative-volume mesh, solver non-convergence, and AIF coupling misalignment.
- **Property:** `test/p5-property.test.js` — finite/non-negative fields; passive transport cannot amplify the inlet peak.
- **Differential:** `test/p5-differential.test.js` — a time shift fails coupling while an identical rerun does not; the outlet peak tracks the inlet AIF timing.
- **Gate isolation:** P5 is a separate `test:p5` gate so a CFD failure cannot mask a physics failure.
- **End-to-end smoke:** extended with the P5 branch (mesh gate, solver convergence, coupling, two-run reproducibility, frozen baselines).
- **Diff-triggered checklist:** updated for `shared/cfd-reference.mjs` and `container/p5/`.

## Acceptance gates

- One-command container run: `npm run cfd:build` / `npm run cfd:run`.
- Reproducible: two runs agree on peak HU within **1%**.
- Real-CFD TEC time-to-peak within **2 s** of the 0D curve.
- `npm run verify` green twice.
- P1 and P2 baselines **513.3026** and **741.0932 HU** unchanged.

## Non-goals (explicit)

Clinical real-patient geometry; solver tuning beyond the turbulence-model choice; Mini Program work.

## Handoff fence

```handoff
target: w1:p1
topic: hemo-p5
findings: P5 containerized 3D CFD second compute layer delivered for the straight-tube reference case. Image flowline-cfd:p5 builds from opencfd/openfoam-default:2412, whose manifest publishes linux/arm64, so it runs natively on Apple Silicon with no emulation (about 382 s solver wall per run). Meshing is OpenFOAM blockMesh with PyVista surface provenance; snappyHexMesh was rejected for the simple reference geometry because its refinement receipt is harder to gate reproducibly. Case chain is PyVista -> blockMesh (8640 cells) -> checkMesh -> icoFoam with a transient scalarTransport function object, coupled to the 0D AIF through an inlet table. Two committed real runs (container/p5/reference-run and reference-run-2): negative volume 0, Mesh OK, reachedEndTime true, outlet TEC peak 16.033773 mg/mL at 16.629 s versus the 0D AIF peak at 16.25 s (coupling error 0.38 s, gate 2 s); two-run peak difference 0.000 percent (gate 1 percent). Mesh receipt keeps P2 contract C with negative volume hard-gated at 0 and regression success rate 12/12. The real-field surrogate seam ingests the CFD TEC and reports analytic-field-trained versus CFD-field-trained peak error; the CFD value is an in-sample fit on one case and is labeled training_seam_only, not generalisation. Bifurcation not run; it stays a later goal gated on the straight-tube gate. Acceptance: one-command container run, two runs within 1 percent, CFD TEC within 2 s of 0D, npm run verify green twice (both passes exit 0), P1/P2 baselines 513.3026 and 741.0932 HU unchanged. Non-goals: clinical geometry, solver tuning beyond the turbulence model choice, Mini Program work.
```

## Limits

The container receipts and gates confirm code- and solve-level research invariants only. They are not clinical validation, patient-specific prediction, or a scan-protocol recommendation. The field surrogate is not retrained on a broad CFD corpus in this round. A local phantom program and prospective clinical validation remain required before any validation claim.
