import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, it } from "node:test";
import { escapeXmlAttr } from "../../src/internal/xml.ts";
import {
  loadShapes,
  loadShapesFromEntries,
  loadShapesFromFiles,
} from "../../src/shapes/load.ts";
import {
  DEFAULT_SHAPE_ID,
  ensureTitle,
  isValidShapeId,
  ShapeError,
  shapeId,
  shapeToSvg,
} from "../../src/shapes/shape.ts";
import { fixtureDir, makeTempDir, removeDir } from "../helpers.ts";

describe("isValidShapeId", () => {
  it("accepts common fragment ids", () => {
    assert.equal(isValidShapeId("icon"), true);
    assert.equal(isValidShapeId("icon-name_2.min"), true);
    assert.equal(isValidShapeId("weather-storm~hover"), true);
  });

  it("rejects invalid fragment ids", () => {
    assert.equal(isValidShapeId(""), false);
    assert.equal(isValidShapeId("bad name"), false);
    assert.equal(isValidShapeId("bad#id"), false);
    assert.equal(isValidShapeId("bad/id"), false);
  });
});

describe("shapeId", () => {
  it("joins directories with the separator", () => {
    assert.equal(
      shapeId("actions/address-book-new.svg"),
      "actions--address-book-new",
    );
  });

  it("replaces whitespace", () => {
    assert.equal(shapeId("my icon.svg"), "my_icon");
  });

  it("keeps dots and tildes", () => {
    assert.equal(shapeId("icon.min.svg"), "icon.min");
    assert.equal(shapeId("icon~hover.svg"), "icon~hover");
  });

  it("supports generator templates", () => {
    assert.equal(
      shapeId("a/b.svg", {
        separator: "--",
        generator: "icon-%s",
        whitespace: "_",
      }),
      "icon-a--b",
    );
    assert.equal(
      shapeId("a/b.svg", {
        separator: "/",
        generator: "icon-",
        whitespace: "_",
      }),
      "icon-b",
    );
  });

  it("supports generator functions", () => {
    assert.equal(
      shapeId("actions/a.svg", {
        separator: "--",
        generator: (name) => `custom-${name.replaceAll("/", "_")}`,
        whitespace: "_",
      }),
      "custom-actions_a.svg",
    );
  });
});

describe("loadShapes", () => {
  it("reads ids and dimensions from viewBox and width/height", async () => {
    const { shapes } = await loadShapes(fixtureDir());
    assert.deepEqual(
      shapes.map((shape) => [shape.id, shape.width, shape.height]),
      [
        ["badge", 32, 32],
        ["circle", 24, 24],
        ["rect", 48, 24],
        ["tall", 16, 32],
      ],
    );
    assert.equal(shapes[0]?.viewBox, "0 0 32 32");
    assert.equal(shapes[1]?.viewBox, "0 0 24 24");
  });

  it("walks subdirectories with relative ids", async () => {
    const dir = await makeTempDir("svgforge-sub-");
    try {
      const svg =
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><circle r="4"/></svg>';
      await mkdir(join(dir, "actions"), { recursive: true });
      await writeFile(join(dir, "actions", "a.svg"), svg);
      const { shapes } = await loadShapes(dir);
      assert.deepEqual(
        shapes.map((shape) => shape.id),
        ["actions--a"],
      );
    } finally {
      await removeDir(dir);
    }
  });

  it("excludes the output directory", async () => {
    const dir = await makeTempDir("svgforge-excl-");
    try {
      const svg =
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><circle r="4"/></svg>';
      await writeFile(join(dir, "a.svg"), svg);
      const out = join(dir, "out");
      await mkdir(out, { recursive: true });
      await writeFile(join(out, "b.svg"), svg);
      const { shapes, excluded } = await loadShapes(dir, undefined, [out]);
      assert.deepEqual(
        shapes.map((shape) => shape.id),
        ["a"],
      );
      assert.equal(excluded, 1);
    } finally {
      await removeDir(dir);
    }
  });

  it("fails on empty directories", async () => {
    const dir = await makeTempDir("svgforge-empty-");
    try {
      await assert.rejects(loadShapes(dir), /no \.svg files found/);
    } finally {
      await removeDir(dir);
    }
  });

  it("fails on invalid XML", async () => {
    const dir = await makeTempDir("svgforge-bad-");
    try {
      await writeFile(join(dir, "bad.svg"), "<not svg");
      await assert.rejects(loadShapes(dir), ShapeError);
    } finally {
      await removeDir(dir);
    }
  });

  it("fails on missing dimensions", async () => {
    const dir = await makeTempDir("svgforge-nodims-");
    try {
      await writeFile(
        join(dir, "nodims.svg"),
        '<svg xmlns="http://www.w3.org/2000/svg"><circle r="5"/></svg>',
      );
      await assert.rejects(loadShapes(dir), /cannot determine dimensions/);
    } finally {
      await removeDir(dir);
    }
  });

  it("fails on duplicate shape ids", async () => {
    const dir = await makeTempDir("svgforge-dup-");
    try {
      const svg =
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><circle r="4"/></svg>';
      await writeFile(join(dir, "a b.svg"), svg);
      await writeFile(join(dir, "a_b.svg"), svg);
      await assert.rejects(loadShapes(dir), /duplicate shape id "a_b"/);
    } finally {
      await removeDir(dir);
    }
  });

  it("skips shapes with invalid fragment ids", async () => {
    const dir = await makeTempDir("svgforge-badid-");
    const errors: string[] = [];
    const original = console.error;
    console.error = (...args: unknown[]) => {
      errors.push(args.map(String).join(" "));
    };
    try {
      await writeFile(
        join(dir, "good.svg"),
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><circle r="0.5"/></svg>',
        "utf8",
      );
      await writeFile(
        join(dir, "bad name.svg"),
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><circle r="0.5"/></svg>',
        "utf8",
      );
      const { shapes, excluded } = await loadShapes(dir, {
        ...DEFAULT_SHAPE_ID,
        whitespace: " ",
      });
      assert.deepEqual(
        shapes.map((s) => s.id),
        ["good"],
      );
      assert.equal(excluded, 1);
      assert.ok(errors.some((e) => e.includes("invalid shape id")));
    } finally {
      console.error = original;
      await removeDir(dir);
    }
  });
});

