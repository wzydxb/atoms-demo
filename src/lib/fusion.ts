import type { FusionRecipe, RaceArtifact } from "./types";
import type { LlmMessage } from "./llm";

export class FusionInputError extends Error {}

export function parseFusionRecipe(value: unknown): FusionRecipe {
  if (!value || typeof value !== "object") throw new FusionInputError("请选择融合规则 / Select fusion rules");
  const input = value as Record<string, unknown>;
  const lane = (value: unknown): "A" | "B" => {
    if (value !== "A" && value !== "B") throw new FusionInputError("来源只能是 A 或 B / Source must be A or B");
    return value;
  };
  if (!Array.isArray(input.regions) || input.regions.length > 4) throw new FusionInputError("最多支持 4 条区域规则 / Up to four region rules");
  const regions = input.regions.map((value: unknown) => {
    if (!value || typeof value !== "object") throw new FusionInputError("区域规则无效 / Invalid region rule");
    const region = value as Record<string, unknown>;
    if (typeof region.description !== "string" || !region.description.trim() || region.description.length > 300) throw new FusionInputError("请填写 1–300 字的组件或区域描述 / Describe each region in 1–300 characters");
    return { source: lane(region.source), description: region.description.trim() };
  });
  if (typeof input.instruction !== "string" || input.instruction.length > 1200) throw new FusionInputError("补充说明最多 1200 字 / Instructions: maximum 1200 characters");
  return { layout: lane(input.layout), visual: lane(input.visual), behavior: lane(input.behavior), regions, instruction: input.instruction.trim() };
}

export function buildFusionMessages(race: RaceArtifact, recipe: FusionRecipe, locale: "zh" | "en"): LlmMessage[] {
  const a = race.candidates.find((candidate) => candidate.laneId === "A");
  const b = race.candidates.find((candidate) => candidate.laneId === "B");
  if (!a?.files || !b?.files || a.status !== "ready" || b.status !== "ready" || !Object.keys(a.files).length || !Object.keys(b.files).length) {
    throw new FusionInputError("需要两套已生成的候选方案 / Two generated candidates are required");
  }
  const serialize = (files: Record<string, string>) => Object.entries(files).map(([path, code]) => `<file path=${JSON.stringify(path)}>\n${code}\n</file>`).join("\n");
  const sources = `SOURCE A (${a.modelLabel}):\n${serialize(a.files)}\n\nSOURCE B (${b.modelLabel}):\n${serialize(b.files)}`;
  if (sources.length > 120000) throw new FusionInputError("源方案过大，请缩小方案后融合 / Source candidates exceed the fusion context limit");
  const system = `You are an application synthesis engineer. Produce an independent candidate C by SEMANTICALLY REIMPLEMENTING the selected parts of A and B; never concatenate their source modules or duplicate their state machines.
The recipe below is an explicit contract. Layout means structure and arrangement; visual means palette, typography and surface styling; behavior means interactions, state and business logic. Explicit region/component rules override these general choices only for the named regions. Preserve a coherent complete app and resolve naming/state conflicts. Do not claim a region was reused if it cannot be identified; explain the actual interpretation in the summary.
Keep A and B unchanged. Generate a complete new React/TypeScript/Tailwind app as a self-contained src/App.tsx with export default. Only import react and lucide-react. No TODOs, no missing files or placeholder logic. Avoid recursive move/game-over checks, and return { board, gained, moved } from pure move helpers instead of passing custom value-only setScore wrappers to updater functions. Keep the output compact and finish within 4095 tokens. All user-facing copy and metadata must be ${locale === "zh" ? "Simplified Chinese" : "English"}.
Output exactly this XML format:
<version_title>Fusion C: short title</version_title>
<summary>Explain which requested parts were taken from each source and any limitations.</summary>
<highlights>\n- specific implemented feature\n</highlights>
<file path="src/App.tsx">COMPLETE RUNNABLE CODE</file>`;
  return [
    { role: "system", content: system },
    { role: "user", content: `Original app request:\n${race.prompt}\n\nFUSION RECIPE:\n${JSON.stringify(recipe, null, 2)}\n\n${sources}` },
  ];
}
