import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { resolveConfig } from "../../src/config/schema.ts";
import { ariaPlugin } from "../../src/plugins/internal/aria.ts";
import { manifestPlugin } from "../../src/plugins/internal/manifest.ts";
import {
  INTERNAL_PLUGINS,
  isPluginEnabled,
  resolvePlugins,
} from "../../src/plugins/internal/registry.ts";
import { resvgPlugin } from "../../src/plugins/internal/resvg.ts";
import { sortPlugin } from "../../src/plugins/internal/sort.ts";
import { titlePlugin } from "../../src/plugins/internal/title.ts";
import { definePlugin } from "../../src/plugins/types.ts";
import { repoRoot } from "../helpers.ts";

const userPlugin = definePlugin({ name: "mine", hooks: {} });

describe("resolvePlugins", () => {
  it("includes internal plugins by default, before user plugins", () => {
    const names = resolvePlugins(resolveConfig({}), [userPlugin]).map(
      (plugin) => plugin.name,
    );
    assert.deepEqual(names, ["aria", "manifest", "sort", "title", "mine"]);
  });

  it("keeps internal plugins when only user plugins are added", () => {
    const names = resolvePlugins(resolveConfig({}), [userPlugin]).map(
      (plugin) => plugin.name,
    );
    assert.ok(names.includes("aria"));
  });

  it("disables a plugin with false and with enabled: false", () => {
    assert.equal(
      isPluginEnabled(resolveConfig({ plugins: { aria: false } }), "aria"),
      false,
    );
    assert.equal(
      isPluginEnabled(
        resolveConfig({ plugins: { aria: { enabled: false } } }),
        "aria",
      ),
      false,
    );
  });

  it("keeps a plugin on with true, an object or no entry", () => {
    for (const config of [
      resolveConfig({}),
      resolveConfig({ plugins: { aria: true } }),
      resolveConfig({ plugins: { aria: {} } }),
      resolveConfig({ plugins: { aria: { enabled: true, other: 1 } } }),
    ]) {
      assert.equal(isPluginEnabled(config, "aria"), true);
    }
  });

  it("filters the resolved list by the config", () => {
    const names = resolvePlugins(resolveConfig({ plugins: { aria: false } }), [
      userPlugin,
    ]).map((plugin) => plugin.name);
    assert.deepEqual(names, ["manifest", "sort", "title", "mine"]);
  });

  it("keeps resvg off by default and enables it via config", () => {
    const byDefault = resolvePlugins(resolveConfig({}), []).map(
      (plugin) => plugin.name,
    );
    assert.ok(!byDefault.includes("resvg"));
    const enabled = resolvePlugins(
      resolveConfig({ plugins: { resvg: true } }),
      [],
    ).map((plugin) => plugin.name);
    assert.deepEqual(enabled, ["aria", "manifest", "sort", "title", "resvg"]);
  });

  it("rejects an unknown plugin name", () => {
    assert.throws(
      () => resolvePlugins(resolveConfig({ plugins: { nope: false } })),
      /unknown plugin "nope" \(known: aria, manifest, resvg, sort, title\)/,
    );
  });

  it("rejects duplicate plugin names", () => {
    const impostor = definePlugin({ name: "aria", hooks: {} });
    assert.throws(
      () => resolvePlugins(resolveConfig({}), [impostor]),
      /duplicate plugin name "aria"/,
    );
  });

  it("registers every internal plugin under its plugin name", () => {
    for (const entry of INTERNAL_PLUGINS) {
      assert.equal(entry.name, entry.plugin.name);
    }
  });

  it("documents every internal plugin in the folder README", () => {
    const readme = readFileSync(
      join(repoRoot(), "src", "plugins", "internal", "README.md"),
      "utf8",
    );
    for (const entry of INTERNAL_PLUGINS) {
      assert.ok(
        readme.includes(`\`${entry.name}\``),
        `README.md does not document ${entry.name}`,
      );
    }
  });
});

