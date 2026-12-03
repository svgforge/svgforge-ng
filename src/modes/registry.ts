import type { ModeName } from "../config/schema.ts";
import { defsMode } from "./defs.ts";
import { stackMode } from "./stack.ts";
import { symbolMode } from "./symbol.ts";
import type { Mode } from "./types.ts";
import { viewMode } from "./view.ts";

const modes: Record<ModeName, Mode> = {
  defs: defsMode,
  stack: stackMode,
  symbol: symbolMode,
  view: viewMode,
};

export function getMode(name: ModeName): Mode {
  return modes[name];
}
