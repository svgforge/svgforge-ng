import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, it } from "node:test";
import { loadConfigFile } from "../../src/config/loader.ts";
import { resolveConfig } from "../../src/config/schema.ts";
import { makeTempDir, removeDir } from "../helpers.ts";

async function load(text: string, name = "svgforge.json"): Promise<unknown> {
  const dir = await makeTempDir("svgforge-jsonc-");
  try {
    const file = join(dir, name);
    await writeFile(file, text);
    return await loadConfigFile(file);
  } finally {
    await removeDir(dir);
  }
}

describe("stripJsonc", () => {
  it("strips line comments", async () => {
    assert.deepEqual(await load('{\n// pick a mode\n"mode": {"symbol": {}} // trailing\n}'), {
      mode: { symbol: {} },
    });
  });

  it("strips multi-line block comments", async () => {
    assert.deepEqual(await load('{\n/* pick\na mode */\n"mode": {"symbol": {}}\n}'), {
      mode: { symbol: {} },
    });
  });

  it("keeps comment markers inside strings", async () => {
    assert.deepEqual(await load('{"inputDir": "https://example.org/x", "dest": "a/*b*/c"}'), {
      inputDir: "https://example.org/x",
      dest: "a/*b*/c",
    });
  });

  it("survives escaped quotes before comment markers", async () => {
    assert.deepEqual(await load('{"name": "a\\"//b", "mode": {"symbol": {}} // done\n}'), {
      name: 'a"//b',
      mode: { symbol: {} },
    });
  });

  it("accepts trailing commas", async () => {
    assert.deepEqual(await load('{"mode": {"symbol": {}, "stack": {},}, "dryRun": false,}'), {
      mode: { symbol: {}, stack: {} },
      dryRun: false,
    });
  });

  it("accepts trailing commas followed by comments", async () => {
    assert.deepEqual(await load('{"mode": {"symbol": {}}, // pick a mode\n}'), {
      mode: { symbol: {} },
    });
    assert.deepEqual(await load('{"mode": {"symbol": {}}, /* pick a mode */ }'), {
      mode: { symbol: {} },
    });
  });

  it("keeps error positions after stripping", async () => {
    await assert.rejects(load('{\n// comment\n"mode": { "symbol": {},\n"oops"\n}'), /line 5/);
  });

  it("rejects unterminated block comments", async () => {
    await assert.rejects(load('{"mode": /* never ends'), /unterminated/);
  });

  it("reads .jsonc files", async () => {
    assert.deepEqual(await load('{\n// config\n"mode": {"symbol": {}}\n}', "svgforge.jsonc"), {
      mode: { symbol: {} },
    });
  });

  it("still parses plain JSON", async () => {
    assert.deepEqual(await load('{"mode": {"symbol": {}}}'), {
      mode: { symbol: {} },
    });
  });

  it("tolerates the $schema key", async () => {
    const config = resolveConfig(
      await load('{"$schema": "./schema.json", "mode": {"symbol": {}}}'),
    );
    assert.equal("$schema" in config, false);
    assert.deepEqual(config.mode, { symbol: {} });
  });

  it("rejects JavaScript config files", async () => {
    await assert.rejects(
      load("export default {}", "svgforge.config.js"),
      /JavaScript config files are not supported/,
    );
  });

  it("rejects JSON that is not an object", async () => {
    await assert.rejects(load("[]"), /must contain a JSON object/);
    await assert.rejects(load('"text"'), /must contain a JSON object/);
    await assert.rejects(load("null"), /must contain a JSON object/);
  });
});
