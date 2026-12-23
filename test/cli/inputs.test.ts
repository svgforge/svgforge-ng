import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, it } from "node:test";
import { resolveInputs } from "../../src/cli/inputs.ts";
import { makeTempDir, removeDir } from "../helpers.ts";

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><circle r="4"/></svg>';

describe("resolveInputs", () => {
  it("keeps the ./ marker base with a leading ./ anchor", async () => {
    const dir = await makeTempDir("svgforge-inputs-");
    const cwd = process.cwd();
    try {
      await mkdir(join(dir, "src", "tango", "actions"), { recursive: true });
      await writeFile(join(dir, "src", "tango", "actions", "new.svg"), SVG);
      process.chdir(dir);
      const plain = await resolveInputs(["src/tango/./**/*.svg"]);
      const anchored = await resolveInputs(["./src/tango/./**/*.svg"]);
      assert.deepEqual(plain.entries, anchored.entries);
      assert.equal(anchored.entries[0]?.name, "actions/new.svg");
    } finally {
      process.chdir(cwd);
      await removeDir(dir);
    }
  });

  it("does not treat the ./ inside ../ as a marker", async () => {
    const dir = await makeTempDir("svgforge-inputs-");
    const cwd = process.cwd();
    try {
      await mkdir(join(dir, "icons"), { recursive: true });
      await mkdir(join(dir, "sub"), { recursive: true });
      await writeFile(join(dir, "icons", "a.svg"), SVG);
      process.chdir(join(dir, "sub"));
      const { entries } = await resolveInputs(["../icons/*.svg"]);
      assert.equal(entries[0]?.name, "../icons/a.svg");
    } finally {
      process.chdir(cwd);
      await removeDir(dir);
    }
  });
});
