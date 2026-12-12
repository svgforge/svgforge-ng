import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseCliArgs, setPath } from "../../src/cli/args.ts";

describe("setPath", () => {
  it("creates nested objects along the path", () => {
    const target: Record<string, unknown> = { keep: 1 };
    setPath(target, "a.b.c", "value");
    assert.deepEqual(target, { keep: 1, a: { b: { c: "value" } } });
  });

  it("reuses existing objects and overwrites leaf values", () => {
    const target: Record<string, unknown> = { a: { b: 1 } };
    setPath(target, "a.b", 2);
    assert.deepEqual(target, { a: { b: 2 } });
  });

  it("replaces non-object values on the way", () => {
    const target: Record<string, unknown> = { a: [1, 2] };
    setPath(target, "a.b", true);
    assert.deepEqual(target, { a: { b: true } });
  });

  for (const segment of ["__proto__", "constructor", "prototype"]) {
    it(`refuses the "${segment}" segment`, () => {
      const target: Record<string, unknown> = {};
      assert.throws(
        () => setPath(target, `${segment}.polluted`, true),
        /refusing prototype segment/,
      );
      assert.throws(
        () => setPath(target, `a.${segment}`, true),
        /refusing prototype segment/,
      );
      assert.equal(({} as Record<string, unknown>).polluted, undefined);
      assert.deepEqual(target, {});
    });
  }
});

describe("parseCliArgs", () => {
  it("maps flags to flat config overrides", () => {
    const parsed = parseCliArgs(["--dest", "out", "--dry-run"]);
    assert.deepEqual(parsed.configOverrides, { dest: "out", dryRun: true });
    assert.deepEqual(parsed.positionals, []);
  });

  it("nests dotted config paths", () => {
    const parsed = parseCliArgs(["--shape-id-separator", "_"]);
    assert.deepEqual(parsed.configOverrides, {
      shape: { id: { separator: "_" } },
    });
  });

  it("reads repeated modes, config, variables and runtime switches", () => {
    const parsed = parseCliArgs([
      "--mode",
      "symbol",
      "--mode",
      "defs",
      "--config",
      "svgforge.json",
      "--variables",
      "vars.json",
      "--quiet",
      "--json",
      "icons/",
    ]);
    assert.deepEqual(parsed.modes, ["symbol", "defs"]);
    assert.equal(parsed.configPath, "svgforge.json");
    assert.equal(parsed.variablesPath, "vars.json");
    assert.deepEqual(parsed.runtime, { quiet: true, json: true });
    assert.deepEqual(parsed.positionals, ["icons/"]);
  });

  it("rejects values outside a flag's choices", () => {
    assert.throws(
      () => parseCliArgs(["--shape-id-pseudo", "x"]),
      /option "--shape-id-pseudo" must be one of: ~/,
    );
  });

  it("returns early for help and version", () => {
    assert.deepEqual(parseCliArgs(["--help"]), {
      configOverrides: {},
      variablesPath: undefined,
      runtime: { quiet: false, json: false },
      positionals: [],
      configPath: undefined,
      modes: undefined,
      version: false,
      showHelp: true,
    });
    assert.equal(parseCliArgs(["--version"]).version, true);
    assert.equal(parseCliArgs(["--version"]).showHelp, false);
  });
});
