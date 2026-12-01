# Flowline — hemodynamics sandbox P0–P2

> **Research prototype only. Not clinical decision support and not a treatment or scan-protocol recommendation.**

A local Web prototype for a four-compartment 0D contrast model:

`peripheral injection → right heart → pulmonary circulation → left heart / aortic root`

P0–P1 are intentionally limited to **CCTA** and **CTPA**. P0 covers IDR, cardiac output, and saline flush; P1 adds the 0D→3D local-mixing coupling and conditioned virtual HU; P2 adds the STL cleaning pipeline (contract C mesh-quality receipt), variable-viscosity/density transport with gravitational stratification, and pulsatile flow. The heavy 3D CFD solve remains the second compute layer and is not run here.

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
- `miniprogram/` is a deliberately non-blocking scaffold that imports `shared/zero-d.mjs` and `shared/i18n.mjs`, the same engine and dictionary used by the Web app. It has no AppID, account, networking, or data persistence.

## Architecture

- `shared/zero-d.mjs` — platform-neutral physics and data contracts.
- `shared/i18n.mjs` — shared zh/en dictionary and translator.
- `web/` — local interactive Web UI.
- `miniprogram/` — WeChat Mini Program shell/adaptor only.
- `test/` — anchor, property, differential, i18n, and headless render tests.
- `docs/verification.md` — verify-loop, gate isolation, and diff-triggered checklist.

## Calibration and physics limitations

The UI's HU calibration values are explicitly illustrative placeholders; they must be replaced with versioned phantom/literature calibration before external use. The 0D model is a transparent research approximation. It does not establish clinical accuracy, predict an individual patient, or replace injector, radiology, or clinical judgment.
