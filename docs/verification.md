# P0 verification framework

## Gate isolation

The checks are deliberately separated so a UI failure cannot disguise a physics failure:

| Gate | Command | Scope |
|---|---|---|
| Unit / anchors | `npm test` | pinned pressure anchors, catalog blanks, data contracts |
| Property | `npm run test:property` | fourth-power scaling, pressure ceiling, nonnegative state |
| Differential | `npm run test:differential` | generic clamp vs closed-form laminar clamp; saline turbulent branch |
| End-to-end smoke | `npm run smoke` | CCTA and CTPA curve generation + pressure gate + inverse preview |
| Full local gate | `npm run verify` | all above in sequence |

## Verify-loop record

1. **Red:** `test/zero-d.test.js` was added before the engine module. Its import failed because `shared/zero-d.mjs` did not exist.
2. **Green:** Implemented the common 0D module, then made the pressure anchor, catalog blank-preservation, four-compartment, data-contract, and calibration-guard tests pass.
3. **Strengthen:** Added property and differential suites, then the two-scenario end-to-end smoke gate.

## Pinned numerical anchors

- 20G catheter-only Hagen–Poiseuille case: 0.75 mm ID, 32 mm, 8.0 mPa·s, 5 mL/s → **23.9 psi ±2%**.
- Local loss, 20G at 5 mL/s → **about 19 psi**; 22G at 5 mL/s → **about 66 psi** using the documented aggregate `K = 1.86`.
- Injector behavior is a hard piecewise model: constant requested flow at or below 300 psi; monotonically solved pressure-clamped flow above it.

## Diff-triggered checklist

Update the applicable gate(s) when a diff changes any of the following:

- `shared/zero-d.mjs` pressure physics → pressure anchors, property grid, and differential solver check.
- Catalog value / new agent → catalog null-preservation test; verify source/region and temperature endpoints.
- Imaging calibration → CNR/noise contract test and condition-specific UI check.
- Patient / data contract → `co_source`, LBW/BSA assertions and contract snapshot.
- UI wiring → browser smoke once an automated browser runner is provisioned; retain the Node E2E smoke gate now.
- Mini Program adapter → verify import is still from `shared/zero-d.mjs`, not a forked calculator.

## Limits

This P0 suite confirms code-level invariants, not clinical validity. Published TEC/AIF reference curves and a browser automation gate remain required before a clinical-research validation claim.
