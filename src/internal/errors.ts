/** The thrown value as an `Error`, wrapping non-errors. */
export function asError(value: unknown): Error {
  return value instanceof Error ? value : new Error(String(value));
}

/** Message of a thrown value, for error output. */
export function errorMessage(value: unknown): string {
  return value instanceof Error ? value.message : String(value);
}