describe("aria plugin", () => {
  const hook = ariaPlugin.hooks["sprite:rendered"] as NonNullable<
    (typeof ariaPlugin.hooks)["sprite:rendered"]
  >;

  async function render(
    artifacts: Record<string, string>,
  ): Promise<Record<string, string>> {
    const state = await hook(
      { shapes: [], artifacts },
      { config: resolveConfig({}) },
    );
    return { ...state.artifacts };
  }

  it("adds container aria to every sprite root", async () => {
    const out = await render({
      "sprite.symbol.svg":
        '<svg xmlns="http://www.w3.org/2000/svg"><symbol/></svg>',
      "sprite.stack.svg":
        '<svg xmlns="http://www.w3.org/2000/svg"><svg id="a"/></svg>',
    });
    assert.match(
      out["sprite.symbol.svg"] as string,
      /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" aria-hidden="true" focusable="false">/,
    );
    // nested per-shape <svg> stays untouched
    assert.match(
      out["sprite.stack.svg"] as string,
      /aria-hidden="true" focusable="false"><svg id="a"\/>/,
    );
  });

  it("leaves a root with explicit role or aria intent alone", async () => {
    const out = await render({
      "sprite.svg":
        '<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="icons"></svg>',
    });
    assert.equal(
      out["sprite.svg"],
      '<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="icons"></svg>',
    );
  });

  it("hides every figure on example pages", async () => {
    const out = await render({
      "sprite.html":
        '<svg class="a"></svg><p>x</p><svg class="b" role="img"></svg>',
    });
    assert.equal(
      out["sprite.html"],
      '<svg class="a" aria-hidden="true"></svg><p>x</p><svg class="b" role="img"></svg>',
    );
  });

  it("does not touch stylesheets", async () => {
    const css = ".svg-a { width: 1px }";
    assert.equal((await render({ "sprite.css": css }))["sprite.css"], css);
  });
});

describe("manifest plugin", () => {
  const hook = manifestPlugin.hooks["sprite:rendered"] as NonNullable<
    (typeof manifestPlugin.hooks)["sprite:rendered"]
  >;
  const circle = {
    id: "circle",
    viewBox: "0 0 8 6",
    width: 8,
    height: 6,
    innerSvg: "<circle/>",
  };

  async function render(
    plugins: Record<string, unknown> | undefined,
    shapes: (typeof circle)[] = [circle],
  ): Promise<Record<string, string>> {
    const state = await hook(
      { shapes, artifacts: { "sprite.svg": "<svg/>" } },
      { config: resolveConfig(plugins === undefined ? {} : { plugins }) },
    );
    return { ...state.artifacts };
  }

  it("writes manifest.json with one entry per shape", async () => {
    const out = await render(undefined);
    assert.deepEqual(JSON.parse(out["manifest.json"] as string), {
      circle: { viewBox: "0 0 8 6", width: 8, height: 6 },
    });
    assert.ok((out["manifest.json"] as string).endsWith("\n"));
    assert.equal(out["sprite.svg"], "<svg/>");
  });

  it("honors the plugins.manifest.file setting", async () => {
    const out = await render({ manifest: { file: "meta/icons.json" } });
    assert.ok("meta/icons.json" in out);
    assert.ok(!("manifest.json" in out));
  });

  it("falls back to the default for an empty file name", async () => {
    const out = await render({ manifest: { file: "" } });
    assert.ok("manifest.json" in out);
  });

  it("writes an empty object without shapes", async () => {
    const out = await render(undefined, []);
    assert.equal(out["manifest.json"], "{}\n");
  });
});

