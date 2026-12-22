import { mkdir } from "node:fs/promises";

/** Create `path` recursively; a no-op when it already exists. */
export async function ensureDir(path: string): Promise<void> {
  await mkdir(path, { recursive: true });
}
