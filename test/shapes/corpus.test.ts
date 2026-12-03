import assert from "node:assert/strict";
import { join } from "node:path";
import { describe, it } from "node:test";
import { optimizeShapes } from "../../src/optimize/svgo.ts";
import { loadShapesFromFiles } from "../../src/shapes/load.ts";
import { parseOptimizedShape, parseShape } from "../../src/shapes/parse.ts";
import type { Shape } from "../../src/shapes/shape.ts";
import { ShapeError } from "../../src/shapes/shape.ts";
import { repoRoot } from "../helpers.ts";

const corpusSingle = join(repoRoot(), "fixtures", "corpus", "single");
const cliFixtures = join(repoRoot(), "fixtures", "cli");

describe("real-world corpus", () => {
  it("loads the weather set with stable ids and dimensions", async () => {
    const { shapes } = await loadShapesFromFiles([
      join(corpusSingle, "weather-clear.svg"),
      join(corpusSingle, "weather-storm.svg"),
      join(corpusSingle, "weather-clear-night.svg"),
    ]);
    assert.deepEqual(
      shapes.map((shape) => [shape.id, shape.width, shape.height]),
      [
        ["weather-clear", 48, 48],
        ["weather-clear-night", 48, 48],
        ["weather-storm", 48, 48],
      ],
    );
  });

  it("keeps the ~pseudo separator in the id", async () => {
    const { shapes } = await loadShapesFromFiles([
      join(corpusSingle, "weather-storm~hover.svg"),
    ]);
    assert.equal(shapes[0]?.id, "weather-storm~hover");
  });

  it("loads the old CLI pair with their viewBoxes", async () => {
    const { shapes } = await loadShapesFromFiles([
      join(cliFixtures, "one.svg"),
      join(cliFixtures, "two.svg"),
    ]);
    assert.deepEqual(
      shapes.map((shape) => [shape.id, shape.viewBox]),
      [
        ["one", "0 0 24 24"],
        ["two", "0 0 24 24"],
      ],
    );
  });

  it("transports root namespaces to SVGO so editor data is stripped", () => {
    const raw =
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd" viewBox="0 0 24 24"><sodipodi:namedview/><g inkscape:groupmode="layer"><circle cx="12" cy="12" r="9"/></g></svg>';
    const parsed = parseShape("editor.svg", raw);
    assert.ok(parsed.rootNamespaces?.["xmlns:inkscape"]?.includes("inkscape"));
    const [optimized] = optimizeShapes([parsed]);
    assert.doesNotMatch(optimized?.innerSvg ?? "", /inkscape:/);
    assert.doesNotMatch(optimized?.innerSvg ?? "", /sodipodi:/);
  });

  it("strips editor namespaces from a real file", async () => {
    const { shapes } = await loadShapesFromFiles([
      join(corpusSingle, "weather-clear.svg"),
    ]);
    const [optimized] = optimizeShapes(shapes);
    assert.doesNotMatch(optimized?.innerSvg ?? "", /inkscape:/);
    assert.doesNotMatch(optimized?.innerSvg ?? "", /sodipodi:/);
  });

  it("falls back to input dimensions when SVGO drops them", () => {
    const shape: Shape = {
      id: "bare",
      viewBox: "0 0 8 8",
      width: 8,
      height: 8,
      innerSvg: "<circle/>",
    };
    const out = parseOptimizedShape(
      shape,
      '<svg xmlns="http://www.w3.org/2000/svg"><circle/></svg>',
    );
    assert.equal(out.viewBox, "0 0 8 8");
    assert.equal(out.width, 8);
    assert.equal(out.height, 8);
    assert.equal(out.innerSvg, "<circle/>");
  });

  it("drops redundant child namespace declarations (xmldom repeats them)", () => {
    const raw =
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" viewBox="0 0 24 24">' +
      '<g xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" inkscape:groupmode="layer"><circle cx="12" cy="12" r="9"/></g></svg>';
    const parsed = parseShape("redundant.svg", raw);
    assert.doesNotMatch(parsed.innerSvg, /xmlns:/);
    const [optimized] = optimizeShapes([parsed]);
    assert.doesNotMatch(optimized?.innerSvg ?? "", /xmlns:/);
    assert.doesNotMatch(optimized?.innerSvg ?? "", /inkscape:/);
  });

  it("fails fast on dimension-less SVGs (no resvg fallback by design)", async () => {
    await assert.rejects(
      loadShapesFromFiles([join(cliFixtures, "without-dims.svg")]),
      (error: unknown) =>
        error instanceof ShapeError &&
        /cannot determine dimensions/.test(error.message),
    );
  });

  it("fails fast on entity SVGs (same xmldom as the old tool)", async () => {
    await assert.rejects(
      loadShapesFromFiles([
        join(repoRoot(), "fixtures", "corpus", "special", "with-entity.svg"),
      ]),
      ShapeError,
    );
  });

  it("fails fast on invalid XML, naming the file", async () => {
    await assert.rejects(
      loadShapesFromFiles([join(cliFixtures, "invalid.svg")]),
      (error: unknown) =>
        error instanceof ShapeError && /invalid\.svg/.test(error.message),
    );
  });
});
