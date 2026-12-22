import type { Attr, Element, Node } from "@xmldom/xmldom";
import { XMLSerializer } from "@xmldom/xmldom";

/** Serialize every child of `node`, in document order. */
export function serializeChildNodes(node: Node): string {
  const serializer = new XMLSerializer();
  const parts: string[] = [];
  const children = node.childNodes;
  for (let index = 0; index < children.length; index++) {
    const child = children[index];
    if (child) {
      parts.push(serializer.serializeToString(child));
    }
  }
  return parts.join("");
}

/** Visit every materialized attribute of `element`, in source order. */
export function eachAttribute(
  element: Element,
  visit: (attr: Attr) => void,
): void {
  const attrs = element.attributes;
  for (let index = 0; index < attrs.length; index++) {
    const attr = attrs.item(index);
    if (attr) {
      visit(attr);
    }
  }
}
