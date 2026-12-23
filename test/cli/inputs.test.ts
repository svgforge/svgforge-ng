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

  it("expands directories recursively with relative names", async () => {
    const dir = await makeTempDir("svgforge-inputs-");
    try {
      await mkdir(join(dir, "sub"), { recursive: true });
      await writeFile(join(dir, "a.svg"), SVG);
      await writeFile(join(dir, "sub", "b.svg"), SVG);
      const { entries, warnings } = await resolveInputs([dir]);
      assert.deepEqual(warnings, []);
      assert.deepEqual(
        entries.map((entry) => entry.name),
        ["a.svg", "sub/b.svg"],
      );
      assert.equal(entries[0]?.file, join(dir, "a.svg"));
    } finally {
      await removeDir(dir);
    }
  });

  it("accepts single .svg files and warns about non-SVG inputs", async () => {
    const dir = await makeTempDir("svgforge-inputs-");
    try {
      await writeFile(join(dir, "icon.svg"), SVG);
      await writeFile(join(dir, "note.txt"), "not an icon");
      const { entries, warnings } = await resolveInputs([
        join(dir, "icon.svg"),
        join(dir, "note.txt"),
      ]);
      assert.equal(entries.length, 1);
      assert.equal(entries[0]?.name, "icon.svg");
      assert.equal(warnings.length, 1);
      assert.match(warnings[0] as string, /ignoring non-SVG inputs/);
    } finally {
      await removeDir(dir);
    }
  });

  it("rejects missing inputs", async () => {
    const dir = await makeTempDir("svgforge-inputs-");
    try {
      await assert.rejects(resolveInputs([join(dir, "missing.svg")]), /input not found/);
    } finally {
      await removeDir(dir);
    }
  });

  it("rejects empty positionals", async () => {
    await assert.rejects(resolveInputs([]), /expected input files/);
  });

  it("rejects patterns without matches", async () => {
    const dir = await makeTempDir("svgforge-inputs-");
    const cwd = process.cwd();
    try {
      process.chdir(dir);
      await assert.rejects(resolveInputs(["nomatch*.svg"]), /pattern matched no files/);
    } finally {
      process.chdir(cwd);
      await removeDir(dir);
    }
  });

  it("rejects directories without .svg files", async () => {
    const dir = await makeTempDir("svgforge-inputs-");
    try {
      await assert.rejects(resolveInputs([dir]), /no \.svg files found/);
    } finally {
      await removeDir(dir);
    }
  });
});
