# P5 handoff findings — containerized 3D CFD second compute layer

## Current invariant hardening round

**Status:** Local worktree only. No remote action, no push, and no secret access.

## Regenerated P5 coupling artifacts

The CCTA 0D AIF was regenerated after the current model-contract changes and two
independent OpenFOAM straight-tube receipts were promoted from validated
container outputs into both `container/p5/` and byte-identical browser copies
under `web/p5/`.

- Mesh: 8,640 cells; zero negative volumes; zero non-manifold edges; `Mesh OK`.
- Mesh extrema: max non-orthogonality `0`; max skewness
  `4.163354635e-14`; minimum volume `1.66666665e-10 m³`.
- Solver: `icoFoam` plus transient scalar transport; 65,000 time steps;
  final residual `5.455544434e-11`; reached end time in both runs.
- Inlet AIF peak: `17.918890 mgI/mL` at `14.5 s`.
- CFD outlet peak: `17.905882267 mgI/mL` at `14.867 s` in both runs;
  peak-time coupling error `0.367 s` (gate: ≤2 s); amplitude difference
  `0.072590%` (gate: <1%).
- Runtime: `380.78 s` and `387.82 s`; TEC CSVs are byte-identical.

The fresh-run script validates the current CFD output against the current inlet
and enforces the 1% amplitude coupling threshold. The fixed historical
amplitude baseline is intentionally not used to reject a new model generation;
the committed inlet/receipt pair, cross-run reproducibility and byte-parity
promotion are the durable evidence.

## Invariant framework

`test/invariants.test.js` is a Cartesian executable contract over patient ×
runnable contrast agent × temperature × catheter × rate × imaging condition ×
scenario. It covers mass/determinism, central-pool and CO precedence, pressure
hard-clamp monotonicity, guarded temperature interpolation, HU/attenuation and
calibration provenance, read-only advisory safety, pointwise liver dual input,
and canonical two-search agreement.

The inverse search now preserves surrogate ranking and confidence diagnostics,
but uses the shared exhaustive 0D lattice as the single feasibility and
least-iodine decision. This removes the prior head-neck PCCT ranking mismatch;
all imaging/scenario combinations now agree with the UI optimizer on
feasibility and iodine.

## TBW 125 mL/kg recalibration and P5 promotion

TBW is the Bae whole-blood basis: **125 mL/kg**, or **8.75 L at 70 kg**. The
four serial CSTRs now use the same saturated James/Boer LBW transport capacity
for TBW and LBW: `V_transport = 15.0 × LBW_JamesBoer`. Thus the reference TBW
report remains 8750 mL while the transport pool is 847.8 mL (replacing 1050
mL); at 110 kg it is 1056.4 mL rather than the retired 1650 mL linear-TBW
value. BSA retains its existing transport parameterization. The P5 inlet was regenerated from this contract and two fresh
OpenFOAM solves were validated and promoted to the container and byte-identical
browser artifacts: 8,640 cells, zero negative volumes, residual
`5.455544434e-11`, inlet peak `17.918890 mgI/mL` at `14.5 s`, outlet peak
`17.905882267 mgI/mL` at `14.867 s`, peak-time error `0.367 s`, amplitude
error `0.072590%`, and byte-identical TEC tables.

```handoff
target: flow-image:invariants
topic: bae-tbw-recalibration-voltage-audit-and-p5-rerun
findings: TBW now implements Bae's 125 mL/kg whole-blood ratio (8.75 L at 70 kg) and reports it separately from the saturated James/Boer LBW transport capacity: 847.8 mL at 70 kg and 1056.4 mL at 110 kg, replacing 1050 mL and retired 1650 mL anchors. The P5 inlet and two fresh OpenFOAM receipts were regenerated, validated and promoted byte-identically: 8640 cells, zero negative volumes, residual 5.455544434e-11, inlet peak 17.918890 mgI/mL at 14.5 s, outlet peak 17.905882267 mgI/mL at 14.867 s, 0.367 s peak-time error, 0.072590 percent inlet/outlet amplitude error, and byte-identical TEC tables. The EID placeholder slope policy is now anchored at sourced 120 kVp 25 HU/(mgI/mL), restoring the expected monotone 110 > 120 > 130 relation; noise affects CNR only, not the TDC or HU conversion. UI work adds side-by-side least-iodine and least-flow candidates under identical feasibility constraints.
```
