// Regenerate `schema/svgforge-config.schema.json` from the zod schema.
// Run with `pnpm schema` (builds first so `dist/` is current).
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { configJsonSchema } from "../dist/config/schema.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const schema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "https://github.com/svgforge/svgforge-ng/schema/svgforge-config.schema.json",
  title: "svgforge-ng config",
  ...configJsonSchema(),
};
const out = join(root, "schema", "svgforge-config.schema.json");
await mkdir(dirname(out), { recursive: true });
await writeFile(out, `${JSON.stringify(schema, null, 2)}\n`);
console.log(`wrote ${out}`);