describe("loadShapesFromEntries", () => {
  it("keeps caller-provided names", async () => {
    const dir = await makeTempDir("svgforge-names-");
    try {
      const svg =
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><circle r="4"/></svg>';
      const file = join(dir, "a.svg");
      await writeFile(file, svg);
      const { shapes } = await loadShapesFromEntries([
        { file, name: "x/y.svg" },
      ]);
      assert.deepEqual(
        shapes.map((shape) => shape.id),
        ["x--y"],
      );
    } finally {
      await removeDir(dir);
    }
  });

  it("dedupes identical files", async () => {
    const dir = await makeTempDir("svgforge-dedupe-");
    try {
      const svg =
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><circle r="4"/></svg>';
      const file = join(dir, "a.svg");
      await writeFile(file, svg);
      const { shapes } = await loadShapesFromEntries([
        { file, name: "a.svg" },
        { file, name: "a.svg" },
      ]);
      assert.equal(shapes.length, 1);
    } finally {
      await removeDir(dir);
    }
  });
});

describe("loadShapesFromFiles", () => {
  it("rejects non-SVG files", async () => {
    await assert.rejects(loadShapesFromFiles(["icon.png"]), /not an SVG file/);
  });

  it("rejects empty input", async () => {
    await assert.rejects(loadShapesFromFiles([]), /no \.svg files found/);
  });
});

describe("ensureTitle", () => {
  it("prepends a title from the id", () => {
    const shape = ensureTitle({
      id: "my-icon",
      viewBox: "0 0 8 8",
      width: 8,
      height: 8,
      innerSvg: "<circle/>",
    });
    assert.equal(shape.innerSvg, "<title>my-icon</title><circle/>");
  });

  it("keeps existing titles", () => {
    const shape = ensureTitle({
      id: "x",
      viewBox: "0 0 8 8",
      width: 8,
      height: 8,
      innerSvg: "<title>Custom</title><circle/>",
    });
    assert.equal(shape.innerSvg, "<title>Custom</title><circle/>");
  });
});

describe("shapeToSvg", () => {
  it("rebuilds a standalone svg", () => {
    assert.equal(
      shapeToSvg({
        id: "x",
        viewBox: "0 0 2 3",
        width: 2,
        height: 3,
        innerSvg: "<circle/>",
      }),
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2 3" width="2" height="3"><circle/></svg>',
    );
  });

  it("carries root attributes onto the transport root, escaped", () => {
    assert.equal(
      shapeToSvg({
        id: "x",
        viewBox: "0 0 2 3",
        width: 2,
        height: 3,
        innerSvg: "<circle/>",
        rootAttrs: { fill: "red", "aria-label": 'a"b' },
      }),
      '<svg xmlns="http://www.w3.org/2000/svg" fill="red" aria-label="a&quot;b" viewBox="0 0 2 3" width="2" height="3"><circle/></svg>',
    );
  });
});

describe("escapeXmlAttr", () => {
  it("escapes special characters", () => {
    assert.equal(escapeXmlAttr('a"b&c<d>'), "a&quot;b&amp;c&lt;d&gt;");
  });
});
