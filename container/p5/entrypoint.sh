#!/usr/bin/env bash
# P5 reference case, one command: PyVista surface provenance -> blockMesh ->
# checkMesh -> icoFoam with the transient scalarTransport function object
# (contrast coupled to the 0D AIF inlet table) -> receipts.
#
# The solve runs in container-local storage (/tmp/solve). Writing every
# OpenFOAM time directory through the host bind mount is dominated by
# virtiofs metadata cost and is orders of magnitude slower; only the small
# reviewable artifacts are copied to the mounted output directory.
set -eo pipefail

case_dir=/opt/flowline/case
out_dir=${FLOWLINE_CFD_OUT:-/work/out}
solve_dir=/tmp/solve
bifurcation_class=${FLOWLINE_BIFURCATION_CLASS:-}
bifurcation_case=${FLOWLINE_BIFURCATION_CASE:-}
mkdir -p "$out_dir"

# The pinned OpenCFD image publishes the OpenFOAM environment hook here.
# shellcheck disable=SC1091
source /openfoam/bash.rc

rm -rf "$solve_dir" && mkdir -p "$solve_dir"
cp -a "$case_dir/." "$solve_dir/"
cd "$solve_dir"

if [[ -n "$bifurcation_class" || -n "$bifurcation_case" ]]; then
  if [[ -z "$bifurcation_class" || -z "$bifurcation_case" ]]; then
    echo "P6 bifurcation run requires both FLOWLINE_BIFURCATION_CLASS and FLOWLINE_BIFURCATION_CASE" >&2
    exit 64
  fi
  # Idealized 3D OpenFOAM calibration only: the P6 0D registry remains pending
  # until all 2–3 planned cases for a class are promoted as reviewable receipts.
  python3 "$solve_dir/prepare_bifurcation_case.py" --class "$bifurcation_class" --case "$bifurcation_case" --case-dir "$solve_dir"
  blockMesh > log.blockMesh 2>&1
  checkMesh -allTopology -allGeometry > log.checkMesh 2>&1
  start=$(date +%s)
  icoFoam > log.icoFoam 2>&1
  end=$(date +%s)
  echo "$((end - start))" > solver-wall-seconds.txt
  python3 "$solve_dir/write_bifurcation_receipt.py" --case "$solve_dir" --output "$solve_dir/receipt.json"
  mkdir -p "$out_dir"
  cp "$solve_dir/case-spec.json" "$out_dir/case-spec.json"
  cp "$solve_dir/receipt.json" "$out_dir/receipt.json"
  cp "$solve_dir/bifurcation-tec.csv" "$out_dir/bifurcation-tec.csv"
  cp "$solve_dir/log.checkMesh" "$out_dir/log.checkMesh"
  cp "$solve_dir/log.icoFoam" "$out_dir/log.icoFoam"
  cp "$solve_dir/solver-wall-seconds.txt" "$out_dir/solver-wall-seconds.txt"
  echo "P6 bifurcation case complete: $out_dir/receipt.json"
  exit 0
fi

python3 "$solve_dir/prepare_geometry.py" --output "$solve_dir/geometry/straight-tube.vtp"

blockMesh > log.blockMesh 2>&1
checkMesh -allTopology -allGeometry > log.checkMesh 2>&1

start=$(date +%s)
icoFoam > log.icoFoam 2>&1
end=$(date +%s)
echo "$((end - start))" > solver-wall-seconds.txt

foamToVTK -latestTime > log.foamToVTK 2>&1 || true

python3 "$solve_dir/write_receipts.py" --case "$solve_dir" --output "$solve_dir/receipt.json"

# Copy only the reviewable artifacts to the mounted output directory.
mkdir -p "$out_dir/geometry"
cp "$solve_dir/receipt.json" "$out_dir/receipt.json"
cp "$solve_dir/cfd-tec.csv" "$out_dir/cfd-tec.csv"
cp "$solve_dir/geometry/straight-tube.vtp" "$out_dir/geometry/straight-tube.vtp"
cp "$solve_dir/solver-wall-seconds.txt" "$out_dir/solver-wall-seconds.txt"
cp "$solve_dir/log.checkMesh" "$out_dir/log.checkMesh"
cp "$solve_dir/log.icoFoam" "$out_dir/log.icoFoam"
echo "P5 reference case complete: $out_dir/receipt.json"
