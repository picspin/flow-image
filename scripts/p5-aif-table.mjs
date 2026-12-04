/*
 * Generate the P5 CFD inlet boundary condition from the 0D AIF.
 *
 * The 0D forward model is deterministic, so the coupled inlet table is written
 * as a committed artifact (container/p5/case/inlet-aif.table). The container
 * copies it into 0/T at run time, which keeps the CFD/0D coupling explicit and
 * reviewable instead of hidden inside a solver dictionary.
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createDefaultInput, simulate } from "../shared/zero-d.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const scenario = process.argv[2] ?? "ccta";

const result = simulate({ ...createDefaultInput(), scenario, evaluationId: scenario });
const points = result.points.map((point) => [Number(point.tS.toFixed(4)), Number(point.roiMgMl.toFixed(6))]);

// OpenFOAM `table` boundary format: a list of (time value) pairs.
const tableText = `(\n${points.map(([t, c]) => `    (${t} ${c})`).join("\n")}\n)\n`;
const tablePath = join(ROOT, "container", "p5", "case", "0", "inlet-aif.table");
mkdirSync(dirname(tablePath), { recursive: true });
writeFileSync(tablePath, tableText);

let peak = points[0];
for (const p of points) if (p[1] > peak[1]) peak = p;
console.log(JSON.stringify({ scenario, samples: points.length, endTimeS: points.at(-1)[0], peakTimeS: peak[0], peakMgIml: peak[1], tablePath }, null, 2));
