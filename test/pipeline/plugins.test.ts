import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runHook } from "../../src/plugins/runner.ts";
import type { PipelineState } from "../../src/plugins/types.ts";
import { definePlugin, PluginError } from "../../src/plugins/types.ts";

const empty: PipelineState = { shapes: [], artifacts: {} };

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
    const result = await runHook([first, second], "shape:loaded", empty);
    assert.deepEqual(seen, ["first", "second"]);
    assert.deepEqual(result.artifacts, { "a.txt": "a", "b.txt": "b" });
  });

  it("skips plugins without the hook", async () => {
    const plugin = definePlugin({ name: "other", hooks: {} });
    assert.equal(await runHook([plugin], "shape:loaded", empty), empty);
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
    const error = await runHook([bad], "shape:loaded", empty).then(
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
});

describe("definePlugin", () => {
  it("rejects empty names", () => {
    assert.throws(
      () => definePlugin({ name: "", hooks: {} }),
      /must have a name/,
    );
  });
});
