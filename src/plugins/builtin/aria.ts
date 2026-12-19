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
  return /\b(?:role|aria-[a-z]+)=/.test(tag);
}

function patchTag(tag: string, attrs: string): string {
  return hasAriaIntent(tag) ? tag : tag.replace(/>$/, ` ${attrs}>`);
}

/** Patch only the container (first) `<svg>` tag of a sprite artifact. */
function patchRoot(markup: string): string {
  const match = /<svg\b[^>]*>/.exec(markup);
  if (match === null) {
    return markup;
  }
  const tag = match[0];
  return (
    markup.slice(0, match.index) +
    patchTag(tag, SPRITE_ROOT_ARIA) +
    markup.slice(match.index + tag.length)
  );
}

/** Patch every `<svg>` tag of an example page; all of them are figures. */
function patchFigures(markup: string): string {
  return markup.replaceAll(/<svg\b[^>]*>/g, (tag) =>
    patchTag(tag, FIGURE_ARIA),
  );
}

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
