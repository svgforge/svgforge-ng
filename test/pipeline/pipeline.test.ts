import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, it } from "node:test";
import { run } from "../../src/pipeline/run.ts";
import { fixtureDir, makeTempDir, removeDir } from "../helpers.ts";

describe("run", () => {
  it("builds symbol sprite, css and example", async () => {
    const out = await makeTempDir("svgforge-run-");
    try {
      const result = await run({
        inputDir: fixtureDir(),
        dest: out,
        svgo: false,
      });
      assert.deepEqual([...result.files].sort(), [
        join(out, "sprite.symbol.css"),
        join(out, "sprite.symbol.html"),
        join(out, "sprite.symbol.svg"),
      ]);
      const svg = await readFile(join(out, "sprite.symbol.svg"), "utf8");
      assert.match(svg, /<symbol id="circle"/);
      assert.match(svg, /<rect/);
      assert.equal(result.processed, 4);
      assert.equal(result.excluded, 0);
    } finally {
      await removeDir(out);
    }
  });

  it("injects titles by default and skips them when disabled", async () => {
    const withTitle = await makeTempDir("svgforge-title-");
    const withoutTitle = await makeTempDir("svgforge-notitle-");
    try {
      await run({ inputDir: fixtureDir(), dest: withTitle, svgo: false });
      const titled = await readFile(
        join(withTitle, "sprite.symbol.svg"),
        "utf8",
      );
      assert.match(titled, /<title>circle<\/title>/);
      await run({
        inputDir: fixtureDir(),
        dest: withoutTitle,
        svgo: false,
        shape: { accessibility: { autoTitle: false } },
      });
      const plain = await readFile(
        join(withoutTitle, "sprite.symbol.svg"),
        "utf8",
      );
      assert.doesNotMatch(plain, /<title/);
    } finally {
      await removeDir(withTitle);
      await removeDir(withoutTitle);
    }
  });

  it("applies custom SVGO options", async () => {
    const out = await makeTempDir("svgforge-svgoopts-");
    try {
      await run({
        inputDir: fixtureDir(),
        dest: out,
        svgoOptions: { plugins: [] },
      });
      const svg = await readFile(join(out, "sprite.symbol.svg"), "utf8");
      assert.match(svg, /<rect/);
    } finally {
      await removeDir(out);
    }
  });

  it("optimizes with svgo by default", async () => {
    const out = await makeTempDir("svgforge-svgo-");
    try {
      await run({ inputDir: fixtureDir(), dest: out });
      const svg = await readFile(join(out, "sprite.symbol.svg"), "utf8");
      assert.match(svg, /<path/);
      assert.doesNotMatch(svg, /<rect/);
    } finally {
      await removeDir(out);
    }
  });

  it("renders explicit file lists", async () => {
    const out = await makeTempDir("svgforge-files-");
    try {
      const result = await run(
        { dest: out, mode: { stack: {} }, svgo: false },
        [],
        { files: [join(fixtureDir(), "circle.svg")] },
      );
      assert.equal(result.files.length, 3);
      const svg = await readFile(join(out, "sprite.stack.svg"), "utf8");
      assert.match(svg, /id="circle"/);
      assert.doesNotMatch(svg, /id="rect"/);
    } finally {
      await removeDir(out);
    }
  });

  it("resolves without writing in dry-run", async () => {
    const out = await makeTempDir("svgforge-dry-");
    await removeDir(out);
    const result = await run({
      inputDir: fixtureDir(),
      dest: out,
      dryRun: true,
      svgo: false,
    });
    assert.equal(result.files.length, 3);
    await assert.rejects(readFile(join(out, "sprite.symbol.svg"), "utf8"));
  });

  it("honors custom example templates", async () => {
    const dir = await makeTempDir("svgforge-example-");
    try {
      const shell = join(dir, "shell.vto");
      await writeFile(shell, "<html><body>CUSTOM {{ mode }}</body></html>");
      const out = join(dir, "out");
      await run({
        inputDir: fixtureDir(),
        dest: out,
        mode: { symbol: {} },
        svgo: false,
        templates: { example: { symbol: shell } },
      });
      const html = await readFile(join(out, "sprite.symbol.html"), "utf8");
      assert.match(html, /^<html><body>CUSTOM symbol/);
    } finally {
      await removeDir(dir);
    }
  });

  it("resolves custom figure templates relative to the working directory", async () => {
    const dir = await makeTempDir("svgforge-figure-");
    const cwd = process.cwd();
    try {
      await mkdir(join(dir, "tpl"));
      await mkdir(join(dir, "figures"));
      await writeFile(
        join(dir, "tpl", "shell.vto"),
        "<html><body>{{ for shape of shapes }}{{ include figure { shape, spriteFile, mode, cssFile } }}{{ /for }}</body></html>",
      );
      await writeFile(
        join(dir, "figures", "figure.vto"),
        '<b class="fig">{{ shape.id }}</b>',
      );
      process.chdir(dir);
      const out = join(dir, "out");
      await run({
        inputDir: fixtureDir(),
        dest: out,
        mode: { symbol: {} },
        svgo: false,
        templates: {
          example: { symbol: "./tpl/shell.vto" },
          figure: { symbol: "./figures/figure.vto" },
        },
      });
      const html = await readFile(join(out, "sprite.symbol.html"), "utf8");
      assert.match(html, /<b class="fig">circle<\/b>/);
    } finally {
      process.chdir(cwd);
      await removeDir(dir);
    }
  });

  it("applies custom id generators", async () => {
    const out = await makeTempDir("svgforge-gen-");
    try {
      const result = await run(
        {
          inputDir: fixtureDir(),
          dest: out,
          mode: { symbol: {} },
          svgo: false,
          shape: { id: { generator: "icon-%s" } },
        },
        [],
      );
      const svg = await readFile(join(out, "sprite.symbol.svg"), "utf8");
      assert.match(svg, /id="icon-circle"/);
      assert.equal(result.processed, 4);
    } finally {
      await removeDir(out);
    }
  });

  it("honors custom output names and skips disabled artifacts", async () => {
    const dir = await makeTempDir("svgforge-output-");
    try {
      const out = join(dir, "out");
      const result = await run({
        inputDir: fixtureDir(),
        dest: out,
        svgo: false,
        mode: { symbol: { sprite: "icons.svg", example: "icons.html" } },
      });
      assert.deepEqual([...result.files].sort(), [
        join(out, "icons.css"),
        join(out, "icons.html"),
        join(out, "icons.svg"),
      ]);
      const html = await readFile(join(out, "icons.html"), "utf8");
      assert.match(html, /icons\.svg#badge/);
    } finally {
      await removeDir(dir);
    }
  });

  it("fails for missing custom templates", async () => {
    const out = await makeTempDir("svgforge-tpl-missing-");
    try {
      await assert.rejects(
        run({
          inputDir: fixtureDir(),
          dest: out,
          mode: { symbol: {} },
          svgo: false,
          templates: { example: { symbol: join("nowhere", "missing.vto") } },
        }),
        /missing\.vto/,
      );
    } finally {
      await removeDir(out);
    }
  });

  it("aggregates optimize failures naming every file", async () => {
    const dir = await makeTempDir("svgforge-opterr-");
    try {
      const result = run({
        inputDir: fixtureDir(),
        dest: join(dir, "out"),
        mode: { symbol: {} },
        svgoOptions: { plugins: [{ name: "nonexistent-plugin-xyz" }] },
      });
      await assert.rejects(result, (error: unknown) => {
        assert.match((error as Error).message, /Cannot optimize 4 shape\(s\):/);
        for (const name of [
          "badge.svg",
          "circle.svg",
          "rect.svg",
          "tall.svg",
        ]) {
          assert.match((error as Error).message, new RegExp(name));
        }
        return true;
      });
    } finally {
      await removeDir(dir);
    }
  });
});
