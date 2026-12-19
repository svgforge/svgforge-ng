import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, it } from "node:test";
import { configJsonSchema } from "../../src/config/schema.ts";
import { repoRoot } from "../helpers.ts";

describe("config JSON schema", () => {
  it("matches the checked-in schema file", async () => {
    const file = join(repoRoot(), "schema", "svgforge-config.schema.json");
    assert.deepEqual(JSON.parse(await readFile(file, "utf8")), {
      $schema: "https://json-schema.org/draft/2020-12/schema",
      $id: "https://github.com/svgforge/svgforge-ng/schema/svgforge-config.schema.json",
      title: "svgforge-ng config",
      ...configJsonSchema(),
    });
  });

  it("covers the main config keys", () => {
    const schema = configJsonSchema() as {
      properties: Record<string, unknown>;
    };
    for (const key of [
      "inputDir",
      "dest",
      "svgo",
      "svgoOptions",
      "namespaceIds",
      "plugins",
      "shape",
      "variables",
      "templates",
      "mode",
      "dryRun",
      "logFile",
      "continueOnError",
    ]) {
      assert.ok(key in schema.properties, `missing schema key: ${key}`);
    }
  });
});
