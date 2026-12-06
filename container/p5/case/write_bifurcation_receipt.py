#!/usr/bin/env python3
"""Extract a P6 bifurcation OpenFOAM calibration receipt.

The receipt records observed outlet split, outlet TEC peak/timing, mesh quality,
and solver completion. It deliberately does not manufacture a transfer kernel:
P6 review promotes a completed set only after all planned cases are present.
"""
from __future__ import annotations

import argparse
import csv
import glob
import json
import re
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument("--case", required=True)
parser.add_argument("--output", required=True)
args = parser.parse_args()
case = Path(args.case)
spec = json.loads((case / "case-spec.json").read_text())
NUM = r"([-+]?[0-9]+(?:\.[0-9]*)?(?:[eE][-+]?[0-9]+)?)"

def read(path: str) -> str:
    file = case / path
    return file.read_text() if file.exists() else ""

def samples(function_name: str):
    rows = []
    for path in glob.glob(str(case / "postProcessing" / function_name / "*" / "surfaceFieldValue.dat")):
        for line in Path(path).read_text().splitlines():
            if line.startswith("#") or not line.strip():
                continue
            time_s, value = line.split()[:2]
            rows.append((float(time_s), float(value)))
    return sorted(rows)

def peak(rows):
    return max(rows, key=lambda item: item[1]) if rows else (None, None)

check = read("log.checkMesh")
solver = read("log.icoFoam")
left_tec = samples("outletTecLeft")
right_tec = samples("outletTecRight")
left_flow = samples("outletFlowLeft")
right_flow = samples("outletFlowRight")
# phi may have outlet signs in OpenFOAM convention; split uses magnitudes over
# matching final samples to remain orientation independent.
flow_count = min(len(left_flow), len(right_flow))
splits = []
for index in range(flow_count):
    ql, qr = abs(left_flow[index][1]), abs(right_flow[index][1])
    if ql + qr > 0:
        splits.append(ql / (ql + qr))
mean_split = sum(splits) / len(splits) if splits else None
residuals = [float(value) for value in re.findall(r"Final residual = ([0-9.eE+-]+)", solver)]
courant = re.findall(r"Courant Number mean: ([0-9.eE+-]+) max: ([0-9.eE+-]+)", solver)
mesh = {
    "negativeVolumeCount": len(re.findall(r"negative volume", check, re.I)),
    "meshOk": "Mesh OK" in check,
    "maxNonOrthogonalityDeg": float(re.findall(rf"Mesh non-orthogonality Max: {NUM}", check)[-1]) if re.findall(rf"Mesh non-orthogonality Max: {NUM}", check) else None,
    "maxSkewness": float(re.findall(rf"Max skewness = {NUM}", check)[-1]) if re.findall(rf"Max skewness = {NUM}", check) else None,
    "cellCount": int(re.findall(r"cells:\s+([0-9]+)", check)[-1]) if re.findall(r"cells:\s+([0-9]+)", check) else None,
}
left_peak_time, left_peak = peak(left_tec)
right_peak_time, right_peak = peak(right_tec)
receipt = {
    "version": "p6-bifurcation-receipt-v1", "case": spec,
    "mesh": mesh,
    "solver": {"reachedEndTime": bool(re.search(r"^End\s*$", solver, re.M)), "finalResidual": residuals[-1] if residuals else None, "timeSteps": len(courant)},
    "outlet": {
        "left": {"peakTimeS": left_peak_time, "peakMgIml": left_peak, "samples": len(left_tec)},
        "right": {"peakTimeS": right_peak_time, "peakMgIml": right_peak, "samples": len(right_tec)},
        "observedLeftSplitRatio": mean_split, "splitSamples": len(splits)
    }
}
with open(args.output, "w") as handle:
    json.dump(receipt, handle, indent=2); handle.write("\n")
with open(case / "bifurcation-tec.csv", "w", newline="") as handle:
    writer = csv.writer(handle); writer.writerow(["time_s", "left_mgiml", "right_mgiml"])
    for index in range(min(len(left_tec), len(right_tec))): writer.writerow([left_tec[index][0], left_tec[index][1], right_tec[index][1]])
print(json.dumps({"case": spec["caseId"], "split": mean_split, "leftPeak": left_peak, "rightPeak": right_peak}))
