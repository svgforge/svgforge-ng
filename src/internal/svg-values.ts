/**
 * Numeric length of an SVG attribute value (`"12"`, `"12.5px"`);
 * `undefined` for other units or malformed values.
 */
export function parseLength(
  value: string | null | undefined,
): number | undefined {
  const match = /^\s*(\d+(?:\.\d+)?)\s*(?:px)?\s*$/.exec(value ?? "");
  return match?.[1] === undefined ? undefined : Number(match[1]);
}

/** A parsed SVG viewBox. */
export interface ViewBox {
  readonly minX: number;
  readonly minY: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Parse a `minX minY width height` viewBox; `undefined` unless it holds four
 * finite numbers with a positive size.
 */
export function readViewBox(
  value: string | null | undefined,
): ViewBox | undefined {
  const parts = (value ?? "")
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isFinite(part))) {
    return undefined;
  }
  const [minX, minY, width, height] = parts;
  if (
    minX === undefined ||
    minY === undefined ||
    width === undefined ||
    height === undefined ||
    width <= 0 ||
    height <= 0
  ) {
    return undefined;
  }
  return { minX, minY, width, height };
}
