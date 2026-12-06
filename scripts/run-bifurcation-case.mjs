import { mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const [classId, caseId] = process.argv.slice(2);
if (!classId || !caseId) {
  throw new Error("Usage: npm run cfd:bifurcation:prepare -- <class-id> <case-id>");
}
const output = resolve(`.pi/workspace/p6/${classId}-${caseId}`);
mkdirSync(output, { recursive: true });
const result = spawnSync("docker", [
  "run", "--rm", "--platform", "linux/arm64",
  "-e", `FLOWLINE_BIFURCATION_CLASS=${classId}`,
  "-e", `FLOWLINE_BIFURCATION_CASE=${caseId}`,
  "-v", `${output}:/work/out`, "flowline-cfd:p5"
], { stdio: "inherit" });
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);
