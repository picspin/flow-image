import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { promoteBifurcationCalibrations } from "../shared/bifurcation-calibration-node.mjs";

const output = fileURLToPath(new URL("../shared/bifurcation-calibrations.json", import.meta.url));
const calibrations = promoteBifurcationCalibrations();
writeFileSync(output, `${JSON.stringify({ version: "p6-bifurcation-promotion-v1", calibrations }, null, 2)}\n`);
console.log(`Promoted ${Object.keys(calibrations).length} bifurcation calibration classes to ${output}`);
