import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const requiredPaths = [
  "package.json",
  "tsconfig.base.json",
  "tsconfig.json",
  "packages/shared-types/package.json",
  "packages/shared-types/dist/index.js",
  "packages/config/package.json",
  "packages/config/dist/index.js",
  "packages/shared-client/package.json",
  "packages/shared-client/dist/index.js",
  "packages/test-fixtures/package.json",
  "packages/test-fixtures/dist/index.js",
];

for (const relativePath of requiredPaths) {
  await access(path.join(rootDir, relativePath));
}

const packageJson = JSON.parse(await readFile(path.join(rootDir, "package.json"), "utf8"));
const requiredWorkspaceGlobs = ["apps/*", "services/*", "packages/*"];

for (const workspaceGlob of requiredWorkspaceGlobs) {
  if (!packageJson.workspaces.includes(workspaceGlob)) {
    throw new Error(`Missing workspace glob: ${workspaceGlob}`);
  }
}

const configModule = await import(
  pathToFileURL(path.join(rootDir, "packages/config/dist/index.js")).href
);
const sharedTypesModule = await import(
  pathToFileURL(path.join(rootDir, "packages/shared-types/dist/index.js")).href
);

if (configModule.DEFAULT_SETTINGS.insertionMode !== "simulated-typing") {
  throw new Error("Default insertion mode drifted from the Milestone 1 contract.");
}

if (!sharedTypesModule.ORCHESTRATOR_STATES.includes("idle")) {
  throw new Error("Shared orchestrator states are incomplete.");
}

console.log("Workspace validation passed.");

