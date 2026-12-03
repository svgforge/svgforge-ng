import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, it } from "node:test";
import { resolveSvgoOptions } from "../../src/optimize/svgo-config.ts";
import { run } from "../../src/pipeline/run.ts";
import { makeTempDir, removeDir } from "../helpers.ts";

describe("resolveSvgoOptions", () => {
  it("returns explicit options when no config file exists", async () => {
    const dir = await makeTempDir("svgforge-svgo-none-");
    try {
      assert.deepEqual(await resolveSvgoOptions({ multipass: true }, dir), {
        multipass: true,
      });
      assert.equal(await resolveSvgoOptions(undefined, dir), undefined);
    } finally {
      await removeDir(dir);
    }
  });

  it("discovers svgo.config.mjs and merges explicit options over it", async () => {
    const dir = await makeTempDir("svgforge-svgo-mjs-");
    try {
      await writeFile(
        join(dir, "svgo.config.mjs"),
        "export default { multipass: true, floatPrecision: 2 };\n",
      );
      assert.deepEqual(await resolveSvgoOptions(undefined, dir), {
        multipass: true,
        floatPrecision: 2,
      });
      assert.deepEqual(await resolveSvgoOptions({ floatPrecision: 4 }, dir), {
        multipass: true,
        floatPrecision: 4,
      });
      assert.equal(await resolveSvgoOptions("nope", dir), "nope");
    } finally {
      await removeDir(dir);
    }
  });

  it("discovers a CommonJS svgo.config.js", async () => {
    const dir = await makeTempDir("svgforge-svgo-cjs-");
    try {
      await writeFile(
        join(dir, "svgo.config.js"),
        "module.exports = { multipass: true };\n",
      );
      assert.deepEqual(await resolveSvgoOptions(undefined, dir), {
        multipass: true,
      });
    } finally {
      await removeDir(dir);
    }
  });

  it("fails with a clear error for an invalid config file", async () => {
    const dir = await makeTempDir("svgforge-svgo-invalid-");
    try {
      await writeFile(join(dir, "svgo.config.mjs"), "export default 42;\n");
      await assert.rejects(
        resolveSvgoOptions(undefined, dir),
        /Cannot load SVGO config: Invalid config file/,
      );
    } finally {
      await removeDir(dir);
    }
  });

  it("keeps titles when run() discovers a config without removeTitle", async () => {
    const dir = await makeTempDir("svgforge-svgo-run-");
    const cwd = process.cwd();
    try {
      await mkdir(join(dir, "icons"));
      await writeFile(
        join(dir, "icons", "circle.svg"),
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><circle cx="4" cy="4" r="3"/></svg>',
      );
      await writeFile(
        join(dir, "svgo.config.mjs"),
        'export default { plugins: [{ name: "preset-default" }] };\n',
      );
      process.chdir(dir);
      await run({
        inputDir: "icons",
        dest: "out",
        mode: { symbol: { example: false } },
      });
      const sprite = await readFile(
        join(dir, "out", "sprite.symbol.svg"),
        "utf8",
      );
      assert.match(sprite, /<title>circle<\/title>/);
    } finally {
      process.chdir(cwd);
      await removeDir(dir);
    }
  });

  it("does not load the config when svgo is disabled", async () => {
    const dir = await makeTempDir("svgforge-svgo-off-");
    const cwd = process.cwd();
    try {
      await mkdir(join(dir, "icons"));
      await writeFile(
        join(dir, "icons", "circle.svg"),
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><circle/></svg>',
      );
      await writeFile(join(dir, "svgo.config.mjs"), "export default 42;\n");
      process.chdir(dir);
      const result = await run({
        inputDir: "icons",
        dest: "out",
        svgo: false,
        mode: { symbol: { example: false } },
      });
      assert.equal(result.files.length, 2);
    } finally {
      process.chdir(cwd);
      await removeDir(dir);
    }
  });
});
