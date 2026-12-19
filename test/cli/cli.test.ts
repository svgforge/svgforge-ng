import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fixtureDir, makeTempDir, removeDir, repoRoot } from "../helpers.ts";

const hasDist = existsSync(join(repoRoot(), "dist", "cli.js"));

function cli(...args: string[]): {
  status: number;
  stdout: string;
  stderr: string;
} {
  const result = spawnSync(
    process.execPath,
    [join(repoRoot(), "dist", "cli.js"), ...args],
    {
      encoding: "utf8",
    },
  );
  return {
    status: result.status ?? -1,
    stdout: result.stdout,
    stderr: result.stderr,
  };
}

async function writeConfig(
  dir: string,
  config: Record<string, unknown>,
): Promise<string> {
  const file = join(dir, "svgforge.json");
  await writeFile(file, JSON.stringify(config));
  return file;
}

describe("cli", { skip: !hasDist && "dist not built" }, () => {
  it("builds from a directory with progress and summary", async () => {
    const out = await makeTempDir("svgforge-cli-");
    try {
      const result = cli(
        fixtureDir(),
        "--dest",
        out,
        "--mode",
        "symbol",
        "--no-svgo",
      );
      assert.equal(result.status, 0);
      assert.equal(result.stdout, "");
      assert.match(result.stderr, /4\/4 \(100\.0%\)/);
      assert.match(result.stderr, /shapes\s+4 processed/);
      assert.match(result.stderr, /modes\s+symbol \(example: yes\)/);
      assert.match(result.stderr, new RegExp(`output\\s+4 files → ${out}`));
      assert.ok(existsSync(join(out, "sprite.symbol.svg")));
    } finally {
      await removeDir(out);
    }
  });

  it("accepts explicit .svg files", async () => {
    const dir = await makeTempDir("svgforge-files-");
    const out = join(dir, "out");
    try {
      const result = cli(
        join(fixtureDir(), "circle.svg"),
        join(fixtureDir(), "rect.svg"),
        "--dest",
        out,
        "--mode",
        "symbol",
        "--no-svgo",
      );
      assert.equal(result.status, 0);
      const svg = await readFile(join(out, "sprite.symbol.svg"), "utf8");
      assert.match(svg, /id="circle"/);
      assert.match(svg, /id="rect"/);
    } finally {
      await removeDir(dir);
    }
  });

  it("builds from a config file without positionals", async () => {
    const dir = await makeTempDir("svgforge-config-only-");
    const out = join(dir, "out");
    try {
      const config = await writeConfig(dir, {
        inputDir: fixtureDir(),
        dest: out,
        mode: { stack: {} },
        svgo: false,
      });
      const result = cli("--config", config);
      assert.equal(result.status, 0);
      assert.ok(existsSync(join(out, "sprite.stack.svg")));
    } finally {
      await removeDir(dir);
    }
  });

  it("merges CLI flags over the config file", async () => {
    const dir = await makeTempDir("svgforge-merge-");
    const flagged = join(dir, "flagged");
    try {
      const config = await writeConfig(dir, {
        inputDir: fixtureDir(),
        dest: join(dir, "file"),
        mode: { symbol: {} },
        svgo: false,
        shape: { id: { separator: "__" } },
      });
      const result = cli(
        "--config",
        config,
        "--dest",
        flagged,
        "--shape-id-generator",
        "icon-%s",
      );
      assert.equal(result.status, 0);
      const svg = await readFile(join(flagged, "sprite.symbol.svg"), "utf8");
      assert.match(svg, /id="icon-circle"/);
    } finally {
      await removeDir(dir);
    }
  });

  it("rejects unknown config keys with a clear error", async () => {
    const dir = await makeTempDir("svgforge-strict-");
    try {
      const config = await writeConfig(dir, {
        inputDir: fixtureDir(),
        dest: dir,
        bogus: true,
      });
      const result = cli("--config", config);
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /invalid config/);
      assert.match(result.stderr, /bogus/);
    } finally {
      await removeDir(dir);
    }
  });

  it("names the config file and hints at old keys", async () => {
    const dir = await makeTempDir("svgforge-old-keys-");
    try {
      const config = await writeConfig(dir, {
        inputDir: fixtureDir(),
        dest: dir,
        mode: { symbol: {} },
        svg: {},
      });
      const result = cli("--config", config);
      assert.notEqual(result.status, 0);
      assert.ok(result.stderr.includes(`"${config}"`));
      assert.match(result.stderr, /svg-sprite\/svgforge keys/);
      assert.match(result.stderr, /differences-svg-sprite\.md/);
    } finally {
      await removeDir(dir);
    }
  });

  it("rejects invalid mode names", async () => {
    const result = cli(fixtureDir(), "--mode", "css");
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /invalid config/);
  });

  it("uses workers for large inputs", async () => {
    const dir = await makeTempDir("svgforge-cli-pool-");
    const out = join(dir, "out");
    try {
      const big = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">${'<circle cx="16" cy="16" r="14"/>'.repeat(4000)}</svg>`;
      await writeFile(join(dir, "a.svg"), big);
      await writeFile(join(dir, "b.svg"), big);
      const result = cli(dir, "--dest", out, "--mode", "symbol");
      assert.equal(result.status, 0);
      assert.match(result.stderr, /\(concurrency \d+\)/);
    } finally {
      await removeDir(dir);
    }
  });

  it("rejects unknown options", () => {
    const result = cli("--css", fixtureDir());
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Unknown option|unknown option|css/i);
  });

  it("expands glob patterns relative to the ./ marker", async () => {
    const out = await makeTempDir("svgforge-glob-");
    try {
      const result = cli(
        `${fixtureDir()}/./*.svg`,
        "--dest",
        out,
        "--mode",
        "symbol",
        "--no-svgo",
      );
      assert.equal(result.status, 0);
      const svg = await readFile(join(out, "sprite.symbol.svg"), "utf8");
      assert.match(svg, /id="circle"/);
    } finally {
      await removeDir(out);
    }
  });

  it("fails on patterns without matches", async () => {
    const out = await makeTempDir("svgforge-nomatch-");
    try {
      const result = cli(join(out, "nothing-*.svg"), "--dest", out);
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /pattern matched no files/);
    } finally {
      await removeDir(out);
    }
  });

  it("fails on inputs that do not exist", async () => {
    const dir = await makeTempDir("svgforge-missing-");
    try {
      const result = cli(join(dir, "nope.svg"), "--dest", join(dir, "out"));
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /input not found/);
    } finally {
      await removeDir(dir);
    }
  });

  it("configures per-mode output names via the config file", async () => {
    const dir = await makeTempDir("svgforge-cli-out-");
    try {
      const out = join(dir, "out");
      const config = await writeConfig(dir, {
        svgo: false,
        mode: {
          symbol: { sprite: "icons.svg", example: "icons.html" },
        },
      });
      const result = cli(fixtureDir(), "--dest", out, "--config", config);
      assert.equal(result.status, 0);
      assert.ok(existsSync(join(out, "icons.svg")));
      assert.ok(existsSync(join(out, "icons.html")));
      assert.ok(existsSync(join(out, "icons.css")));
    } finally {
      await removeDir(dir);
    }
  });

  it("disables outputs via the config file", async () => {
    const dir = await makeTempDir("svgforge-disable-");
    try {
      const out = join(dir, "out");
      const config = await writeConfig(dir, {
        svgo: false,
        mode: { symbol: { example: false } },
      });
      const result = cli(fixtureDir(), "--dest", out, "--config", config);
      assert.equal(result.status, 0);
      assert.ok(existsSync(join(out, "sprite.symbol.svg")));
      assert.ok(existsSync(join(out, "sprite.symbol.css")));
      assert.ok(!existsSync(join(out, "sprite.symbol.html")));
      assert.match(result.stderr, /modes\s+symbol \(example: no\)/);
    } finally {
      await removeDir(dir);
    }
  });

  it("supports custom example templates via the config file", async () => {
    const dir = await makeTempDir("svgforge-cli-tpl-");
    const out = join(dir, "out");
    try {
      const shell = join(dir, "shell.vto");
      await writeFile(shell, "<html><body>CLI CUSTOM {{ mode }}</body></html>");
      const config = await writeConfig(dir, {
        mode: { symbol: {} },
        svgo: false,
        templates: { example: { symbol: shell } },
      });
      const result = cli(fixtureDir(), "--dest", out, "--config", config);
      assert.equal(result.status, 0);
      const html = await readFile(join(out, "sprite.symbol.html"), "utf8");
      assert.match(html, /CLI CUSTOM symbol/);
    } finally {
      await removeDir(dir);
    }
  });

  it("passes variables to templates", async () => {
    const dir = await makeTempDir("svgforge-cli-vars-");
    const out = join(dir, "out");
    try {
      const vars = join(dir, "vars.json");
      await writeFile(vars, JSON.stringify({ brand: "acme" }));
      const shell = join(dir, "shell.vto");
      await writeFile(shell, "<html><body>{{ brand }}</body></html>");
      const config = await writeConfig(dir, {
        mode: { symbol: {} },
        svgo: false,
        templates: { example: { symbol: shell } },
      });
      const result = cli(
        fixtureDir(),
        "--dest",
        out,
        "--config",
        config,
        "--variables",
        vars,
      );
      assert.equal(result.status, 0);
      const html = await readFile(join(out, "sprite.symbol.html"), "utf8");
      assert.match(html, /acme/);
    } finally {
      await removeDir(dir);
    }
  });

  it("supports custom id generators", async () => {
    const dir = await makeTempDir("svgforge-cli-ids-");
    const out = join(dir, "out");
    try {
      const result = cli(
        join(fixtureDir(), "tall.svg"),
        "--dest",
        out,
        "--mode",
        "symbol",
        "--no-svgo",
        "--shape-id-generator",
        "icon-%s",
      );
      assert.equal(result.status, 0);
      const svg = await readFile(join(out, "sprite.symbol.svg"), "utf8");
      assert.match(svg, /id="icon-tall"/);
    } finally {
      await removeDir(dir);
    }
  });

  it("prints the version", () => {
    const result = cli("--version");
    assert.equal(result.status, 0);
    assert.match(result.stdout.trim(), /^\d+\.\d+\.\d+/);
  });

  it("supports dry-run with json output", async () => {
    const out = await makeTempDir("svgforge-json-");
    await removeDir(out);
    const result = cli(
      "--dry-run",
      "--json",
      fixtureDir(),
      "--dest",
      out,
      "--no-svgo",
    );
    assert.equal(result.status, 0);
    const summary = JSON.parse(result.stdout) as {
      files: number;
      outputs: string[];
      dryRun: boolean;
    };
    assert.equal(summary.dryRun, true);
    assert.equal(summary.files, 4);
    assert.equal(summary.outputs.length, 4);
    assert.ok(!existsSync(out));
  });

  it("prints usage without removed flags", () => {
    const result = cli("--help");
    assert.equal(result.status, 0);
    assert.match(result.stdout, /^Usage:/);
    assert.doesNotMatch(result.stdout, /--css/);
    assert.doesNotMatch(result.stdout, /--symbol-render-css/);
    assert.doesNotMatch(result.stdout, /--example-template/);
  });

  it("fails without inputs", () => {
    const result = cli();
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /expected input files/);
  });

  it("rejects removed flags as unknown options", async () => {
    const out = await makeTempDir("svgforge-removed-flags-");
    try {
      for (const flag of [
        "--symbol",
        "--symbol-bust=false",
        "--log=info",
        "--shape-transform=svgo",
        "--symbol-render-css",
        "--ignore=**/x.svg",
      ]) {
        const result = cli(
          fixtureDir(),
          "--dest",
          out,
          "--mode",
          "symbol",
          "--no-svgo",
          flag,
        );
        assert.notEqual(result.status, 0, `expected ${flag} to be rejected`);
        assert.match(result.stderr, /Unknown option|unknown option/i);
      }
    } finally {
      await removeDir(out);
    }
  });

  it("fails fast on invalid SVG, naming the file", async () => {
    const dir = await makeTempDir("svgforge-invalid-");
    const out = join(dir, "out");
    try {
      await writeFile(join(dir, "bad.svg"), "<not svg");
      const result = cli(
        join(dir, "bad.svg"),
        "--dest",
        out,
        "--mode",
        "symbol",
      );
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /bad\.svg/);
      assert.ok(!existsSync(join(out, "sprite.symbol.svg")));
    } finally {
      await removeDir(dir);
    }
  });

  it("fails fast on icons without dimensions, naming the file", async () => {
    const dir = await makeTempDir("svgforge-nodims-");
    const out = join(dir, "out");
    try {
      await writeFile(
        join(dir, "nodims.svg"),
        '<svg xmlns="http://www.w3.org/2000/svg"><circle r="5"/></svg>',
      );
      const result = cli(
        join(dir, "nodims.svg"),
        "--dest",
        out,
        "--mode",
        "symbol",
      );
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /nodims\.svg/);
      assert.match(result.stderr, /cannot determine dimensions/);
    } finally {
      await removeDir(dir);
    }
  });

  it("writes the log file when a faulty run fails", async () => {
    const dir = await makeTempDir("svgforge-clogfile-");
    const out = join(dir, "out");
    const log = join(dir, "faulty.log");
    try {
      const svg =
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><circle r="4"/></svg>';
      await writeFile(join(dir, "good.svg"), svg);
      await writeFile(join(dir, "bad.svg"), "<not svg");
      const result = cli(
        dir,
        "--dest",
        out,
        "--mode",
        "symbol",
        "--no-svgo",
        "--log-file",
        log,
      );
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /Cannot load 1 file\(s\)/);
      assert.match(result.stderr, new RegExp(`log: ${log}`));
      assert.ok(existsSync(log));
      assert.match(await readFile(log, "utf8"), /bad\.svg/);
    } finally {
      await removeDir(dir);
    }
  });

  it("continues on error, builds the rest and logs the faulty file", async () => {
    const dir = await makeTempDir("svgforge-contcli-");
    const out = join(dir, "out");
    const log = join(dir, "faulty.log");
    try {
      const svg =
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><circle r="4"/></svg>';
      await writeFile(join(dir, "good.svg"), svg);
      await writeFile(join(dir, "bad.svg"), "<not svg");
      const result = cli(
        dir,
        "--dest",
        out,
        "--mode",
        "symbol",
        "--no-svgo",
        "--continue-on-error",
        "--log-file",
        log,
      );
      assert.equal(result.status, 0);
      assert.match(result.stderr, /warning: skipped 1 file:/);
      assert.match(result.stderr, /- "[^"]*bad\.svg"; /);
      // warnings trail the summary, they do not split progress and result
      assert.ok(
        result.stderr.indexOf("warning: skipped") >
          result.stderr.indexOf("shapes    1 processed"),
        "expected warnings after the summary",
      );
      assert.ok(existsSync(join(out, "sprite.symbol.svg")));
      assert.ok(existsSync(log));
      assert.match(result.stderr, /shapes\s+1 processed \(1 faulty\)/);
      assert.match(result.stderr, new RegExp(`log\\s+${log} \\(1 faulty\\)`));
    } finally {
      await removeDir(dir);
    }
  });

  it("does not write the log file on a dry run", async () => {
    const dir = await makeTempDir("svgforge-drycli-");
    const out = join(dir, "out");
    const log = join(dir, "faulty.log");
    try {
      await writeFile(join(dir, "bad.svg"), "<not svg");
      const result = cli(
        join(dir, "bad.svg"),
        "--dest",
        out,
        "--mode",
        "symbol",
        "--no-svgo",
        "--dry-run",
        "--log-file",
        log,
      );
      assert.notEqual(result.status, 0);
      assert.ok(!existsSync(log));
    } finally {
      await removeDir(dir);
    }
  });

  it("builds only the requested modes", async () => {
    const out = await makeTempDir("svgforge-multimode-");
    try {
      const result = cli(
        fixtureDir(),
        "--dest",
        out,
        "--mode",
        "view",
        "--mode",
        "symbol",
        "--no-svgo",
      );
      assert.equal(result.status, 0);
      assert.ok(existsSync(join(out, "sprite.view.svg")));
      assert.ok(existsSync(join(out, "sprite.symbol.svg")));
      assert.ok(!existsSync(join(out, "sprite.defs.svg")));
      assert.ok(!existsSync(join(out, "sprite.stack.svg")));
    } finally {
      await removeDir(out);
    }
  });

  it("warns about non-SVG inputs and builds the rest", async () => {
    const dir = await makeTempDir("svgforge-nonsvg-");
    const out = join(dir, "out");
    try {
      const svg =
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><circle r="4"/></svg>';
      await writeFile(join(dir, "a.svg"), svg);
      await writeFile(join(dir, "notes.txt"), "hello");
      const result = cli(
        join(dir, "a.svg"),
        join(dir, "notes.txt"),
        "--dest",
        out,
        "--mode",
        "symbol",
        "--no-svgo",
      );
      assert.equal(result.status, 0);
      assert.match(result.stderr, /warning: ignoring non-SVG inputs/);
      assert.match(result.stderr, /shapes\s+1 processed/);
    } finally {
      await removeDir(dir);
    }
  });

  it("rejects JavaScript config files with a hint", async () => {
    const dir = await makeTempDir("svgforge-jsconfig-");
    try {
      const configFile = join(dir, "svgforge.mjs");
      await writeFile(configFile, "export default { mode: { symbol: {} } };");
      const result = cli("--config", configFile, fixtureDir());
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /JavaScript config files are not supported/);
      assert.match(result.stderr, /use JSON instead/);
    } finally {
      await removeDir(dir);
    }
  });

  it("suppresses progress and summary with --quiet", async () => {
    const out = await makeTempDir("svgforge-quiet-");
    try {
      const result = cli(
        fixtureDir(),
        "--dest",
        out,
        "--mode",
        "symbol",
        "--no-svgo",
        "--quiet",
      );
      assert.equal(result.status, 0);
      assert.equal(result.stderr, "");
      assert.equal(result.stdout, "");
      assert.ok(existsSync(join(out, "sprite.symbol.svg")));
    } finally {
      await removeDir(out);
    }
  });

  it("accepts --shape-id-pseudo=~", async () => {
    const out = await makeTempDir("svgforge-pseudo-");
    try {
      const result = cli(
        fixtureDir(),
        "--dest",
        out,
        "--mode",
        "symbol",
        "--no-svgo",
        "--shape-id-pseudo=~",
      );
      assert.equal(result.status, 0);
    } finally {
      await removeDir(out);
    }
  });

  it("sanitizes ids with --shape-id-sanitize", async () => {
    const dir = await makeTempDir("svgforge-sanitizecli-");
    const out = join(dir, "out");
    try {
      const svg =
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><circle r="4"/></svg>';
      await writeFile(join(dir, "app+rss.svg"), svg);
      await writeFile(join(dir, "Straße Ärg.svg"), svg);
      const result = cli(
        dir,
        "--dest",
        out,
        "--mode",
        "symbol",
        "--no-svgo",
        "--shape-id-sanitize",
      );
      assert.equal(result.status, 0);
      const sprite = await readFile(join(out, "sprite.symbol.svg"), "utf8");
      assert.match(sprite, /<symbol id="app-rss"/);
      assert.match(sprite, /<symbol id="strasse-arg"/);
    } finally {
      await removeDir(dir);
    }
  });

  it("fails on special-char ids without sanitize", async () => {
    const dir = await makeTempDir("svgforge-plus-");
    const out = join(dir, "out");
    try {
      const svg =
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><circle r="4"/></svg>';
      await writeFile(join(dir, "app+rss.svg"), svg);
      const result = cli(dir, "--dest", out, "--mode", "symbol", "--no-svgo");
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /invalid shape id 'app\+rss'/);
    } finally {
      await removeDir(dir);
    }
  });

  it("rejects unsupported --shape-id-pseudo values", async () => {
    const out = await makeTempDir("svgforge-pseudo-bad-");
    try {
      const result = cli(
        fixtureDir(),
        "--dest",
        out,
        "--mode",
        "symbol",
        "--no-svgo",
        "--shape-id-pseudo=:hover",
      );
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /shape-id-pseudo/);
    } finally {
      await removeDir(out);
    }
  });

  it("rejects unknown options instead of silently ignoring them", async () => {
    const out = await makeTempDir("svgforge-unknown-");
    try {
      const result = cli(fixtureDir(), "--dest", out, "--bogus-flag");
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /bogus-flag/);
    } finally {
      await removeDir(out);
    }
  });
});
