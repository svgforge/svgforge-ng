import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { repoRoot } from "./helpers.ts";

const distReady = existsSync(join(repoRoot(), "dist", "index.js"));
const facade = distReady
  ? await import("../dist/index.js")
  : ({} as Record<string, unknown>);
const advanced = distReady
  ? await import("../dist/advanced.js")
  : ({} as Record<string, unknown>);

describe("public surface", { skip: !distReady && "dist not built" }, () => {
  it("exposes the facade entry", () => {
    for (const name of [
      "run",
      "Spriter",
      "defineConfig",
      "resolveConfig",
      "configJsonSchema",
      "DEFAULT_MODES",
      "definePlugin",
      "PluginError",
      "shapeId",
      "DEFAULT_SHAPE_ID",
      "ensureTitle",
      "ShapeError",
      "FaultyFilesError",
      "loadConfigFile",
    ]) {
      assert.ok(
        (facade as Record<string, unknown>)[name] !== undefined,
        `missing facade export: ${name}`,
      );
    }
  });

  it("exposes the advanced entry", async () => {
    const names = [
      "getMode",
      "renderHtmlExample",
      "env",
      "namespaceShapeIds",
      "shapeToSvg",
      "optimizeShapes",
      "optimizeShapesParallel",
      "optimizeShapesStream",
      "shouldParallelize",
      "isSerializable",
      "PARALLEL_MIN_BYTES",
      "prewarmPool",
      "terminatePool",
      "resolveWorkerCount",
      "createProgressBar",
      "formatSummary",
      "printSummary",
      "runHook",
    ];
    for (const name of names) {
      assert.ok(
        (advanced as Record<string, unknown>)[name] !== undefined,
        `missing advanced export: ${name}`,
      );
    }
  });
});
