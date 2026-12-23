import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { describe, it } from "node:test";
import { run } from "../../src/pipeline/run.ts";
import { definePlugin } from "../../src/plugins/types.ts";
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
        join(out, "manifest.json"),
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

  it("rejects dest that is not a directory", async () => {
    const dir = await makeTempDir("svgforge-destfile-");
    try {
      const file = join(dir, "out.svg");
      await writeFile(file, "not a directory");
      await assert.rejects(
        run({ inputDir: fixtureDir(), dest: file, svgo: false }),
        /dest must be a directory/,
      );
    } finally {
      await removeDir(dir);
    }
  });

  it("reads shape contents from overrides without disk access", async () => {
    const dir = await makeTempDir("svgforge-contents-");
    try {
      const file = join(dir, "virtual.svg");
      const result = await run({ dest: join(dir, "out"), svgo: false, mode: { symbol: {} } }, [], {
        entries: [{ file, name: "virtual.svg" }],
        contents: {
          [file]: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><circle r="4"/></svg>',
        },
      });
      assert.equal(result.processed, 1);
      assert.equal(existsSync(file), false);
      const svg = await readFile(join(dir, "out", "sprite.symbol.svg"), "utf8");
      assert.match(svg, /<symbol id="virtual"/);
    } finally {
      await removeDir(dir);
    }
  });

  it("collects plugin log lines as warnings", async () => {
    const out = await makeTempDir("svgforge-log-");
    try {
      const logger = definePlugin({
        name: "logger",
        hooks: {
          "shape:loaded": (state, context) => {
            context.log?.("from plugin");
            return state;
          },
        },
      });
      const result = await run({ inputDir: fixtureDir(), dest: out, svgo: false }, [logger]);
      assert.deepEqual(result.warnings, ["from plugin"]);
    } finally {
      await removeDir(out);
    }
  });

  it("injects titles by default and skips them when disabled", async () => {
    const withTitle = await makeTempDir("svgforge-title-");
    const withoutTitle = await makeTempDir("svgforge-notitle-");
    try {
      await run({ inputDir: fixtureDir(), dest: withTitle, svgo: false });
      const titled = await readFile(join(withTitle, "sprite.symbol.svg"), "utf8");
      assert.match(titled, /<title>circle<\/title>/);
      await run({
        inputDir: fixtureDir(),
        dest: withoutTitle,
        svgo: false,
        plugins: { title: false },
      });
      const plain = await readFile(join(withoutTitle, "sprite.symbol.svg"), "utf8");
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
      const result = await run({ dest: out, mode: { stack: {} }, svgo: false }, [], {
        files: [join(fixtureDir(), "circle.svg")],
      });
      assert.equal(result.files.length, 4);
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
    assert.equal(result.files.length, 4);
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
      await writeFile(join(dir, "figures", "figure.vto"), '<b class="fig">{{ shape.id }}</b>');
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
        join(out, "manifest.json"),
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
        for (const name of ["badge.svg", "circle.svg", "rect.svg", "tall.svg"]) {
          assert.match((error as Error).message, new RegExp(name));
        }
        return true;
      });
    } finally {
      await removeDir(dir);
    }
  });

  it("writes the faulty log before aborting in strict mode", async () => {
    const dir = await makeTempDir("svgforge-log-");
    try {
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><circle r="4"/></svg>';
      await writeFile(join(dir, "good.svg"), svg);
      await writeFile(join(dir, "bad.svg"), "<not svg");
      const log = join(dir, "logs", "faulty.log");
      await assert.rejects(
        run({
          inputDir: dir,
          dest: join(dir, "out"),
          mode: { symbol: {} },
          svgo: false,
          logFile: log,
        }),
        /Cannot load 1 file\(s\):/,
      );
      const body = await readFile(log, "utf8");
      assert.equal(body.trimEnd().split("\n").length, 1);
      assert.match(body, /bad\.svg/);
      assert.ok(!existsSync(join(dir, "out", "sprite.symbol.svg")));
    } finally {
      await removeDir(dir);
    }
  });

  it("continues with the valid files and logs the faulty ones", async () => {
    const dir = await makeTempDir("svgforge-cont-");
    try {
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><circle r="4"/></svg>';
      await writeFile(join(dir, "good.svg"), svg);
      await writeFile(join(dir, "bad.svg"), "<not svg");
      const log = join(dir, "faulty.log");
      const result = await run({
        inputDir: dir,
        dest: join(dir, "out"),
        mode: { symbol: {} },
        svgo: false,
        continueOnError: true,
        logFile: log,
      });
      assert.equal(result.processed, 1);
      assert.equal(result.faulty.length, 1);
      assert.equal(result.logFile, log);
      const sprite = await readFile(join(dir, "out", "sprite.symbol.svg"), "utf8");
      assert.match(sprite, /<symbol id="good"/);
      const body = await readFile(log, "utf8");
      assert.match(body, /^".*bad\.svg"; .+\n$/);
    } finally {
      await removeDir(dir);
    }
  });

  it("sorts the log by file and keeps each fault reason", async () => {
    const dir = await makeTempDir("svgforge-logdetails-");
    try {
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><circle r="4"/></svg>';
      await writeFile(join(dir, "good.svg"), svg);
      await writeFile(join(dir, "z-bad.svg"), "<not svg");
      await writeFile(join(dir, "a-bad.svg"), "<also not svg");
      await writeFile(join(dir, "3d-view.svg"), svg);
      const log = join(dir, "faulty.log");
      const result = await run({
        inputDir: dir,
        dest: join(dir, "out"),
        mode: { symbol: {} },
        svgo: false,
        continueOnError: true,
        logFile: log,
      });
      assert.equal(result.processed, 1);
      assert.equal(result.faulty.length, 3);
      const lines = (await readFile(log, "utf8")).trimEnd().split("\n");
      assert.deepEqual(
        lines.map((line) => line.slice(1, line.indexOf('"', 2))).map((file) => basename(file)),
        ["3d-view.svg", "a-bad.svg", "z-bad.svg"],
      );
      assert.match(lines[0] as string, /"; invalid shape id '3d-view'$/);
      assert.match(lines[1] as string, /"; unclosed xml tag\(s\): also$/);
      assert.match(lines[2] as string, /"; unclosed xml tag\(s\): not$/);
    } finally {
      await removeDir(dir);
    }
  });

  it("fails when continue-on-error leaves no valid shapes", async () => {
    const dir = await makeTempDir("svgforge-noneok-");
    try {
      const log = join(dir, "faulty.log");
      await writeFile(join(dir, "bad.svg"), "<not svg");
      await assert.rejects(
        run({
          inputDir: dir,
          dest: join(dir, "out"),
          mode: { symbol: {} },
          svgo: false,
          continueOnError: true,
          logFile: log,
        }),
        /no valid shapes left/,
      );
      assert.match(await readFile(log, "utf8"), /bad\.svg/);
    } finally {
      await removeDir(dir);
    }
  });

  it("skips the faulty log on a dry run", async () => {
    const dir = await makeTempDir("svgforge-drylog-");
    try {
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><circle r="4"/></svg>';
      await writeFile(join(dir, "good.svg"), svg);
      await writeFile(join(dir, "bad.svg"), "<not svg");
      const log = join(dir, "faulty.log");
      const result = await run({
        inputDir: dir,
        dest: join(dir, "out"),
        mode: { symbol: {} },
        svgo: false,
        dryRun: true,
        continueOnError: true,
        logFile: log,
      });
      assert.equal(result.faulty.length, 1);
      assert.equal(result.logFile, undefined);
      assert.ok(!existsSync(log));
    } finally {
      await removeDir(dir);
    }
  });

  it("applies the internal aria plugin and honors its config toggle", async () => {
    const withAria = await makeTempDir("svgforge-aria-");
    const withoutAria = await makeTempDir("svgforge-noaria-");
    try {
      await run({ inputDir: fixtureDir(), dest: withAria, svgo: false });
      const sprite = await readFile(join(withAria, "sprite.symbol.svg"), "utf8");
      assert.match(sprite, /^<svg[^>]*aria-hidden="true" focusable="false"/);
      const page = await readFile(join(withAria, "sprite.symbol.html"), "utf8");
      assert.match(page, /<svg[^>]*aria-hidden="true"/);

      await run({
        inputDir: fixtureDir(),
        dest: withoutAria,
        svgo: false,
        plugins: { aria: false },
      });
      const plain = await readFile(join(withoutAria, "sprite.symbol.svg"), "utf8");
      assert.doesNotMatch(plain, /aria-hidden|focusable/);
      const plainPage = await readFile(join(withoutAria, "sprite.symbol.html"), "utf8");
      assert.doesNotMatch(plainPage, /aria-hidden/);
    } finally {
      await removeDir(withAria);
      await removeDir(withoutAria);
    }
  });

  it("rewrites raw sources through the source:loaded hook", async () => {
    const dir = await makeTempDir("svgforge-source-");
    try {
      await writeFile(
        join(dir, "nodims.svg"),
        '<svg xmlns="http://www.w3.org/2000/svg"><circle r="4"/></svg>',
      );
      const inject = definePlugin({
        name: "inject-size",
        hooks: {
          "source:loaded": (state) => ({
            input: {
              ...state.input,
              xml: state.input.xml.replace("<svg ", '<svg width="8" height="7" '),
            },
          }),
        },
      });
      const result = await run(
        {
          inputDir: dir,
          dest: join(dir, "out"),
          svgo: false,
          mode: { symbol: {} },
        },
        [inject],
      );
      assert.equal(result.processed, 1);
      const manifest = JSON.parse(
        await readFile(join(dir, "out", "manifest.json"), "utf8"),
      ) as Record<string, unknown>;
      assert.deepEqual(manifest.nodims, {
        viewBox: "0 0 8 7",
        width: 8,
        height: 7,
      });
    } finally {
      await removeDir(dir);
    }
  });

  it("omits the log when no file is faulty", async () => {
    const dir = await makeTempDir("svgforge-nolog-");
    try {
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><circle r="4"/></svg>';
      await writeFile(join(dir, "good.svg"), svg);
      const log = join(dir, "faulty.log");
      const result = await run({
        inputDir: dir,
        dest: join(dir, "out"),
        mode: { symbol: {} },
        svgo: false,
        logFile: log,
      });
      assert.equal(result.faulty.length, 0);
      assert.equal(result.logFile, undefined);
      assert.ok(!existsSync(log));
    } finally {
      await removeDir(dir);
    }
  });
});
