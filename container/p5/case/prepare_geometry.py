#!/usr/bin/env python3
"""Write the PyVista provenance artifact for the P5 straight-tube case.

The CFD mesh itself is deliberately structured with blockMesh: for this simple
reference geometry it is more reproducible and has a direct cell-quality
receipt than surface reconstruction plus snappyHexMesh. PyVista owns the
portable surface artifact consumed by later patient-specific work.
"""
from __future__ import annotations

import argparse
from pathlib import Path
import pyvista as pv

parser = argparse.ArgumentParser()
parser.add_argument("--output", required=True)
args = parser.parse_args()

output = Path(args.output)
output.parent.mkdir(parents=True, exist_ok=True)
# Units: millimetres. Centerline along z, 3 mm radius, 40 mm length.
tube = pv.Cylinder(center=(0.0, 0.0, 20.0), direction=(0.0, 0.0, 1.0), radius=3.0, height=40.0, resolution=48, capping=True)
tube.save(output)
print(f"PyVista straight-tube surface: {output} points={tube.n_points} cells={tube.n_cells}")
