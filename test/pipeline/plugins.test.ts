import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolveConfig } from "../../src/config/schema.ts";
import { runHook } from "../../src/plugins/runner.ts";
import type { HookContext, PipelineState } from "../../src/plugins/types.ts";
import { definePlugin, PluginError } from "../../src/plugins/types.ts";

const empty: PipelineState = { shapes: [], artifacts: {} };
const context: HookContext = { config: resolveConfig({}) };

describe("runHook", () => {
  it("threads state through plugins in order", async () => {
    const seen: string[] = [];
    const first = definePlugin({
      name: "first",
      hooks: {
        "shape:loaded": (state) => {
          seen.push("first");
          return { ...state, artifacts: { ...state.artifacts, "a.txt": "a" } };
        },
      },
    });
    const second = definePlugin({
      name: "second",
      hooks: {
        "shape:loaded": (state) => {
          seen.push("second");
          return { ...state, artifacts: { ...state.artifacts, "b.txt": "b" } };
        },
      },
    });
    const result = await runHook(
      [first, second],
      "shape:loaded",
      empty,
      context,
    );
    assert.deepEqual(seen, ["first", "second"]);
    assert.deepEqual(result.artifacts, { "a.txt": "a", "b.txt": "b" });
  });

  it("skips plugins without the hook", async () => {
    const plugin = definePlugin({ name: "other", hooks: {} });
    assert.equal(
      await runHook([plugin], "shape:loaded", empty, context),
      empty,
    );
  });

  it("wraps plugin errors with plugin and hook", async () => {
    const bad = definePlugin({
      name: "bad",
      hooks: {
        "shape:loaded": () => {
          throw new Error("boom");
        },
      },
    });
    const error = await runHook([bad], "shape:loaded", empty, context).then(
      () => undefined,
      (caught: unknown) => caught,
    );
    assert.ok(error instanceof PluginError);
    assert.equal(error.plugin, "bad");
    assert.equal(error.hook, "shape:loaded");
    assert.match(
      error.message,
      /Plugin "bad" failed in hook "shape:loaded" \(boom\)/,
    );
    assert.equal((error.cause as Error).message, "boom");
  });

  it("passes the resolved config to hooks", async () => {
    const plugin = definePlugin({
      name: "reader",
      hooks: {
        "shape:loaded": (state, ctx) => ({
          ...state,
          artifacts: { mode: JSON.stringify(ctx.config.mode ?? null) },
        }),
      },
    });
    const withMode = await runHook([plugin], "shape:loaded", empty, {
      config: resolveConfig({ mode: { stack: {} } }),
    });
    assert.equal(withMode.artifacts.mode, '{"stack":{}}');
  });
});

describe("definePlugin", () => {
  it("rejects empty names", () => {
    assert.throws(
      () => definePlugin({ name: "", hooks: {} }),
      /must have a name/,
    );
  });
});
