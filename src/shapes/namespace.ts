import type { Element as XmlElement } from "@xmldom/xmldom";
import { DOMParser } from "@xmldom/xmldom";
import { eachAttribute, serializeChildNodes } from "../internal/xml-dom.ts";
import type { Shape } from "./shape.ts";
import { shapeToSvg } from "./shape.ts";

/** Visit every descendant element of `root`. */
function eachElement(
  root: XmlElement,
  visit: (element: XmlElement) => void,
): void {
  const all = root.getElementsByTagName("*");
  for (let index = 0; index < all.length; index++) {
    const element = all.item(index);
    if (element) {
      visit(element);
    }
  }
}

const XLINK_NAMESPACE = "http://www.w3.org/1999/xlink";

/**
 * Rewrite known `url(...)` references to their namespaced ids.
 *
 * Accepts unquoted and quoted references (single or double quotes,
 * optional whitespace) and leaves unknown or malformed ones untouched.
 *
 * @param value - Attribute value or stylesheet text to rewrite.
 * @param renamed - Original ids mapped to their namespaced ids.
 * @returns The value with every known reference rewritten.
 */
function rewriteUrl(
  value: string,
  renamed: ReadonlyMap<string, string>,
): string {
  // \1 requires the closing quote to match the opening one, so broken
  // references like url('g) are left untouched.
  return value.replace(
    /url\(\s*(['"]?)#?([^)'"]*)\1\s*\)/g,
    (match, _quote, id: string) =>
      renamed.has(id) ? `url(#${renamed.get(id)})` : match,
  );
}

/** Rewrite space-separated id lists (`aria-*`). */
function rewriteIdRefs(
  value: string,
  renamed: ReadonlyMap<string, string>,
): string {
  return value
    .split(/(\s+)/)
    .map((token) =>
      /^\s+$/.test(token) ? token : (renamed.get(token) ?? token),
    )
    .join("");
}

/** Prefix every inner id with the shape id and rewrite references to them. */
export function namespaceShapeIds(shape: Shape): Shape {
  if (!shape.innerSvg.includes('id="')) {
    return shape;
  }
  const doc = new DOMParser().parseFromString(
    shapeToSvg(shape),
    "image/svg+xml",
  );
  const root = doc.documentElement;
  if (!root) {
    return shape;
  }

  const renamed = new Map<string, string>();
  eachElement(root, (element) => {
    const id = element.getAttribute("id");
    if (id) {
      renamed.set(id, `${shape.id}--${id}`);
    }
  });
  if (renamed.size === 0) {
    return shape;
  }

  eachElement(root, (element) => {
    const ids = element.getAttribute("id");
    if (ids && renamed.has(ids)) {
      element.setAttribute("id", renamed.get(ids) as string);
    }
    if (element.tagName === "style") {
      const text = element.textContent ?? "";
      const rewritten = rewriteUrl(text, renamed);
      if (rewritten !== text) {
        while (element.firstChild) {
          element.removeChild(element.firstChild);
        }
        element.appendChild(doc.createTextNode(rewritten));
      }
    }
    const updates: {
      name: string;
      value: string;
      removeNamespaced?: string;
    }[] = [];
    eachAttribute(element, (attr) => {
      // xlink:href becomes plain href, so the result never carries an
      // unbound namespace prefix.
      if (attr.localName === "href" && attr.namespaceURI === XLINK_NAMESPACE) {
        const ref = attr.value.startsWith("#")
          ? attr.value.slice(1)
          : undefined;
        if (ref !== undefined && renamed.has(ref)) {
          updates.push({
            name: "href",
            value: `#${renamed.get(ref)}`,
            removeNamespaced: attr.name,
          });
        }
        return;
      }
      let value = rewriteUrl(attr.value, renamed);
      if (attr.name === "href" && value.startsWith("#")) {
        const ref = value.slice(1);
        if (renamed.has(ref)) {
          value = `#${renamed.get(ref)}`;
        }
      }
      if (attr.name === "aria-labelledby" || attr.name === "aria-describedby") {
        value = rewriteIdRefs(value, renamed);
      }
      if (value !== attr.value) {
        updates.push({ name: attr.name, value });
      }
    });
    for (const update of updates) {
      if (update.removeNamespaced !== undefined) {
        element.removeAttribute(update.removeNamespaced);
      }
      element.setAttribute(update.name, update.value);
    }
  });

  return {
    ...shape,
    innerSvg: serializeChildNodes(root).replaceAll(
      ' xmlns="http://www.w3.org/2000/svg"',
      "",
    ),
  };
}
