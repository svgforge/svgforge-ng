import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, it } from "node:test";
import { makeTempDir, removeDir, repoRoot } from "../helpers.ts";

const hasDist = existsSync(join(repoRoot(), "dist", "cli.js"));

const cliFixtures = join(repoRoot(), "fixtures", "cli");
const one = join(cliFixtures, "one.svg");
const two = join(cliFixtures, "two.svg");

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

async function freshOut(prefix: string): Promise<{ dir: string; out: string }> {
  const dir = await makeTempDir(prefix);
  return { dir, out: join(dir, "out") };
}

async function writeConfig(
  dir: string,
  config: Record<string, unknown>,
): Promise<string> {
  const file = join(dir, "svgforge.json");
  await writeFile(file, JSON.stringify(config));
  return file;
}

describe("cli options and modes", {
  skip: !hasDist && "dist not built",
}, () => {
  it("creates a defs sprite with ids", async () => {
    const { dir, out } = await freshOut("svgforge-compat-defs-");
    try {
      const result = cli(
        "--mode",
        "defs",
        "--dest",
        out,
        one,
        two,
        "--no-svgo",
      );
      assert.equal(result.status, 0);
      const sprite = await readFile(join(out, "sprite.defs.svg"), "utf8");
      assert.match(sprite, /<defs>/);
      assert.match(sprite, /id="one"/);
      assert.match(sprite, /id="two"/);
    } finally {
      await removeDir(dir);
    }
  });

  it("creates a symbol sprite with viewBox and ids", async () => {
    const { dir, out } = await freshOut("svgforge-compat-symbol-");
    try {
      const result = cli(
        "--mode",
        "symbol",
        "--dest",
        out,
        one,
        two,
        "--no-svgo",
      );
      assert.equal(result.status, 0);
      const sprite = await readFile(join(out, "sprite.symbol.svg"), "utf8");
      assert.match(sprite, /<symbol[^>]*id="one"/);
      assert.match(sprite, /<symbol[^>]*viewBox="0 0 24 24"/);
      assert.match(sprite, /id="two"/);
    } finally {
      await removeDir(dir);
    }
  });

  it("creates a stack sprite with the :target rule", async () => {
    const { dir, out } = await freshOut("svgforge-compat-stack-");
    try {
      const result = cli(
        "--mode",
        "stack",
        "--dest",
        out,
        one,
        two,
        "--no-svgo",
      );
      assert.equal(result.status, 0);
      const sprite = await readFile(join(out, "sprite.stack.svg"), "utf8");
      assert.match(sprite, /:root>svg:target/);
      assert.match(sprite, /id="one"/);
    } finally {
      await removeDir(dir);
    }
  });

  it("creates a view sprite with view elements", async () => {
    const { dir, out } = await freshOut("svgforge-compat-view-");
    try {
      const result = cli(
        "--mode",
        "view",
        "--dest",
        out,
        one,
        two,
        "--no-svgo",
      );
      assert.equal(result.status, 0);
      const sprite = await readFile(join(out, "sprite.view.svg"), "utf8");
      assert.match(sprite, /<view id="one" viewBox="0 0 24 24"/);
      assert.match(sprite, /<view id="two"/);
    } finally {
      await removeDir(dir);
    }
  });

  it("renders the view dims stylesheet with widths", async () => {
    const { dir, out } = await freshOut("svgforge-compat-viewcss-");
    try {
      const result = cli(
        "--mode",
        "view",
        "--dest",
        out,
        one,
        two,
        "--no-svgo",
      );
      assert.equal(result.status, 0);
      const css = await readFile(join(out, "sprite.view.css"), "utf8");
      assert.match(css, /\.svg-one-dims\s*\{[^}]*width: 24px/);
      assert.match(css, /\.svg-two-dims\s*\{[^}]*width: 24px/);
    } finally {
      await removeDir(dir);
    }
  });

  it("uses the ~pseudo separator as a css pseudo class", async () => {
    const { dir, out } = await freshOut("svgforge-compat-pseudo-");
    try {
      const result = cli(
        "--mode",
        "defs",
        "--dest",
        out,
        join(cliFixtures, "button~hover.svg"),
        "--no-svgo",
      );
      assert.equal(result.status, 0);
      const css = await readFile(join(out, "sprite.defs.css"), "utf8");
      assert.match(css, /\.svg-button-dims:hover/);
    } finally {
      await removeDir(dir);
    }
  });

  it("traverses directories into ids and strips the ./ marker", async () => {
    const { dir, out } = await freshOut("svgforge-compat-nested-");
    try {
      const nested = cli(
        "--mode",
        "symbol",
        "--dest",
        out,
        `${cliFixtures}/./nested/**/*.svg`,
        "--no-svgo",
      );
      assert.equal(nested.status, 0);
      const sprite = await readFile(join(out, "sprite.symbol.svg"), "utf8");
      assert.match(sprite, /id="nested--leaf"/);
    } finally {
      await removeDir(dir);
    }
  });

  it("applies separator, generator and whitespace options", async () => {
    const { dir, out } = await freshOut("svgforge-compat-ids-");
    try {
      const separated = cli(
        "--mode",
        "symbol",
        "--shape-id-separator=__",
        "--dest",
        out,
        `${cliFixtures}/./nested/**/*.svg`,
        "--no-svgo",
      );
      assert.equal(separated.status, 0);
      const sprite = await readFile(join(out, "sprite.symbol.svg"), "utf8");
      assert.match(sprite, /id="nested__leaf"/);

      const generated = cli(
        "--mode",
        "symbol",
        "--shape-id-generator=%s-icon",
        "--dest",
        out,
        one,
        two,
        "--no-svgo",
      );
      assert.equal(generated.status, 0);
      const genSprite = await readFile(join(out, "sprite.symbol.svg"), "utf8");
      assert.match(genSprite, /id="one-icon"/);
      assert.match(genSprite, /id="two-icon"/);

      const spaced = cli(
        "--mode",
        "symbol",
        "--shape-id-whitespace=-",
        "--dest",
        out,
        join(cliFixtures, "with space.svg"),
        "--no-svgo",
      );
      assert.equal(spaced.status, 0);
      const spacedSprite = await readFile(
        join(out, "sprite.symbol.svg"),
        "utf8",
      );
      assert.match(spacedSprite, /id="with-space"/);
    } finally {
      await removeDir(dir);
    }
  });

  it("disables id namespacing", async () => {
    const { dir, out } = await freshOut("svgforge-compat-ns-");
    try {
      const result = cli(
        "--mode",
        "symbol",
        "--no-namespace-ids",
        "--no-svgo",
        "--dest",
        out,
        join(cliFixtures, "ref.svg"),
      );
      assert.equal(result.status, 0);
      const sprite = await readFile(join(out, "sprite.symbol.svg"), "utf8");
      assert.match(sprite, /id="arrow"/);
      assert.match(sprite, /href="#arrow"/);
    } finally {
      await removeDir(dir);
    }
  });

  it("renders exact custom templates and destinations", async () => {
    const { dir, out } = await freshOut("svgforge-compat-custom-");
    try {
      const cssTemplate = join(dir, "custom.css.vto");
      await writeFile(cssTemplate, "CUSTOM CSS TEMPLATE");
      const cssConfig = await writeConfig(dir, {
        svgo: false,
        templates: { stylesheet: { defs: cssTemplate } },
        mode: { defs: { sprite: "custom.svg" } },
      });
      const cssResult = cli("--config", cssConfig, "--dest", out, one, two);
      assert.equal(cssResult.status, 0);
      assert.equal(
        await readFile(join(out, "custom.css"), "utf8"),
        "CUSTOM CSS TEMPLATE",
      );

      const htmlTemplate = join(dir, "custom.html.vto");
      await writeFile(htmlTemplate, "CUSTOM HTML EXAMPLE");
      const htmlConfig = await writeConfig(dir, {
        svgo: false,
        templates: { example: { view: htmlTemplate } },
        mode: { view: { example: "preview.html" } },
      });
      const htmlResult = cli("--config", htmlConfig, "--dest", out, one, two);
      assert.equal(htmlResult.status, 0);
      assert.equal(
        await readFile(join(out, "preview.html"), "utf8"),
        "CUSTOM HTML EXAMPLE",
      );
    } finally {
      await removeDir(dir);
    }
  });

  it("reports the version row in the summary", async () => {
    const { dir, out } = await freshOut("svgforge-compat-version-");
    try {
      const result = cli(
        "--mode",
        "symbol",
        "--dest",
        out,
        one,
        two,
        "--no-svgo",
      );
      assert.equal(result.status, 0);
      assert.match(
        result.stderr,
        /^version\s+svgforge-ng \d+\.\d+\.\d+(-dev)?$/m,
      );
    } finally {
      await removeDir(dir);
    }
  });

  it("rejects removed options as unknown", async () => {
    const { dir, out } = await freshOut("svgforge-compat-dropped-");
    try {
      const result = cli(
        "--mode",
        "symbol",
        "--shape-spacing-padding=5",
        "--dest",
        out,
        one,
        "--no-svgo",
      );
      assert.notEqual(result.status, 0);
      assert.match(
        result.stderr,
        /Unknown option|unknown option|shape-spacing-padding/i,
      );
    } finally {
      await removeDir(dir);
    }
  });
});