describe("sort plugin", () => {
  const hook = sortPlugin.hooks["shape:loaded"] as NonNullable<
    (typeof sortPlugin.hooks)["shape:loaded"]
  >;

  function shape(id: string): {
    id: string;
    viewBox: string;
    width: number;
    height: number;
    innerSvg: string;
  } {
    return {
      id,
      viewBox: "0 0 8 8",
      width: 8,
      height: 8,
      innerSvg: "<circle/>",
    };
  }

  it("sorts shapes by id without mutating the input", async () => {
    const shapes = [shape("zebra"), shape("alpha"), shape("mango")];
    const state = await hook(
      { shapes, artifacts: { "a.txt": "a" } },
      { config: resolveConfig({}) },
    );
    assert.deepEqual(
      state.shapes.map((s) => s.id),
      ["alpha", "mango", "zebra"],
    );
    assert.deepEqual(
      shapes.map((s) => s.id),
      ["zebra", "alpha", "mango"],
    );
    assert.deepEqual(state.artifacts, { "a.txt": "a" });
  });

  it("keeps the order for equal ids", async () => {
    const state = await hook(
      { shapes: [shape("same"), shape("same")], artifacts: {} },
      { config: resolveConfig({}) },
    );
    assert.equal(state.shapes.length, 2);
  });
});

describe("title plugin", () => {
  const hook = titlePlugin.hooks["shape:loaded"] as NonNullable<
    (typeof titlePlugin.hooks)["shape:loaded"]
  >;

  function shape(
    id: string,
    innerSvg: string,
  ): {
    id: string;
    viewBox: string;
    width: number;
    height: number;
    innerSvg: string;
  } {
    return { id, viewBox: "0 0 8 8", width: 8, height: 8, innerSvg };
  }

  it("prepends a title with the id when missing", async () => {
    const state = await hook(
      { shapes: [shape("circle", "<circle/>")], artifacts: {} },
      { config: resolveConfig({}) },
    );
    assert.equal(state.shapes[0]?.innerSvg, "<title>circle</title><circle/>");
  });

  it("keeps an existing title", async () => {
    const inner = "<title>Own</title><circle/>";
    const state = await hook(
      { shapes: [shape("circle", inner)], artifacts: {} },
      { config: resolveConfig({}) },
    );
    assert.equal(state.shapes[0]?.innerSvg, inner);
  });
});

describe("resvg plugin", () => {
  const hook = resvgPlugin.hooks["source:loaded"] as NonNullable<
    (typeof resvgPlugin.hooks)["source:loaded"]
  >;
  const measured: string[] = [];
  const measure = async (
    xml: string,
  ): Promise<{ width: number; height: number }> => {
    measured.push(xml);
    return { width: 24, height: 12 };
  };

  async function load(
    xml: string,
    measureFn: typeof measure | ((xml: string) => Promise<undefined>) = measure,
  ): Promise<string> {
    const state = await hook(
      { input: { file: "a.svg", name: "a.svg", xml } },
      { config: resolveConfig({ plugins: { resvg: { measure: measureFn } } }) },
    );
    return state.input.xml;
  }

  it("adds width and height when there is no viewBox or size", async () => {
    measured.length = 0;
    const xml = '<svg xmlns="http://www.w3.org/2000/svg"><circle r="4"/></svg>';
    assert.equal(
      await load(xml),
      '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="12"><circle r="4"/></svg>',
    );
    assert.equal(measured.length, 1);
  });

  it("keeps a viewBox source untouched without measuring", async () => {
    measured.length = 0;
    const xml = '<svg viewBox="0 0 8 8"><circle r="4"/></svg>';
    assert.equal(await load(xml), xml);
    assert.equal(measured.length, 0);
  });

  it("keeps a complete size untouched without measuring", async () => {
    measured.length = 0;
    const xml = '<svg width="8" height="8"><circle r="4"/></svg>';
    assert.equal(await load(xml), xml);
    assert.equal(measured.length, 0);
  });

  it("adds only the missing attribute", async () => {
    assert.equal(
      await load('<svg width="8"><circle r="4"/></svg>'),
      '<svg width="8" height="12"><circle r="4"/></svg>',
    );
  });

  it("handles self-closing roots and unparseable units", async () => {
    assert.equal(
      await load('<svg width="100%"/>'),
      '<svg width="100%" height="12"/>',
    );
  });

  it("leaves the source alone when measuring returns undefined", async () => {
    const xml = "<svg><circle/></svg>";
    assert.equal(await load(xml, async () => undefined), xml);
  });
});
