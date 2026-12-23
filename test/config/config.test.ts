import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { defineConfig, resolveConfig, resolveModes } from "../../src/config/schema.ts";

describe("resolveConfig", () => {
  it("applies defaults", () => {
    assert.deepEqual(resolveConfig({ inputDir: "icons", dest: "out" }), {
      inputDir: "icons",
      dest: "out",
      svgo: true,
      namespaceIds: true,
      dryRun: false,
      continueOnError: false,
    });
  });

  it("accepts the log options", () => {
    const config = resolveConfig({
      dest: "out",
      logFile: "build/faulty.log",
      continueOnError: true,
    });
    assert.equal(config.logFile, "build/faulty.log");
    assert.equal(config.continueOnError, true);
  });

  it("rejects an empty logFile", () => {
    assert.throws(() => resolveConfig({ dest: "out", logFile: "" }));
  });

  it("defaults shape.id.sanitize to false", () => {
    const config = resolveConfig({ dest: "out", shape: { id: {} } });
    assert.equal(config.shape?.id?.sanitize, false);
    const on = resolveConfig({
      dest: "out",
      shape: { id: { sanitize: true } },
    });
    assert.equal(on.shape?.id?.sanitize, true);
  });

  it("accepts a function generator", () => {
    const config = resolveConfig({
      dest: "out",
      shape: { id: { generator: ((name: string) => `x-${name}`) as never } },
    });
    assert.equal(typeof config.shape?.id?.generator, "function");
  });

  it("rejects svgoOptions that is not a record", () => {
    assert.throws(() => resolveConfig({ dest: "out", svgoOptions: "nope" }), /svgoOptions/);
    assert.throws(() => resolveConfig({ dest: "out", svgoOptions: [1] }), /svgoOptions/);
    assert.throws(() => resolveConfig({ dest: "out", svgoOptions: () => "nope" }), /svgoOptions/);
  });

  it("rejects unknown modes", () => {
    assert.throws(() => resolveConfig({ dest: "out", mode: { css: {} } }));
  });

  it("rejects an empty mode map", () => {
    assert.throws(() => resolveConfig({ dest: "out", mode: {} }));
  });

  it("passes variables through", () => {
    const config = resolveConfig({ variables: { brand: "acme" } });
    assert.deepEqual(config.variables, { brand: "acme" });
  });

  it("rejects unknown top-level keys", () => {
    assert.throws(() => resolveConfig({ dest: "out", output: [] }), /output/);
  });

  it("rejects unknown nested keys", () => {
    assert.throws(
      () => resolveConfig({ shape: { id: { separator: "--" }, transform: [] } }),
      /transform/,
    );
    assert.throws(
      () => resolveConfig({ mode: { symbol: { sprite: "a.svg", bust: true } } }),
      /bust/,
    );
  });

  it("rejects the removed stylesheet option", () => {
    assert.throws(() => resolveConfig({ mode: { symbol: { stylesheet: false } } }), /stylesheet/);
  });
});

describe("defineConfig", () => {
  it("accepts partial input with defaults", () => {
    assert.equal(defineConfig({ dest: "out" }).dest, "out");
  });
});

describe("resolveModes", () => {
  it("defaults to one symbol sprite", () => {
    assert.deepEqual(resolveModes(resolveConfig({})), [
      {
        mode: "symbol",
        sprite: "sprite.symbol.svg",
        stylesheet: "sprite.symbol.css",
        example: "sprite.symbol.html",
      },
    ]);
  });

  it("keeps config order", () => {
    const modes = resolveModes(resolveConfig({ mode: { view: {}, defs: {}, symbol: {} } }));
    assert.deepEqual(
      modes.map((mode) => mode.mode),
      ["view", "defs", "symbol"],
    );
  });

  it("derives stylesheet and example names from the sprite", () => {
    const [mode] = resolveModes(resolveConfig({ mode: { symbol: { sprite: "icons.svg" } } }));
    assert.equal(mode?.stylesheet, "icons.css");
    assert.equal(mode?.example, "icons.html");
  });

  it("accepts true for the default example name", () => {
    const [mode] = resolveModes(
      resolveConfig({
        mode: { symbol: { sprite: "icons.svg", example: true } },
      }),
    );
    assert.equal(mode?.example, "icons.html");
  });

  it("disables the example with false", () => {
    const [mode] = resolveModes(resolveConfig({ mode: { view: { example: false } } }));
    assert.equal(mode?.example, false);
  });

  it("rejects names that leave dest", () => {
    assert.throws(
      () => resolveModes(resolveConfig({ mode: { symbol: { sprite: "../x.svg" } } })),
      /must stay inside dest/,
    );
    assert.throws(
      () => resolveModes(resolveConfig({ mode: { symbol: { example: "/tmp/x.html" } } })),
      /must stay inside dest/,
    );
  });
});
