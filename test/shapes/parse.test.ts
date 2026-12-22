import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { optimize } from "svgo";
import { DEFAULT_SVGO_CONFIG, optimizeShapes } from "../../src/optimize/svgo.ts";
import { parseNamedShape, parseOptimizedShape, parseShape } from "../../src/shapes/parse.ts";
import type { Shape } from "../../src/shapes/shape.ts";

const shape: Shape = {
  id: "probe",
  viewBox: "0 0 8 8",
  width: 8,
  height: 8,
  innerSvg: "<circle/>",
};

const idConfig = { separator: "--", generator: "%s", whitespace: "_" } as const;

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

  it("matches attribute names exactly (stroke-width is not width)", () => {
    const out = parseOptimizedShape(
      shape,
      '<svg xmlns="http://www.w3.org/2000/svg" stroke-width="2" viewBox="0 0 24 24" width="24" height="24"><circle/></svg>',
    );
    assert.equal(out.width, 24);
    assert.equal(out.height, 24);
    assert.equal(out.rootAttrs?.["stroke-width"], "2");
  });

  it("keeps attribute values containing '>' intact", () => {
    const out = parseOptimizedShape(
      shape,
      '<svg xmlns="http://www.w3.org/2000/svg" data-label="a>b" viewBox="0 0 10 10" width="10" height="10"><circle/></svg>',
    );
    assert.equal(out.viewBox, "0 0 10 10");
    assert.equal(out.width, 10);
    assert.equal(out.height, 10);
    assert.equal(out.innerSvg, "<circle/>");
    assert.equal(out.rootAttrs?.["data-label"], "a>b");
  });

  it("fails fast on malformed optimizer output", () => {
    assert.throws(() => parseOptimizedShape(shape, "not xml at all"));
  });
});

describe("root attributes", () => {
  it("keeps non-structural root attributes, excludes structural ones", () => {
    const raw =
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" id="src" version="1.1" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="icon" role="img" aria-label="Hi" preserveAspectRatio="none"><path d="M4 12h16"/></svg>';
    const parsed = parseNamedShape("a.svg", "a.svg", idConfig, raw);
    assert.deepEqual(parsed.rootAttrs, {
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "2",
      class: "icon",
      role: "img",
      "aria-label": "Hi",
      preserveAspectRatio: "none",
    });
    assert.deepEqual(parsed.rootNamespaces, {
      "xmlns:xlink": "http://www.w3.org/1999/xlink",
    });
  });

  it("preserves root paint attributes through SVGO", () => {
    const raw =
      '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 12h16"/></svg>';
    const parsed = parseNamedShape("a.svg", "a.svg", idConfig, raw);
    const [out] = optimizeShapes([parsed]);
    assert.equal(out?.rootAttrs?.fill, "none");
    assert.equal(out?.rootAttrs?.stroke, "currentColor");
    assert.equal(out?.rootAttrs?.["stroke-width"], "2");
    assert.equal(out?.width, 24);
    assert.equal(out?.height, 24);
  });

  it("decodes entities when re-reading optimized root attributes", () => {
    const out = parseOptimizedShape(
      shape,
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8" aria-label="say &quot;hi&quot; &amp; bye"><circle/></svg>',
    );
    assert.equal(out.rootAttrs?.["aria-label"], 'say "hi" & bye');
  });
});

describe("dimension parsing", () => {
  const svg = (attrs: string): string =>
    `<svg xmlns="http://www.w3.org/2000/svg" ${attrs}><circle r="4"/></svg>`;

  it("rejects unparseable lengths", () => {
    assert.throws(
      () => parseShape("a.svg", svg('width="10em" height="10em"')),
      /cannot determine dimensions/,
    );
  });

  it("rejects malformed viewBoxes", () => {
    for (const box of ["0 0 24", "0 0 x 24", "0 0 0 24", "0 0 24 -1"]) {
      assert.throws(
        () => parseShape("a.svg", svg(`viewBox="${box}"`)),
        /cannot determine dimensions/,
        box,
      );
    }
  });

  it("rejects a root that is not <svg>", () => {
    assert.throws(() => parseShape("a.svg", "<html><body/></html>"), /root element is not <svg>/);
  });
});
