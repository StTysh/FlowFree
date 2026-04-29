import { readFile } from "node:fs/promises";
import process from "node:process";

const minimumNodeMajor = 22;
const currentNodeMajor = Number(process.versions.node.split(".")[0]);

if (Number.isNaN(currentNodeMajor) || currentNodeMajor < minimumNodeMajor) {
  console.error(
    `FlowFree requires Node ${minimumNodeMajor}+ for the workspace tooling. Current: ${process.version}`,
  );
  process.exit(1);
}

const packageJson = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));

console.log(`FlowFree workspace bootstrap check`);
console.log(`Node: ${process.version}`);
console.log(`npm: ${packageJson.packageManager ?? "not declared"}`);
console.log(`Workspaces: ${packageJson.workspaces.join(", ")}`);
console.log(`Next step: npm install`);

