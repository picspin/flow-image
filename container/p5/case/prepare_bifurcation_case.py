#!/usr/bin/env python3
"""Write one idealized structured T-bifurcation OpenFOAM calibration case.

The P6 calibration branch is a real OpenFOAM passive-scalar calculation on a
3D structured T junction: one inlet and two lateral outlets. It is deliberately
an idealized geometry calibration for a 0D transfer kernel, not a patient mesh
or a field-surrogate training corpus. The requested flow-split condition is
implemented through the two outlet pressure references and the *observed* split
is written by write_bifurcation_receipt.py.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

CLASSES = {
    "carotid_head_neck": {"radius": 3.0, "cases": {"symmetric": (0.0, 0.0), "ica_dominant": (0.0, 0.012), "eca_dominant": (0.012, 0.0)}},
    "aortoiliac_abdominal": {"radius": 6.0, "cases": {"symmetric": (0.0, 0.0), "left_dominant": (0.0, 0.012), "right_dominant": (0.012, 0.0)}},
    "coronary_ccta": {"radius": 1.7, "cases": {"symmetric": (0.0, 0.0), "side_branch_30": (0.0, 0.012), "side_branch_50": (0.006, 0.0)}},
}

parser = argparse.ArgumentParser()
parser.add_argument("--class", dest="class_id", choices=sorted(CLASSES), required=True)
parser.add_argument("--case", dest="case_id", required=True)
parser.add_argument("--case-dir", required=True)
args = parser.parse_args()

spec = CLASSES[args.class_id]
if args.case_id not in spec["cases"]:
    raise SystemExit(f"Unknown P6 case {args.case_id} for {args.class_id}")
left_p, right_p = spec["cases"][args.case_id]
r = spec["radius"]
case = Path(args.case_dir)
(case / "system").mkdir(parents=True, exist_ok=True)
(case / "0").mkdir(exist_ok=True)

# Planar T cross section extruded through y. The parent enters from z=0, turns
# into two equal rectangular daughters at z=25 mm, and exits left/right.
# Shared vertices make each block interface internal; unlisted external faces
# become the wall defaultPatch.
rects = [(-r, r, 0, 25), (-3*r, -r, 25, 28), (-r, r, 25, 28), (r, 3*r, 25, 28), (-25, -3*r, 25, 28), (3*r, 25, 25, 28)]
y0, y1 = -r, r
vertices, index = [], {}
def vertex(x, y, z):
    key = (round(x, 8), round(y, 8), round(z, 8))
    if key not in index:
        index[key] = len(vertices); vertices.append(key)
    return index[key]
def block(x0, x1, z0, z1):
    return [vertex(x0,y0,z0), vertex(x1,y0,z0), vertex(x1,y1,z0), vertex(x0,y1,z0), vertex(x0,y0,z1), vertex(x1,y0,z1), vertex(x1,y1,z1), vertex(x0,y1,z1)]
blocks = [block(*rect) for rect in rects]
# Parent bottom, left daughter end, right daughter end respectively.
inlet = [blocks[0][0], blocks[0][3], blocks[0][2], blocks[0][1]]
outlet_left = [blocks[4][0], blocks[4][4], blocks[4][7], blocks[4][3]]
outlet_right = [blocks[5][1], blocks[5][2], blocks[5][6], blocks[5][5]]
vert_text = "\n    ".join(f"({x} {y} {z})" for x, y, z in vertices)
# Calibration only: compact cells keep the 3 × 3 case matrix feasible while
# retaining a real 3D junction and independently checked mesh receipt.
block_text = "\n    ".join(f"hex ({' '.join(map(str, b))}) (4 4 10) simpleGrading (1 1 1)" for b in blocks)
face = lambda ids: "(" + " ".join(map(str, ids)) + ")"
(case / "system/blockMeshDict").write_text(f"""FoamFile
{{
    version 2.0;
    format ascii;
    class dictionary;
    object blockMeshDict;
}}
convertToMeters 0.001;
vertices
(
    {vert_text}
);
blocks
(
    {block_text}
);
edges ();
boundary
(
    inlet {{ type patch; faces ({face(inlet)}); }}
    outletLeft {{ type patch; faces ({face(outlet_left)}); }}
    outletRight {{ type patch; faces ({face(outlet_right)}); }}
);
defaultPatch {{ name wall; type wall; }}
mergePatchPairs ();
""")
(case / "0/U").write_text("""FoamFile
{
    version 2.0;
    format ascii;
    class volVectorField;
    object U;
}
dimensions [0 1 -1 0 0 0 0];
internalField uniform (0 0 0.22);
boundaryField
{
    inlet { type fixedValue; value uniform (0 0 0.22); }
    outletLeft { type zeroGradient; }
    outletRight { type zeroGradient; }
    wall { type fixedValue; value uniform (0 0 0); }
}
""")
(case / "0/p").write_text(f"""FoamFile
{{
    version 2.0;
    format ascii;
    class volScalarField;
    object p;
}}
dimensions [0 2 -2 0 0 0 0];
internalField uniform 0;
boundaryField
{{
    inlet {{ type zeroGradient; }}
    outletLeft {{ type fixedValue; value uniform {left_p}; }}
    outletRight {{ type fixedValue; value uniform {right_p}; }}
    wall {{ type zeroGradient; }}
}}
""")
(case / "0/T").write_text("""FoamFile
{
    version 2.0;
    format ascii;
    class volScalarField;
    object T;
}
dimensions [0 0 0 0 0 0 0];
internalField uniform 0;
boundaryField
{
    inlet
    {
        type uniformFixedValue;
        uniformValue table
        #include "inlet-aif.table"
        ;
    }
    outletLeft { type zeroGradient; }
    outletRight { type zeroGradient; }
    wall { type zeroGradient; }
}
""")
(case / "system/controlDict").write_text("""FoamFile
{
    version 2.0;
    format ascii;
    class dictionary;
    object controlDict;
}
application icoFoam;
startFrom startTime;
startTime 0;
stopAt endTime;
endTime 24;
deltaT 0.002;
adjustTimeStep yes;
maxCo 0.5;
maxDeltaT 0.02;
writeControl timeStep;
writeInterval 100;
purgeWrite 0;
writeFormat ascii;
writePrecision 10;
runTimeModifiable false;
functions
{
    conc { type scalarTransport; libs (solverFunctionObjects); field T; D 1e-9; schemesField T; writeControl timeStep; writeInterval 1; }
    outletTecLeft { type surfaceFieldValue; libs (fieldFunctionObjects); fields (T); operation areaAverage; regionType patch; name outletLeft; writeFields false; writeControl timeStep; writeInterval 1; log true; }
    outletTecRight { type surfaceFieldValue; libs (fieldFunctionObjects); fields (T); operation areaAverage; regionType patch; name outletRight; writeFields false; writeControl timeStep; writeInterval 1; log true; }
    outletFlowLeft { type surfaceFieldValue; libs (fieldFunctionObjects); fields (phi); operation sum; regionType patch; name outletLeft; writeFields false; writeControl timeStep; writeInterval 10; log true; }
    outletFlowRight { type surfaceFieldValue; libs (fieldFunctionObjects); fields (phi); operation sum; regionType patch; name outletRight; writeFields false; writeControl timeStep; writeInterval 10; log true; }
}
""")
(case / "case-spec.json").write_text(json.dumps({
    "version": "p6-bifurcation-case-v1", "classId": args.class_id, "caseId": args.case_id,
    "geometry": "idealized_structured_t_bifurcation", "radiusMm": r,
    "outletPressureReferencesM2S2": {"left": left_p, "right": right_p},
    "status": "prepared"
}, indent=2) + "\n")
print(json.dumps({"class": args.class_id, "case": args.case_id, "status": "prepared"}))
