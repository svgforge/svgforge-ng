import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolveConfig } from "../../src/config/schema.ts";
import { ariaPlugin } from "../../src/plugins/internal/aria.ts";
import {
  INTERNAL_PLUGINS,
  isPluginEnabled,
  resolvePlugins,
} from "../../src/plugins/internal/registry.ts";
import { definePlugin } from "../../src/plugins/types.ts";

const userPlugin = definePlugin({ name: "mine", hooks: {} });

describe("resolvePlugins", () => {
  it("includes internal plugins by default, before user plugins", () => {
    const names = resolvePlugins(resolveConfig({}), [userPlugin]).map(
      (plugin) => plugin.name,
    );
    assert.deepEqual(names, ["aria", "mine"]);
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
    assert.deepEqual(names, ["mine"]);
  });

  it("rejects an unknown plugin name", () => {
    assert.throws(
      () => resolvePlugins(resolveConfig({ plugins: { nope: false } })),
      /unknown plugin "nope" \(known: aria\)/,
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
