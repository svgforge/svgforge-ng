import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { renderHtmlExample } from "../../src/render/vento.ts";
import type { Shape } from "../../src/shapes/shape.ts";
import { makeTempDir, removeDir } from "../helpers.ts";

const templates = fileURLToPath(new URL("../../templates/", import.meta.url));
const shell = join(templates, "example.vto");
const symbolFigure = join(templates, "figures/symbol.vto");

const shapes: Shape[] = [
  {
    id: "weather-clear",
    viewBox: "0 0 48 48",
    width: 48,
    height: 48,
    innerSvg: "<circle/>",
  },
  {
    id: "weather-storm~hover",
    viewBox: "0 0 48 48",
    width: 48,
    height: 48,
    innerSvg: "<rect/>",
  },
];

describe("renderHtmlExample", () => {
  it("renders the shipped shell and figures", async () => {
    const html = await renderHtmlExample("symbol", shapes, {
      spriteFile: "sprite.symbol.svg",
      cssFile: "sprite.symbol.css",
      exampleFile: "sprite.symbol.html",
      shell,
      figure: symbolFigure,
      variables: {},
    });
    assert.match(html, /<h1>symbol sprite preview<\/h1>/);
    assert.match(html, /sprite\.symbol\.svg#weather-clear/);
  });

  it("uses a custom vento figure template", async () => {
    const dir = await makeTempDir("svgforge-html-figure-");
    try {
      const figure = join(dir, "figure.vto");
      await writeFile(
        figure,
        '<li data-id="{{ shape.id }}">{{ shape.width }}x{{ shape.height }} {{ mode }}</li>',
      );
      const html = await renderHtmlExample("symbol", shapes, {
        spriteFile: "sprite.symbol.svg",
        cssFile: "sprite.symbol.css",
        exampleFile: "sprite.symbol.html",
        shell,
        figure,
        variables: {},
      });
      assert.match(html, /<li data-id="weather-clear">48x48 symbol<\/li>/);
    } finally {
      await removeDir(dir);
    }
  });

  it("links sprite and stylesheet relative to the example page", async () => {
    const html = await renderHtmlExample("defs", shapes, {
      spriteFile: "defs/sprite.svg",
      cssFile: "sprite.defs.css",
      exampleFile: "defs/icons.html",
      shell,
      figure: symbolFigure,
      variables: {},
    });
    assert.match(html, /href="\.\.\/sprite\.defs\.css"/);
    assert.match(html, /href="sprite\.svg#weather-clear"/);
  });
});
