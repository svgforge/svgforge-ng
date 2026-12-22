import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { resolveConfig } from "../../src/config/schema.ts";
import { ariaPlugin } from "../../src/plugins/builtin/aria.ts";
import { containPlugin } from "../../src/plugins/builtin/contain.ts";
import { manifestPlugin } from "../../src/plugins/builtin/manifest.ts";
import { resvgPlugin } from "../../src/plugins/builtin/resvg.ts";
import { sortPlugin } from "../../src/plugins/builtin/sort.ts";
import { titlePlugin } from "../../src/plugins/builtin/title.ts";
import { typesPlugin } from "../../src/plugins/builtin/types.ts";
import { BUILTIN_PLUGINS, isPluginEnabled, resolvePlugins } from "../../src/plugins/registry.ts";
import { definePlugin } from "../../src/plugins/types.ts";
import { repoRoot } from "../helpers.ts";

const userPlugin = definePlugin({ name: "mine", hooks: {} });

describe("resolvePlugins", () => {
  it("includes built-in plugins by default, before user plugins", () => {
    const names = resolvePlugins(resolveConfig({}), [userPlugin]).map((plugin) => plugin.name);
    assert.deepEqual(names, ["aria", "manifest", "sort", "title", "mine"]);
  });

  it("keeps built-in plugins when only user plugins are added", () => {
    const names = resolvePlugins(resolveConfig({}), [userPlugin]).map((plugin) => plugin.name);
    assert.ok(names.includes("aria"));
  });

  it("disables a plugin with false and with enabled: false", () => {
    assert.equal(isPluginEnabled(resolveConfig({ plugins: { aria: false } }), "aria"), false);
    assert.equal(
      isPluginEnabled(resolveConfig({ plugins: { aria: { enabled: false } } }), "aria"),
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
    const names = resolvePlugins(resolveConfig({ plugins: { aria: false } }), [userPlugin]).map(
      (plugin) => plugin.name,
    );
    assert.deepEqual(names, ["manifest", "sort", "title", "mine"]);
  });

  it("keeps resvg off by default and enables it via config", () => {
    const byDefault = resolvePlugins(resolveConfig({}), []).map((plugin) => plugin.name);
    assert.ok(!byDefault.includes("resvg"));
    const enabled = resolvePlugins(resolveConfig({ plugins: { resvg: true } }), []).map(
      (plugin) => plugin.name,
    );
    assert.deepEqual(enabled, ["aria", "manifest", "sort", "title", "resvg"]);
  });

  it("rejects an unknown plugin name", () => {
    assert.throws(
      () => resolvePlugins(resolveConfig({ plugins: { nope: false } })),
      /unknown plugin "nope" \(known: aria, contain, manifest, resvg, sort, title, types\)/,
    );
  });

  it("rejects duplicate plugin names", () => {
    const impostor = definePlugin({ name: "aria", hooks: {} });
    assert.throws(
      () => resolvePlugins(resolveConfig({}), [impostor]),
      /duplicate plugin name "aria"/,
    );
  });

  it("registers every built-in plugin under its plugin name", () => {
    for (const entry of BUILTIN_PLUGINS) {
      assert.equal(entry.name, entry.plugin.name);
    }
  });

  it("documents every built-in plugin in the folder README", () => {
    const readme = readFileSync(join(repoRoot(), "src", "plugins", "builtin", "README.md"), "utf8");
    for (const entry of BUILTIN_PLUGINS) {
      assert.ok(readme.includes(`\`${entry.name}\``), `README.md does not document ${entry.name}`);
    }
  });
});

describe("aria plugin", () => {
  const hook = ariaPlugin.hooks["sprite:rendered"] as NonNullable<
    (typeof ariaPlugin.hooks)["sprite:rendered"]
  >;

  async function render(artifacts: Record<string, string>): Promise<Record<string, string>> {
    const state = await hook({ shapes: [], artifacts }, { config: resolveConfig({}) });
    return { ...state.artifacts };
  }

  it("adds container aria to every sprite root", async () => {
    const out = await render({
      "sprite.symbol.svg": '<svg xmlns="http://www.w3.org/2000/svg"><symbol/></svg>',
      "sprite.stack.svg": '<svg xmlns="http://www.w3.org/2000/svg"><svg id="a"/></svg>',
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
      "sprite.svg": '<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="icons"></svg>',
    });
    assert.equal(
      out["sprite.svg"],
      '<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="icons"></svg>',
    );
  });

  it("hides every figure on example pages", async () => {
    const out = await render({
      "sprite.html": '<svg class="a"></svg><p>x</p><svg class="b" role="img"></svg>',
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

  it("does not stop at > inside a quoted attribute", async () => {
    const out = await render({
      "sprite.svg": '<svg data-x="a>b"><circle/></svg>',
      "sprite.html": '<svg data-x="a>b"></svg>',
    });
    assert.equal(
      out["sprite.svg"],
      '<svg data-x="a>b" aria-hidden="true" focusable="false"><circle/></svg>',
    );
    assert.equal(out["sprite.html"], '<svg data-x="a>b" aria-hidden="true"></svg>');
  });

  it("does not treat data-role or data-aria as intent", async () => {
    const out = await render({
      "sprite.svg": '<svg data-role="x" data-aria-hidden="y"></svg>',
    });
    assert.equal(
      out["sprite.svg"],
      '<svg data-role="x" data-aria-hidden="y" aria-hidden="true" focusable="false"></svg>',
    );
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

describe("types plugin", () => {
  const hook = typesPlugin.hooks["sprite:rendered"] as NonNullable<
    (typeof typesPlugin.hooks)["sprite:rendered"]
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

  it("writes icons.d.ts with the id union", async () => {
    const out = await render(undefined, [circle, { ...circle, id: "square" }]);
    assert.equal(out["icons.d.ts"], 'export type IconId =\n  | "circle"\n  | "square";\n');
    assert.equal(out["sprite.svg"], "<svg/>");
  });

  it("honors the plugins.types.file setting", async () => {
    const out = await render({ types: { file: "meta/icons.d.ts" } });
    assert.ok("meta/icons.d.ts" in out);
    assert.ok(!("icons.d.ts" in out));
  });

  it("writes never without shapes", async () => {
    const out = await render(undefined, []);
    assert.equal(out["icons.d.ts"], "export type IconId = never;\n");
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
  const measure = async (xml: string): Promise<{ width: number; height: number }> => {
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
    assert.equal(await load('<svg width="100%"/>'), '<svg width="100%" height="12"/>');
  });

  it("does not stop at > inside a quoted attribute", async () => {
    assert.equal(
      await load('<svg data-x="a>b"><circle r="4"/></svg>'),
      '<svg data-x="a>b" width="24" height="12"><circle r="4"/></svg>',
    );
  });

  it("leaves the source alone when measuring returns undefined", async () => {
    const xml = "<svg><circle/></svg>";
    assert.equal(await load(xml, async () => undefined), xml);
  });

  it("ignores markup without a usable svg root", async () => {
    assert.equal(await load("no svg here"), "no svg here");
    assert.equal(await load('<svg width="8'), '<svg width="8');
  });

  it("measures a source without any size with the real renderer", async (t) => {
    const available = await import("@resvg/resvg-js").then(
      () => true,
      () => false,
    );
    if (!available) {
      return t.skip("@resvg/resvg-js is not installed");
    }
    const xml =
      '<svg xmlns="http://www.w3.org/2000/svg"><path d="m 2.9 1 c -1.6 0 -3 1.3 -3 3 v 8 c 0 1.6 1.3 3 3 3 h 10"/></svg>';
    const state = await hook(
      { input: { file: "a.svg", name: "a.svg", xml } },
      { config: resolveConfig({}) },
    );
    const match =
      /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="(\d+(?:\.\d+)?)" height="(\d+(?:\.\d+)?)">/.exec(
        state.input.xml,
      );
    assert.ok(match, state.input.xml);
    assert.ok(Number(match[1]) > 0);
    assert.ok(Number(match[2]) > 0);
  });
});

describe("contain plugin", () => {
  const hook = containPlugin.hooks["shape:loaded"] as NonNullable<
    (typeof containPlugin.hooks)["shape:loaded"]
  >;

  function shape(
    id: string,
    viewBox: string,
    width: number,
    height: number,
  ): {
    id: string;
    viewBox: string;
    width: number;
    height: number;
    innerSvg: string;
  } {
    return { id, viewBox, width, height, innerSvg: "<circle/>" };
  }

  async function apply(
    shapes: ReturnType<typeof shape>[],
    size?: unknown,
  ): Promise<ReturnType<typeof shape>[]> {
    const config = resolveConfig(size === undefined ? {} : { plugins: { contain: { size } } });
    const state = await hook({ shapes, artifacts: {} }, { config });
    return [...state.shapes];
  }

  it("fits a wide icon into a square canvas, centered", async () => {
    const [wide] = await apply([shape("wide", "0 0 48 24", 48, 24)], 24);
    assert.equal(wide?.viewBox, "0 0 24 24");
    assert.equal(wide?.width, 24);
    assert.equal(wide?.height, 24);
    assert.equal(wide?.innerSvg, '<g transform="translate(0 6) scale(0.5)"><circle/></g>');
  });

  it("compensates a non-zero viewBox origin", async () => {
    const [off] = await apply([shape("off", "10 20 10 10", 10, 10)], 24);
    assert.equal(off?.innerSvg, '<g transform="translate(-24 -48) scale(2.4)"><circle/></g>');
  });

  it("keeps shapes that already fill the canvas", async () => {
    const [same] = await apply([shape("same", "0 0 24 24", 24, 24)], 24);
    assert.deepEqual(same, shape("same", "0 0 24 24", 24, 24));
    assert.doesNotMatch(same?.innerSvg ?? "", /transform/);
  });

  it("defaults the canvas to the largest shape", async () => {
    const shapes = await apply([
      shape("small", "0 0 10 10", 10, 10),
      shape("wide", "0 0 40 20", 40, 20),
    ]);
    assert.equal(shapes[1]?.viewBox, "0 0 40 20");
    assert.equal(shapes[0]?.innerSvg, '<g transform="translate(10 0) scale(2)"><circle/></g>');
  });

  it("accepts an explicit object size", async () => {
    const [tall] = await apply([shape("tall", "0 0 10 20", 10, 20)], {
      width: 30,
      height: 20,
    });
    assert.equal(tall?.viewBox, "0 0 30 20");
    assert.equal(tall?.width, 30);
    assert.equal(tall?.innerSvg, '<g transform="translate(10 0) scale(1)"><circle/></g>');
  });

  it("ignores invalid sizes and empty sets", async () => {
    assert.deepEqual(await apply([], 24), []);
    const [s] = await apply([shape("a", "0 0 8 8", 8, 8)], -5);
    assert.equal(s?.viewBox, "0 0 8 8");
  });

  it("falls back to the largest shape for an unusable size object", async () => {
    const [s] = await apply([shape("a", "0 0 8 8", 8, 8)], { width: 0 });
    assert.equal(s?.viewBox, "0 0 8 8");
  });

  it("rejects a malformed shape viewBox", async () => {
    await assert.rejects(apply([shape("bad", "0 0", 8, 8)], 24), /invalid shape viewBox/);
  });
});
