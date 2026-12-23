import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { SvgforgeConfig } from "../../config/schema.ts";
import { resolveModes } from "../../config/schema.ts";
import { isRecord } from "../../internal/guards.ts";
import { getMode } from "../../modes/index.ts";
import { runHook } from "../../plugins/runner.ts";
import type { HookContext, PipelineState, Plugin } from "../../plugins/types.ts";
import { writeArtifacts } from "../write.ts";

/** Result of the render stage: written file paths and the fault-log path. */
export interface RenderStageResult {
  readonly files: readonly string[];
  readonly logFile: string | undefined;
}

/** Render all modes, run the sprite:rendered hook, write artifacts and fault log. */
export async function renderStage(params: {
  readonly optimizedState: PipelineState;
  readonly config: SvgforgeConfig;
  readonly context: HookContext;
  readonly activePlugins: readonly Plugin[];
  readonly writeFaultLog: () => Promise<string | undefined>;
}): Promise<RenderStageResult> {
  const { optimizedState, config, context, activePlugins, writeFaultLog } = params;
  const artifacts: Record<string, string> = {};
  const variables = isRecord(config.variables) ? config.variables : {};
  const tmpl = (name: string) =>
    fileURLToPath(new URL(`../../../templates/${name}`, import.meta.url));
  for (const output of resolveModes(config)) {
    const { mode } = output;
    const t = config.templates;
    Object.assign(
      artifacts,
      await getMode(mode).render(optimizedState.shapes, {
        spriteFile: output.sprite,
        spriteTemplate: t?.sprite?.[mode] ?? tmpl(`sprites/${mode}.vto`),
        stylesheetTemplate: t?.stylesheet?.[mode] ?? tmpl("example/stylesheet.css.vto"),
        shell: t?.example?.[mode] ?? tmpl("example.vto"),
        figure: resolve(t?.figure?.[mode] ?? tmpl(`figures/${mode}.vto`)),
        cssFile: output.stylesheet,
        exampleFile: output.example,
        variables,
      }),
    );
  }
  const rendered = await runHook(
    activePlugins,
    "sprite:rendered",
    {
      shapes: optimizedState.shapes,
      artifacts,
    },
    context,
  );
  const files = config.dryRun
    ? Object.keys(rendered.artifacts).map((name) => join(config.dest, name))
    : await writeArtifacts(config.dest, rendered.artifacts);
  const logFile = await writeFaultLog();
  return { files, logFile };
}
