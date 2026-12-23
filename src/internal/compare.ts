/**
 * UTF-16 code-unit order (what `<` and the default `sort()` use), as the
 * comparator `sort` expects. Not locale-aware.
 */
export function compareCodeUnits(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
