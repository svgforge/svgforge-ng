import assert from "node:assert/strict";
import { resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { renderDefs } from "../../src/modes/defs.ts";
import { dims } from "../../src/modes/shared/items.ts";
import type { ModeFiles } from "../../src/modes/shared/types.ts";
import { layoutStack, renderStack } from "../../src/modes/stack.ts";
import { renderSymbol } from "../../src/modes/symbol.ts";
import { layoutViewStrip, renderView } from "../../src/modes/view.ts";
import { env, renderHtmlExample } from "../../src/render/vento.ts";
import { parseShape } from "../../src/shapes/parse.ts";
import type { Shape } from "../../src/shapes/shape.ts";

const circle: Shape = {
  id: "circle",
  viewBox: "0 0 24 24",
  width: 24,
  height: 24,
  innerSvg: '<circle cx="12" cy="12" r="9"/>',
};

const rect: Shape = {
  id: "rect",
  viewBox: "0 0 48 24",
  width: 48,
  height: 24,
  innerSvg: '<rect x="1" y="1" width="46" height="22"/>',
};

function templatePath(name: string): string {
  return fileURLToPath(new URL(`../../templates/${name}`, import.meta.url));
}

function files(spriteFile: string, mode: string): ModeFiles {
  return {
    spriteFile,
    spriteTemplate: templatePath(`sprites/${mode}.vto`),
    stylesheetTemplate: templatePath("example/stylesheet.css.vto"),
    shell: templatePath("example.vto"),
    figure: templatePath(`figures/${mode}.vto`),
    cssFile: spriteFile.replace(".svg", ".css"),
    exampleFile: spriteFile.replace(".svg", ".html"),
    variables: {},
  };
}

describe("renderSymbol", () => {
  it("wraps shapes in symbols", async () => {
    const out = await renderSymbol(
      [circle, rect],
      files("sprite.symbol.svg", "symbol"),
    );
    assert.equal(
      out["sprite.symbol.svg"],
      `<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" style="position:absolute">\n` +
        `  <symbol id="circle" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/></symbol>\n` +
        `  <symbol id="rect" viewBox="0 0 48 24"><rect x="1" y="1" width="46" height="22"/></symbol>\n` +
        `</svg>\n`,
    );
    assert.deepEqual(Object.keys(out).sort(), [
      "sprite.symbol.css",
      "sprite.symbol.html",
      "sprite.symbol.svg",
    ]);
    assert.match(out["sprite.symbol.html"] as string, /symbol sprite preview/);
  });
});

describe("renderDefs", () => {
  it("wraps shapes in groups inside defs", async () => {
    const out = await renderDefs(
      [circle, rect],
      files("sprite.defs.svg", "defs"),
    );
    assert.equal(
      out["sprite.defs.svg"],
      `<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" style="position:absolute">\n` +
        `  <defs>\n` +
        `    <g id="circle"><circle cx="12" cy="12" r="9"/></g>\n` +
        `    <g id="rect"><rect x="1" y="1" width="46" height="22"/></g>\n` +
        `  </defs>\n` +
        `</svg>\n`,
    );
  });

  it("drops preserveAspectRatio for defs but keeps it on symbols", async () => {
    const shape: Shape = {
      ...circle,
      rootAttrs: { preserveAspectRatio: "none", fill: "red" },
    };
    const defs = await renderDefs([shape], files("sprite.defs.svg", "defs"));
    assert.match(
      defs["sprite.defs.svg"] as string,
      /<g id="circle" fill="red">/,
    );
    assert.doesNotMatch(
      defs["sprite.defs.svg"] as string,
      /preserveAspectRatio/,
    );
    const symbol = await renderSymbol(
      [shape],
      files("sprite.symbol.svg", "symbol"),
    );
    assert.match(
      symbol["sprite.symbol.svg"] as string,
      /<symbol id="circle"[^>]*preserveAspectRatio="none"/,
    );
  });
});

describe("renderStack", () => {
  it("stacks nested svgs on the max viewBox", async () => {
    const out = await renderStack(
      [circle, rect],
      files("sprite.stack.svg", "stack"),
    );
    assert.equal(
      out["sprite.stack.svg"],
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 24"><style>:root>svg{display:none}:root>svg:target{display:block}</style>\n` +
        `  <svg id="circle" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/></svg>\n` +
        `  <svg id="rect" viewBox="0 0 48 24"><rect x="1" y="1" width="46" height="22"/></svg>\n` +
        `</svg>\n`,
    );
  });
});

describe("renderView", () => {
  it("lays shapes out in a strip with matching views", async () => {
    const out = await renderView(
      [circle, rect],
      files("sprite.view.svg", "view"),
    );
    assert.equal(
      out["sprite.view.svg"],
      `<svg xmlns="http://www.w3.org/2000/svg" width="72" height="24" viewBox="0 0 72 24">\n` +
        `  <style>:root>svg{display:none}:root>view:target+svg{display:block}</style>\n` +
        `  <view id="circle" viewBox="0 0 24 24"/>\n` +
        `  <svg x="0" y="0" width="24" height="24" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/></svg>\n` +
        `  <view id="rect" viewBox="24 0 48 24"/>\n` +
        `  <svg x="24" y="0" width="48" height="24" viewBox="0 0 48 24"><rect x="1" y="1" width="46" height="22"/></svg>\n` +
        `</svg>\n`,
    );
  });

  it("escapes ids in attributes", async () => {
    const tricky: Shape = { ...circle, id: 'a"b<c' };
    const out = await renderView([tricky], files("sprite.view.svg", "view"));
    assert.match(out["sprite.view.svg"] as string, /id="a&quot;b&lt;c"/);
  });
});

describe("dims stylesheet", () => {
  it("renders dims with pseudo separator", async () => {
    const shapes = [circle, rect, { ...circle, id: "button~hover" }];
    const { content: css } = await env.run(
      resolve(templatePath("example/stylesheet.css.vto")),
      { shapes: dims(shapes) },
    );
    assert.ok(css.includes(".svg-circle-dims {"));
    assert.ok(css.includes(".svg-button-dims:hover {"));
  });
});

describe("layoutViewStrip / layoutStack", () => {
  it("computes layout", () => {
    const view = layoutViewStrip([circle, rect]);
    assert.equal(view.width, 72);
    assert.equal(view.height, 24);
    const stack = layoutStack([circle, rect]);
    assert.equal(stack.width, 48);
    assert.equal(stack.height, 24);
  });
});

describe("viewBox fidelity", () => {
  // display size differs from the viewBox coordinate system (scaled icon)
  const scaled: Shape = {
    id: "scaled",
    viewBox: "0 0 48 48",
    width: 24,
    height: 24,
    innerSvg: '<circle cx="24" cy="24" r="18"/>',
  };
  // viewBox with a non-zero origin
  const offset: Shape = {
    id: "offset",
    viewBox: "10 20 100 100",
    width: 100,
    height: 100,
    innerSvg: '<rect x="10" y="20" width="100" height="100"/>',
  };

  it("view keeps the original viewBox on the nested svg", async () => {
    const out = await renderView(
      [scaled, offset],
      files("sprite.view.svg", "view"),
    );
    const svg = out["sprite.view.svg"] as string;
    // nested svg maps the real coordinate system into the display-size viewport
    assert.match(
      svg,
      /<svg x="0" y="0" width="24" height="24" viewBox="0 0 48 48">/,
    );
    assert.match(
      svg,
      /<svg x="24" y="0" width="100" height="100" viewBox="10 20 100 100">/,
    );
    // fragment views and outer canvas stay in display units
    assert.match(svg, /<view id="scaled" viewBox="0 0 24 24"\/>/);
    assert.match(svg, /<view id="offset" viewBox="24 0 100 100"\/>/);
    assert.match(
      svg,
      /^<svg xmlns="[^"]*" width="124" height="100" viewBox="0 0 124 100">/,
    );
  });

  it("stack keeps the original viewBox on the nested svg", async () => {
    const out = await renderStack(
      [scaled, offset],
      files("sprite.stack.svg", "stack"),
    );
    const svg = out["sprite.stack.svg"] as string;
    assert.match(svg, /<svg id="scaled" viewBox="0 0 48 48">/);
    assert.match(svg, /<svg id="offset" viewBox="10 20 100 100">/);
    // outer canvas stays in display units (max width/height)
    assert.match(svg, /^<svg xmlns="[^"]*" viewBox="0 0 100 100">/);
  });

  it("preserves a divergent viewBox from raw svg through parse", async () => {
    const raw =
      '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 48 48"><circle cx="24" cy="24" r="18"/></svg>';
    const shape = parseShape("scaled.svg", raw);
    assert.equal(shape.viewBox, "0 0 48 48");
    assert.equal(shape.width, 24);
    const view = await renderView([shape], files("sprite.view.svg", "view"));
    assert.match(
      view["sprite.view.svg"] as string,
      /viewBox="0 0 48 48"><circle/,
    );
    const stack = await renderStack(
      [shape],
      files("sprite.stack.svg", "stack"),
    );
    assert.match(
      stack["sprite.stack.svg"] as string,
      /viewBox="0 0 48 48"><circle/,
    );
  });
});

