import { NextRequest, NextResponse } from "next/server";
import { appendChatMessage, getProjectDetail } from "@/lib/db";
import { resolveLlmConfig } from "@/lib/llm";
import { generateRaceCandidate } from "@/lib/race-generation";
import { buildFusionMessages, FusionInputError, parseFusionRecipe } from "@/lib/fusion";
import type { ChatMessage, FusionArtifact } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 300;
export type FusionStreamEvent = { type: "progress"; chars: number } | { type: "fusion_saved"; message: ChatMessage } | { type: "error"; message: string } | { type: "done" };

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const recipe = parseFusionRecipe(body.recipe);
    const project = await getProjectDetail(id);
    if (!project) return NextResponse.json({ error: "Project not found" }, { status: 404 });
    const source = project.messages.find((message) => message.id === body.sourceMessageId);
    if (source?.artifact?.type !== "race_result") return NextResponse.json({ error: "未找到该项目的赛马来源 / Race source not found in this project" }, { status: 400 });
    const race = source.artifact;
    const locale = body.locale === "en" ? "en" : "zh";
    const messages = buildFusionMessages(race, recipe, locale);
    const config = resolveLlmConfig(body.customLlm);
    if (!config.apiKey) return NextResponse.json({ error: "请先配置大模型 API Key / Configure an LLM API key first" }, { status: 400 });
    const previous = project.messages.find((message) => message.id === body.previousFusionMessageId)?.artifact;
    if (previous?.type === "fusion_result" && previous.sourceMessageId === source.id && typeof body.errorContext === "string" && body.errorContext.trim()) {
      messages.push({ role: "user", content: `Previous C failed during preview: ${body.errorContext.slice(0, 1500)}. Repair the root cause. Previous C source:\n${JSON.stringify(previous.files).slice(0, 40000)}` });
    }
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const emit = (event: FusionStreamEvent) => { try { controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`)); } catch {} };
        try {
          const signal = AbortSignal.any([req.signal, AbortSignal.timeout(240_000)]);
          let lastEmit = 0;
          const generated = await generateRaceCandidate(messages, config, { signal, temperature: 0.3, onProgress: (chars) => {
            if (Date.now() - lastEmit > 300) { lastEmit = Date.now(); emit({ type: "progress", chars }); }
          } });
          signal.throwIfAborted();
          const artifact: FusionArtifact = {
            type: "fusion_result", sourceMessageId: source.id,
            sourceModels: { A: race.candidates.find((candidate) => candidate.laneId === "A")!.model, B: race.candidates.find((candidate) => candidate.laneId === "B")!.model },
            recipe, model: generated.actualModel, files: generated.files, versionTitle: generated.versionTitle,
            summary: generated.summary, highlights: generated.highlights,
          };
          const message = await appendChatMessage({ projectId: id, role: "agent", agentId: "alex", content: locale === "zh"
            ? `🧬 已生成独立的**融合方案 C**草稿：布局来自 ${recipe.layout}，视觉来自 ${recipe.visual}，交互来自 ${recipe.behavior}。A/B 和当前版本未被覆盖，请在融合台试玩后决定是否采纳。`
            : `🧬 Independent **Fusion C** draft saved: layout ${recipe.layout}, visual ${recipe.visual}, behavior ${recipe.behavior}. A/B and the current version are unchanged; preview C before adopting.`, artifact });
          emit({ type: "fusion_saved", message });
          emit({ type: "done" });
        } catch (error) {
          emit({ type: "error", message: error instanceof Error && error.name === "TimeoutError" ? "融合生成超时，请简化规则后重试 / Fusion timed out; simplify the recipe and retry" : error instanceof Error ? error.message : "Fusion failed" });
        } finally { try { controller.close(); } catch {} }
      },
    });
    return new Response(stream, { headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Invalid fusion request" }, { status: error instanceof FusionInputError || error instanceof SyntaxError ? 400 : 500 });
  }
}
