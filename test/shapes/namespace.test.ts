import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { namespaceShapeIds } from "../../src/shapes/namespace.ts";
import type { Shape } from "../../src/shapes/shape.ts";

const base: Shape = {
  id: "badge",
  viewBox: "0 0 32 32",
  width: 32,
  height: 32,
  innerSvg: "",
};

describe("namespaceShapeIds", () => {
  it("prefixes ids and rewrites url references", () => {
    const shape: Shape = {
      ...base,
      innerSvg:
        '<defs><linearGradient id="g"><stop offset="0"/></linearGradient></defs>' +
        '<circle fill="url(#g)"/>',
    };
    const out = namespaceShapeIds(shape);
    assert.match(out.innerSvg, /id="badge--g"/);
    assert.match(out.innerSvg, /fill="url\(#badge--g\)"/);
    assert.doesNotMatch(out.innerSvg, /url\(#g\)/);
  });

  it("tolerates url() without hash", () => {
    const shape: Shape = {
      ...base,
      innerSvg: '<defs><linearGradient id="g"/></defs><circle fill="url(g)"/>',
    };
    const out = namespaceShapeIds(shape);
    assert.match(out.innerSvg, /fill="url\(#badge--g\)"/);
  });

  it("rewrites quoted url references in attributes", () => {
    const shape: Shape = {
      ...base,
      innerSvg:
        '<defs><linearGradient id="g"/></defs>' +
        '<circle fill="url(\'#g\')"/><rect fill="url(&quot;#g&quot;)"/>',
    };
    const out = namespaceShapeIds(shape);
    assert.match(out.innerSvg, /fill="url\(#badge--g\)"/);
    assert.doesNotMatch(out.innerSvg, /url\((['"])#g\1\)/);
  });

  it("rewrites quoted url references inside style elements", () => {
    const shape: Shape = {
      ...base,
      innerSvg:
        '<defs><linearGradient id="g"/></defs>' +
        "<style>.a{fill:url(\"#g\")}.b{stroke:url('#g')}</style>",
    };
    const out = namespaceShapeIds(shape);
    assert.match(out.innerSvg, /\.a\{fill:url\(#badge--g\)\}/);
    assert.match(out.innerSvg, /\.b\{stroke:url\(#badge--g\)\}/);
  });

  it("converts xlink:href to plain href", () => {
    const shape: Shape = {
      ...base,
      innerSvg:
        '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">' +
        '<g id="a"><use xlink:href="#a"/><use xlink:href="data:keep"/></g></svg>',
    };
    const out = namespaceShapeIds(shape);
    assert.match(out.innerSvg, /<use href="#badge--a"\/>/);
    assert.doesNotMatch(out.innerSvg, /xlink:href="#/);
    assert.match(out.innerSvg, /xlink:href="data:keep"/);
  });

  it("rewrites aria-labelledby references", () => {
    const shape: Shape = {
      ...base,
      innerSvg: '<g id="a" aria-labelledby="a other"><circle/></g>',
    };
    const out = namespaceShapeIds(shape);
    assert.match(out.innerSvg, /aria-labelledby="badge--a other"/);
  });

  it("rewrites href fragment references", () => {
    const shape: Shape = {
      ...base,
      innerSvg: '<path id="p" d="M0 0h1"/><use href="#p"/>',
    };
    const out = namespaceShapeIds(shape);
    assert.match(out.innerSvg, /id="badge--p"/);
    assert.match(out.innerSvg, /href="#badge--p"/);
  });

  it("rewrites url references inside style elements", () => {
    const shape: Shape = {
      ...base,
      innerSvg:
        '<defs><linearGradient id="g"><stop offset="0"/></linearGradient></defs>' +
        "<style>.a{fill:url(#g)}</style>",
    };
    const out = namespaceShapeIds(shape);
    assert.match(out.innerSvg, /<style>.a\{fill:url\(#badge--g\)\}<\/style>/);
  });

  it("leaves references with mismatched quotes untouched", () => {
    const shape: Shape = {
      ...base,
      innerSvg:
        '<defs><linearGradient id="g"><stop offset="0"/></linearGradient></defs>' +
        `<circle fill="url('g)"/><rect fill='url(#g")'/>`,
    };
    const out = namespaceShapeIds(shape);
    assert.doesNotMatch(out.innerSvg, /url\(#badge--g\)/);
  });

  it("leaves references with mismatched quotes untouched", () => {
    const shape: Shape = {
      ...base,
      innerSvg:
        '<defs><linearGradient id="g"><stop offset="0"/></linearGradient></defs>' +
        `<circle fill="url('g)"/><rect fill='url(#g")'/>`,
    };
    const out = namespaceShapeIds(shape);
    assert.doesNotMatch(out.innerSvg, /url\(#badge--g\)/);
  });

  it("leaves unknown references untouched", () => {
    const shape: Shape = {
      ...base,
      innerSvg: '<circle fill="url(#external)"/>',
    };
    assert.equal(namespaceShapeIds(shape).innerSvg, shape.innerSvg);
  });

  it("passes shapes without ids through", () => {
    const shape: Shape = { ...base, innerSvg: "<circle/>" };
    assert.equal(namespaceShapeIds(shape), shape);
  });

  it("rewrites aria-describedby references", () => {
    const shape: Shape = {
      ...base,
      innerSvg: '<g id="a"><desc id="d">text</desc><circle aria-describedby="d"/></g>',
    };
    const out = namespaceShapeIds(shape);
    assert.match(out.innerSvg, /aria-describedby="badge--d"/);
  });

  it("keeps external href targets untouched", () => {
    const shape: Shape = {
      ...base,
      innerSvg: '<g id="a"/><use href="https://example.org/sprite.svg#a"/>',
    };
    const out = namespaceShapeIds(shape);
    assert.match(out.innerSvg, /href="https:\/\/example\.org\/sprite\.svg#a"/);
  });

  it("preserves @font-face rules in style elements", () => {
    const fontFace =
      "@font-face{font-family:Montserrat-SemiBold;src:url() format('woff');font-weight:600;font-style:normal;font-display:swap}";
    const shape: Shape = {
      ...base,
      innerSvg:
        `<defs><style>.cls-4{fill:#fff}.d{fill:red}${fontFace}</style></defs>` +
        '<text id="t" font-family="Montserrat-SemiBold">x</text>',
    };
    const out = namespaceShapeIds(shape);
    assert.ok(out.innerSvg.includes(fontFace));
    assert.match(out.innerSvg, /id="badge--t"/);
  });

  it("does not namespace css class names (documented limitation)", () => {
    const shape: Shape = {
      ...base,
      innerSvg: '<style>.ic{fill:red}</style><circle id="a" class="ic"/>',
    };
    const out = namespaceShapeIds(shape);
    assert.match(out.innerSvg, /class="ic"/);
    assert.match(out.innerSvg, /\.ic\{fill:red\}/);
  });
});