describe("root attributes", () => {
  const painted: Shape = {
    id: "painted",
    viewBox: "0 0 24 24",
    width: 24,
    height: 24,
    innerSvg: '<path d="M4 12h16"/>',
    rootAttrs: { fill: "none", stroke: "currentColor", "stroke-width": "2" },
  };

  it("symbol applies root attrs to the symbol", async () => {
    const out = await renderSymbol(
      [painted],
      files("sprite.symbol.svg", "symbol"),
    );
    assert.match(
      out["sprite.symbol.svg"] as string,
      /<symbol id="painted" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">/,
    );
  });

  it("defs applies root attrs to the group", async () => {
    const out = await renderDefs([painted], files("sprite.defs.svg", "defs"));
    assert.match(
      out["sprite.defs.svg"] as string,
      /<g id="painted" fill="none" stroke="currentColor" stroke-width="2">/,
    );
  });

  it("view applies root attrs to the nested svg", async () => {
    const out = await renderView([painted], files("sprite.view.svg", "view"));
    assert.match(
      out["sprite.view.svg"] as string,
      /<svg x="0" y="0" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">/,
    );
  });

  it("stack applies root attrs to the nested svg", async () => {
    const out = await renderStack(
      [painted],
      files("sprite.stack.svg", "stack"),
    );
    assert.match(
      out["sprite.stack.svg"] as string,
      /<svg id="painted" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">/,
    );
  });

  it("preserves root stroke from raw svg through parse and render", async () => {
    const raw =
      '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 12h16"/></svg>';
    const shape = parseShape("line.svg", raw);
    assert.equal(shape.rootAttrs?.stroke, "currentColor");
    const out = await renderSymbol(
      [shape],
      files("sprite.symbol.svg", "symbol"),
    );
    assert.match(out["sprite.symbol.svg"] as string, /stroke="currentColor"/);
  });
});

describe("renderHtmlExample", () => {
  it("renders example with a custom vento shell", async () => {
    const dir = fileURLToPath(new URL("../../templates/", import.meta.url));
    const html = await renderHtmlExample("symbol", [circle], {
      spriteFile: "sprite.symbol.svg",
      cssFile: "sprite.symbol.css",
      exampleFile: "sprite.symbol.html",
      shell: `${dir}example.vto`,
      figure: `${dir}figures/symbol.vto`,
      variables: {},
    });
    assert.match(html, /symbol sprite preview/);
    assert.match(html, /sprite\.symbol\.svg#circle/);
  });
});
