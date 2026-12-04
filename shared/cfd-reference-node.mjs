/*
 * Node-only loader for the P5 committed reference artifacts. It reads the real
 * OpenFOAM receipts from disk and installs them into the browser-safe contract
 * module. The browser loads the same files from web/p5/ instead.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { setReferenceArtifacts } from "./cfd-reference.mjs";

const RUN_1 = fileURLToPath(new URL("../container/p5/reference-run/", import.meta.url));
const RUN_2 = fileURLToPath(new URL("../container/p5/reference-run-2/", import.meta.url));

function tryRead(path) {
  try { return readFileSync(path, "utf8"); } catch { return null; }
}

const receipt = tryRead(`${RUN_1}receipt.json`);
const tecCsv = tryRead(`${RUN_1}cfd-tec.csv`);
const receiptRun2 = tryRead(`${RUN_2}receipt.json`);
const inletTable = tryRead(fileURLToPath(new URL("../container/p5/case/0/inlet-aif.table", import.meta.url)));

setReferenceArtifacts({ receipt, tecCsv, receiptRun2, inletTable });
