import { writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { ensureDir } from "./fs.ts";

export async function writeArtifacts(
  dest: string,
  artifacts: Readonly<Record<string, string>>,
): Promise<string[]> {
  await ensureDir(dest);
  const files: string[] = [];
  for (const [name, content] of Object.entries(artifacts)) {
    const path = join(dest, name);
    await ensureDir(dirname(path));
    await writeFile(path, content, "utf8");
    files.push(path);
  }
  return files;
}
