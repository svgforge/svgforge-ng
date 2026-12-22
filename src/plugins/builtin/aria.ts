import { startTagEnd } from "../../internal/xml.ts";
import { definePlugin } from "../types.ts";

/**
 * Container ARIA defaults for the generated markup.
 *
 * Sprite roots are decorative containers, and the example figures are
 * previews, so both are hidden from assistive technology. A tag that already
 * carries `role` or `aria-*` is left untouched: that is an explicit
 * accessibility intent from a template override and must not be overridden.
 */

const SPRITE_ROOT_ARIA = 'aria-hidden="true" focusable="false"';
const FIGURE_ARIA = 'aria-hidden="true"';

/** Whether the tag declares its own role/aria attributes. */
function hasAriaIntent(tag: string): boolean {
  return /(?:^|\s)(?:role|aria-[a-z]+)=/.test(tag);
}

/** Insert the ARIA attributes unless the tag declares its own. */
function patchTag(tag: string, attrs: string): string {
  return hasAriaIntent(tag) ? tag : tag.replace(/>$/, ` ${attrs}>`);
}

/**
 * Patches `<svg>` start tags, up to `limit`. The tag end is found
 * quote-aware, so a `>` inside an attribute value does not end it early.
 */
function patchSvgTags(
  markup: string,
  attrs: string,
  limit = Number.POSITIVE_INFINITY,
): string {
  let out = "";
  let rest = markup;
  for (let count = 0; count < limit; count++) {
    const start = rest.indexOf("<svg");
    if (start === -1) {
      break;
    }
    const end = startTagEnd(rest, start);
    if (end === -1) {
      break;
    }
    out += rest.slice(0, start) + patchTag(rest.slice(start, end + 1), attrs);
    rest = rest.slice(end + 1);
  }
  return out + rest;
}

/** Patch only the container (first) `<svg>` tag of a sprite artifact. */
function patchRoot(markup: string): string {
  return patchSvgTags(markup, SPRITE_ROOT_ARIA, 1);
}

/** Patch every `<svg>` tag of an example page; all of them are figures. */
function patchFigures(markup: string): string {
  return patchSvgTags(markup, FIGURE_ARIA);
}

/** Container ARIA defaults for generated markup. */
export const ariaPlugin = definePlugin({
  name: "aria",
  hooks: {
    "sprite:rendered": (state) => {
      const artifacts: Record<string, string> = {};
      for (const [file, content] of Object.entries(state.artifacts)) {
        if (file.endsWith(".svg")) {
          artifacts[file] = patchRoot(content);
        } else if (file.endsWith(".html")) {
          artifacts[file] = patchFigures(content);
        } else {
          artifacts[file] = content;
        }
      }
      return { shapes: state.shapes, artifacts };
    },
  },
});
