import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, it } from "node:test";
import { loadShapes, loadShapesFromEntries, loadShapesFromFiles } from "../../src/shapes/load.ts";
import {
  DEFAULT_SHAPE_ID,
  ensureTitle,
  isValidShapeId,
  shapeId,
  shapeToSvg,
} from "../../src/shapes/shape.ts";
import { escapeXmlAttr } from "../../src/shapes/xml.ts";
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

  it("accepts unicode letters and digits", () => {
    assert.equal(isValidShapeId("图标--编辑"), true);
    assert.equal(isValidShapeId("Édition--aerger"), true);
    assert.equal(isValidShapeId("_3d"), true);
  });

  it("rejects ids that would break XML ids", () => {
    assert.equal(isValidShapeId("4ever"), false);
    assert.equal(isValidShapeId("2008--peking"), false);
    assert.equal(isValidShapeId("+plus"), false);
    // decomposed accents are marks, not letters
    assert.equal(isValidShapeId("edit\u0301"), false);
  });
});

describe("shapeId", () => {
  it("joins directories with the separator", () => {
    assert.equal(shapeId("actions/address-book-new.svg"), "actions--address-book-new");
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

  it("composes decomposed names to NFC", () => {
    assert.equal(shapeId("actions/came\u0301ra.svg"), "actions--cam\u00e9ra");
  });

  it("sanitizes names to plain ids", () => {
    const clean = { ...DEFAULT_SHAPE_ID, sanitize: true };
    assert.equal(
      shapeId("mimetypes/application-rss+xml-symbolic.svg", clean),
      "mimetypes--application-rss-xml-symbolic",
    );
    assert.equal(shapeId("actions/Straße Ärg.svg", clean), "actions--strasse-arg");
    assert.equal(shapeId("icon.min~hover_x.svg", clean), "icon-min-hover-x");
    assert.equal(shapeId("+.svg", clean), "");
    assert.equal(shapeId("a/b.svg", { ...clean, generator: "icon-%s" }), "icon-a--b");
  });

  it("trims dashes at the edges without a backtracking regex", () => {
    const clean = { ...DEFAULT_SHAPE_ID, sanitize: true };
    assert.equal(shapeId("---.svg", clean), "");
    assert.equal(shapeId("---logo---.svg", clean), "logo");
    assert.equal(shapeId(`a${"-".repeat(10_000)}b.svg`, clean), "a-b");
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
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><circle r="4"/></svg>';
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
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><circle r="4"/></svg>';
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

  it("rejects inputDir that is not a directory", async () => {
    const dir = await makeTempDir("svgforge-fileinput-");
    try {
      const file = join(dir, "icon.svg");
      await writeFile(
        file,
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><circle r="4"/></svg>',
      );
      await assert.rejects(loadShapes(file), /input path is not a directory/);
    } finally {
      await removeDir(dir);
    }
  });

  it("rejects a missing inputDir", async () => {
    const dir = await makeTempDir("svgforge-missinginput-");
    try {
      await assert.rejects(loadShapes(join(dir, "gone")), /input directory does not exist/);
    } finally {
      await removeDir(dir);
    }
  });

  it("rejects an inputDir below a regular file", async () => {
    const dir = await makeTempDir("svgforge-badinput-");
    try {
      const file = join(dir, "icon.svg");
      await writeFile(file, "not a directory");
      await assert.rejects(loadShapes(join(file, "sub")), /ENOTDIR/);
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

  it("fails when every input is excluded", async () => {
    const dir = await makeTempDir("svgforge-allexcl-");
    try {
      await writeFile(
        join(dir, "a.svg"),
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><circle r="4"/></svg>',
      );
      await assert.rejects(loadShapes(dir, undefined, [dir]), /no \.svg files found/);
    } finally {
      await removeDir(dir);
    }
  });

  it("collects unreadable files as faulty", async () => {
    const { shapes, faulty } = await loadShapesFromEntries([
      { file: "/nonexistent/icons/missing.svg", name: "missing.svg" },
    ]);
    assert.equal(shapes.length, 0);
    assert.equal(faulty.length, 1);
    assert.match(faulty[0]?.reason ?? "", /ENOENT|no such file/i);
  });

  it("collects invalid XML as faulty", async () => {
    const dir = await makeTempDir("svgforge-bad-");
    try {
      await writeFile(join(dir, "bad.svg"), "<not svg");
      const { shapes, faulty } = await loadShapes(dir);
      assert.equal(shapes.length, 0);
      assert.equal(faulty.length, 1);
      assert.match(faulty[0]?.file ?? "", /bad\.svg$/);
    } finally {
      await removeDir(dir);
    }
  });

  it("collects missing dimensions as faulty", async () => {
    const dir = await makeTempDir("svgforge-nodims-");
    try {
      await writeFile(
        join(dir, "nodims.svg"),
        '<svg xmlns="http://www.w3.org/2000/svg"><circle r="5"/></svg>',
      );
      const { faulty } = await loadShapes(dir);
      assert.match(faulty[0]?.reason ?? "", /cannot determine dimensions/);
    } finally {
      await removeDir(dir);
    }
  });

  it("keeps the first file on duplicate shape ids, faults the rest", async () => {
    const dir = await makeTempDir("svgforge-dup-");
    try {
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><circle r="4"/></svg>';
      await writeFile(join(dir, "a b.svg"), svg);
      await writeFile(join(dir, "a_b.svg"), svg);
      const { shapes, faulty } = await loadShapes(dir);
      assert.equal(shapes.length, 1);
      assert.equal(faulty.length, 1);
      assert.match(faulty[0]?.file ?? "", /a_b\.svg$/);
      assert.match(faulty[0]?.reason ?? "", /duplicate shape id 'a_b'/);
    } finally {
      await removeDir(dir);
    }
  });

  it("loads unicode ids without any option", async () => {
    const dir = await makeTempDir("svgforge-cjk-");
    try {
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><circle r="4"/></svg>';
      await mkdir(join(dir, "图标"), { recursive: true });
      await writeFile(join(dir, "图标", "编辑.svg"), svg);
      const { shapes, faulty } = await loadShapes(dir);
      assert.deepEqual(
        shapes.map((shape) => shape.id),
        ["图标--编辑"],
      );
      assert.equal(faulty.length, 0);
    } finally {
      await removeDir(dir);
    }
  });

  it("rejects leading-digit ids as faulty", async () => {
    const dir = await makeTempDir("svgforge-digit-");
    try {
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><circle r="4"/></svg>';
      await writeFile(join(dir, "4ever.svg"), svg);
      const { shapes, faulty } = await loadShapes(dir);
      assert.equal(shapes.length, 0);
      assert.match(faulty[0]?.reason ?? "", /invalid shape id '4ever'/);
    } finally {
      await removeDir(dir);
    }
  });

  it("sanitizes ids when configured", async () => {
    const dir = await makeTempDir("svgforge-sanitize-");
    try {
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><circle r="4"/></svg>';
      await writeFile(join(dir, "app+rss.svg"), svg);
      const { shapes, faulty } = await loadShapes(dir, {
        ...DEFAULT_SHAPE_ID,
        sanitize: true,
      });
      assert.deepEqual(
        shapes.map((shape) => shape.id),
        ["app-rss"],
      );
      assert.equal(faulty.length, 0);
    } finally {
      await removeDir(dir);
    }
  });

  it("collects shapes with invalid fragment ids as faulty", async () => {
    const dir = await makeTempDir("svgforge-badid-");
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
      const { shapes, excluded, faulty } = await loadShapes(dir, {
        ...DEFAULT_SHAPE_ID,
        whitespace: " ",
      });
      assert.deepEqual(
        shapes.map((s) => s.id),
        ["good"],
      );
      assert.equal(excluded, 0);
      assert.equal(faulty.length, 1);
      assert.match(faulty[0]?.reason ?? "", /invalid shape id 'bad name'/);
    } finally {
      await removeDir(dir);
    }
  });
});

describe("loadShapesFromEntries", () => {
  it("keeps caller-provided names", async () => {
    const dir = await makeTempDir("svgforge-names-");
    try {
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><circle r="4"/></svg>';
      const file = join(dir, "a.svg");
      await writeFile(file, svg);
      const { shapes } = await loadShapesFromEntries([{ file, name: "x/y.svg" }]);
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
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><circle r="4"/></svg>';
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
  it("collects non-SVG files as faulty", async () => {
    const { shapes, faulty } = await loadShapesFromFiles(["icon.png"]);
    assert.equal(shapes.length, 0);
    assert.match(faulty[0]?.reason ?? "", /not an SVG file/);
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
