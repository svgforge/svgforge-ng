import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { optimize } from "svgo";
import { DEFAULT_SVGO_CONFIG } from "../../src/optimize/svgo.ts";
import {
  parseNamedShape,
  parseOptimizedShape,
} from "../../src/shapes/parse.ts";
import type { Shape } from "../../src/shapes/shape.ts";

const shape: Shape = {
  id: "probe",
  viewBox: "0 0 8 8",
  width: 8,
  height: 8,
  innerSvg: "<circle/>",
};

describe("parseOptimizedShape", () => {
  it("matches a full DOM parse on optimized output", () => {
    const raw =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/></svg>';
    const { data } = optimize(raw, { ...DEFAULT_SVGO_CONFIG });
    const sliced = parseOptimizedShape(shape, data);
    const parsed = parseNamedShape(
      "probe.svg",
      "probe.svg",
      { separator: "--", generator: "%s", whitespace: "_" },
      data,
    );
    assert.equal(sliced.viewBox, parsed.viewBox);
    assert.equal(sliced.width, parsed.width);
    assert.equal(sliced.height, parsed.height);
    assert.equal(sliced.innerSvg, parsed.innerSvg);
    assert.deepEqual(sliced.rootNamespaces, parsed.rootNamespaces);
  });

  it("falls back to input dims when SVGO drops attributes", () => {
    const out = parseOptimizedShape(
      shape,
      '<svg xmlns="http://www.w3.org/2000/svg"><circle/></svg>',
    );
    assert.equal(out.viewBox, "0 0 8 8");
    assert.equal(out.width, 8);
    assert.equal(out.height, 8);
    assert.equal(out.innerSvg, "<circle/>");
  });

  it("fails fast on malformed optimizer output", () => {
    assert.throws(() => parseOptimizedShape(shape, "not xml at all"));
  });
});
