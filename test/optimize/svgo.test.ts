import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { optimizeShapes } from "../../src/optimize/svgo.ts";
import type { Shape } from "../../src/shapes/shape.ts";

const rect: Shape = {
  id: "rect",
  viewBox: "0 0 48 24",
  width: 48,
  height: 24,
  innerSvg: '<rect x="1" y="1" width="46" height="22" fill="none" stroke="currentColor"/>',
};

describe("optimizeShapes", () => {
  it("optimizes inner markup and keeps id and dimensions", () => {
    const [shape] = optimizeShapes([rect]);
    assert.equal(shape?.id, "rect");
    assert.equal(shape?.viewBox, "0 0 48 24");
    assert.equal(shape?.width, 48);
    assert.equal(shape?.height, 24);
    assert.match(shape?.innerSvg ?? "", /<path/);
    assert.doesNotMatch(shape?.innerSvg ?? "", /<rect/);
  });

  it("strips titles by default", () => {
    const [shape] = optimizeShapes([{ ...rect, innerSvg: "<title>t</title><rect/>" }]);
    assert.doesNotMatch(shape?.innerSvg ?? "", /<title/);
  });

  it("strips scripts and event handlers by default", () => {
    const [shape] = optimizeShapes([
      {
        ...rect,
        innerSvg: '<script>alert(1)</script><rect onclick="alert(2)" onload="alert(3)"/>',
      },
    ]);
    assert.doesNotMatch(shape?.innerSvg ?? "", /<script|onclick|onload/);
  });

  it("accepts custom SVGO options", () => {
    const [shape] = optimizeShapes([rect], { plugins: [] });
    assert.match(shape?.innerSvg ?? "", /<rect/);
  });
});
