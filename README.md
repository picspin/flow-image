# Flowline — hemodynamics sandbox P0–P3

> **Research prototype only. Not clinical decision support and not a treatment or scan-protocol recommendation.**

A local Web prototype for a four-compartment 0D contrast model:

`peripheral injection → right heart → pulmonary circulation → left heart / aortic root`

P0–P1 are intentionally limited to **CCTA** and **CTPA**. P0 covers IDR, cardiac output, and saline flush; P1 adds the 0D→3D local-mixing coupling and conditioned virtual HU; P2 adds the STL cleaning pipeline (contract C mesh-quality receipt), variable-viscosity/density transport with gravitational stratification, and pulsatile flow; P3 adds the online surrogate (interpretable 0D regression + FNO/residual-U-Net 3D field surrogate), inverse optimization, Test Bolus calibration, and the discrete OEM acquisition protocols. The heavy 3D CFD solve remains the second compute layer and is not run here.

## Run locally

```bash
npm run verify
npm run serve
# then open http://127.0.0.1:4173
```

There are no third-party runtime dependencies.

## Core requirements implemented

- Contrast is a variable-property state: catalog-backed, temperature-dependent viscosity and density are passed through each injection phase.
- Separate catheter and extension-tube pressure terms, plus local loss `Kρv²/2`.
- 300 psi hard pressure-clamp, rather than pre-limit soft derating.
- LBW or BSA central blood-volume basis; no direct TBW blood-volume calculation.
- Contract-style `co_source` labels: `measured`, `estimated_from_demographics`, `test_bolus_calibrated`.
- `ImagingCondition` carries HU calibration, noise penalty, CNR reference, and patient attenuation interface; display WW/WL is separate under `EvaluationCondition`.
- The contrast agent catalog has EU-primary values and preserves unverified cells as `null`. The Web selector omits any agent whose density cannot be calculated without inventing a value.
- Bilingual UI (Chinese default, English toggle) driven entirely by `shared/i18n.mjs`; the choice persists in `localStorage`. Both locales define an identical key set, enforced by a missing-key test.
- The imaging condition is a **discrete OEM scan protocol** (PCCT and EID-CT variants at fixed 120 / 80, with the acquisition R-R mode as a discrete factor) — never a tunable tube-voltage slider. The online surrogate is a lightweight, interpretable regression (not an operator learner); the 3D field surrogate (FNO + residual U-Net) is only used when a field is needed, and always labels its applicability domain.
- `miniprogram/` is a deliberately non-blocking scaffold that imports `shared/zero-d.mjs` and `shared/i18n.mjs`, the same engine and dictionary used by the Web app. It has no AppID, account, networking, or data persistence.

## Architecture

- `shared/zero-d.mjs` — platform-neutral physics and data contracts.
- `shared/imaging.mjs` — conditioned virtual-HU registry (P1).
- `shared/local-mixing.mjs` — P1 0D→3D local-mixing stage and reserved surrogate seam.
- `shared/cross-vendor-demo.mjs` — P1 cross-vendor four-curve demo and case library.
- `shared/stl-io.mjs`, `shared/stl-cleaning.mjs`, `shared/mesh-quality.mjs` — P2 STL cleaning + contract C.
- `shared/variable-property.mjs`, `shared/pulsatile.mjs`, `shared/nozzle-anchor.mjs`, `shared/bodydonor-contract.mjs` — P2 transport/pulsatile/anchors.
- `shared/surrogate.mjs` — P3 online 0D regression surrogate (TEC peak ≤10%, inference <100 ms).
- `shared/inverse-optimize.mjs` — P3 inverse optimization (inner surrogate search + outer 0D recheck).
- `shared/test-bolus.mjs` — P3 Test Bolus calibration.
- `shared/field-surrogate.mjs` — P3 FNO + residual U-Net 3D field surrogate.
- `shared/acquisition-protocol.mjs` — P3 discrete OEM acquisition protocols (R-R mode as a discrete factor).
- `shared/p3-pipeline.mjs` — P3 pipeline orchestrator.
- `shared/i18n.mjs` — shared zh/en dictionary and translator.
- `web/` — local interactive Web UI.
- `miniprogram/` — WeChat Mini Program shell/adaptor only.
- `test/` — anchor, property, differential, i18n, P1/P2/P3, and headless render tests.
- `docs/verification.md` — verify-loop, gate isolation, and diff-triggered checklist.

## Calibration and physics limitations

The UI's HU calibration values are explicitly illustrative placeholders; they must be replaced with versioned phantom/literature calibration before external use. The 0D model is a transparent research approximation. It does not establish clinical accuracy, predict an individual patient, or replace injector, radiology, or clinical judgment.
