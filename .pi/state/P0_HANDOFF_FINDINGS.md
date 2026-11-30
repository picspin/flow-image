# P0 handoff findings — 0D hemodynamics sandbox

**Status:** implemented, locally committed, and locally verified.  
**Commit:** `fc9eb97` — `Build P0 0D hemodynamics web sandbox`  
**Remote actions:** none (no push, no merge).  
**Research-use status:** all UI and documentation surfaces label the prototype as research-only / not clinical decision support.

## Delivered

1. **Runnable Web 0D prototype**
   - Start with `npm run serve`, then open `http://127.0.0.1:4173`.
   - Interactive CCTA/CTPA inputs produce aortic and target-ROI enhancement curves, pressure/effective flow/injection duration, iodine metrics, and a bounded inverse preview.
   - UI screenshot: `docs/p0-web-screenshot.png`.

2. **Shared calculation engine** — `shared/zero-d.mjs`
   - Fixed four compartments: right heart, pulmonary circulation, left heart, aortic root.
   - Separate catheter and extension-tube segments; Hagen–Poiseuille friction plus `Kρv²/2` local loss.
   - Constant requested rate at/below 300 psi; monotone pressure-clamped solve above it.
   - Saline uses a Blasius turbulent branch at high Reynolds number.
   - Contrast phase takes catalog-backed temperature-dependent viscosity and density; phase state is exposed on the output. It is not treated as a passive scalar.
   - Central blood volume takes only `LBW` or `BSA`; direct TBW blood-volume calculation is rejected.
   - Patient contract includes `co_source` labels (`measured`, `estimated_from_demographics`, `test_bolus_calibrated`).
   - `ImagingCondition` includes noise penalty, CNR soft reference, and patient attenuation interface; WW/WL remain only in the separate evaluation/display condition.

3. **Catalog guard**
   - EU-primary values have been entered only where source cells in `contrast-agents-catalog.md` are verified.
   - Unverified cells are retained as `null`; no interpolation/filling is used.
   - The Web selector offers only fully runnable entries with both density endpoints verified (Ultravist 300/370, Visipaque 320). The shared catalog preserves partially verified entries without fabricating density values.

4. **WeChat Mini Program scaffold only** — `miniprogram/`
   - No AppID, account, network calls, persistence, or clinical workflow.
   - `pages/index/adapter.js` imports `../../../shared/zero-d.mjs`; it is explicitly a bundling seam for the same Web engine.

5. **Verification framework** — `docs/verification.md`
   - verify-loop record (red test first), unit anchors, property checks, differential checks, E2E smoke, gate isolation, and diff-triggered checklist.
   - `npm run verify`: **PASS**. It ran 14 main tests, property tests, differential tests, and both CCTA/CTPA smoke paths.
   - Pinned pressure checks passed: 20G catheter-only H–P **23.9 psi ±2%**; local loss approximately **19 psi** (20G) and **66 psi** (22G).
   - Browser QA: local UI loaded without console errors; inverse candidate and apply flow were manually exercised.

## Important limitations / follow-up gates

- HU calibration values are conspicuously marked **illustrative placeholders**. They must be replaced by versioned PCCT-CdTe/EID phantom/literature calibration before external or research-validation claims.
- This is a code-invariant verification suite, **not clinical validation**. Published CCTA/CTPA TEC/AIF reference curve digitization and quantitative error gates (TTP ≤2 s; peak ≤15%) remain open.
- The current 0D model has no recirculation or individual-patient calibration fit; these are deliberately out of P0’s minimal four-compartment scope.
- Only fully verified density entries appear in the interactive selector. To expose catalog entries such as Omnipaque/Iomeron/Xenetix/Optiray, first fill their source-verified density endpoints in the catalog; do not interpolate them.
- A genuine Mini Program build/bundle is still needed once an AppID/account and toolchain are available. It must retain the shared engine rather than fork its physics.
- Browser smoke was checked manually through the local browser. The Node E2E smoke gate is automated now; provision an automated browser runner for a stronger UI gate.

## File map

- `README.md` — run steps, architecture, constraints.
- `shared/zero-d.mjs` — shared physics/data contract.
- `web/` — local Web UI.
- `miniprogram/` — non-blocking scaffold.
- `test/` — unit/property/differential tests.
- `scripts/smoke.mjs` / `scripts/serve.mjs` — E2E smoke and local host.
- `docs/verification.md` — gates and checklist.
