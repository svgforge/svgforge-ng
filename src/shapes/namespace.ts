import type { Element as XmlElement } from "@xmldom/xmldom";
import { DOMParser, XMLSerializer } from "@xmldom/xmldom";
import type { Shape } from "./shape.ts";
import { shapeToSvg } from "./shape.ts";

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

function rewriteUrl(
  value: string,
  renamed: ReadonlyMap<string, string>,
): string {
  return value.replace(/url\(\s*([^)]*?)\s*\)/g, (match, ref: string) => {
    const key = ref.startsWith("#") ? ref.slice(1) : ref;
    return renamed.has(key) ? `url(#${renamed.get(key)})` : match;
  });
}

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
    const attrs = element.attributes;
    const updates: {
      name: string;
      value: string;
      removeNamespaced?: string;
    }[] = [];
    for (let index = 0; index < attrs.length; index++) {
      const attr = attrs.item(index);
      if (!attr) {
        continue;
      }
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
        continue;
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
    }
    for (const update of updates) {
      if (update.removeNamespaced !== undefined) {
        element.removeAttribute(update.removeNamespaced);
      }
      element.setAttribute(update.name, update.value);
    }
  });

  const serializer = new XMLSerializer();
  const parts: string[] = [];
  const children = root.childNodes;
  for (let index = 0; index < children.length; index++) {
    const child = children[index];
    if (child) {
      parts.push(serializer.serializeToString(child));
    }
  }
  return {
    ...shape,
    innerSvg: parts
      .join("")
      .replaceAll(' xmlns="http://www.w3.org/2000/svg"', ""),
  };
}
