import {
  ChatMessage,
  CustomLlmConfig,
  Project,
  RaceArtifact,
  RaceCandidate,
} from "./types";
import {
  appendChatMessage,
  getProjectDetail,
  updateProjectMeta,
} from "./db";
import {
  resolveLlmConfig,
  resolveRaceContenders,
} from "./llm";
import { detectPromptLanguage } from "./agent-orchestrator";
import { isIgnoredEntryBoilerplate } from "./code-validator";
import { generateRaceCandidate } from "./race-generation";

export type RaceStreamEvent =
  | {
      type: "message_saved";
      message: ChatMessage;
    }
  | {
      type: "project_updated";
      project: Project;
    }
  | {
      type: "race_init";
      candidates: RaceCandidate[];
    }
  | {
      type: "race_lane_progress";
      laneId: "A" | "B";
      chars: number;
    }
  | {
      type: "race_lane_done";
      candidate: RaceCandidate;
    }
  | {
      type: "error";
      message: string;
      missingKey?: boolean;
    }
  | {
      type: "done";
    };

export interface RunRaceInput {
  projectId: string;
  prompt: string;
  customLlm?: CustomLlmConfig;
  locale?: "zh" | "en";
  repairContext?: { errorMessage: string; source: string; failedLaneId?: "A" | "B"; sourceMessageId?: string };
  signal?: AbortSignal;
}

export async function runParallelRaceTurn(
  input: RunRaceInput,
  emit: (evt: RaceStreamEvent) => void
): Promise<void> {
  const isZh =
    detectPromptLanguage(input.prompt, undefined, input.locale || "zh") ===
    "zh";
  const baseLlm = resolveLlmConfig(input.customLlm);

  if (!baseLlm.apiKey) {
    emit({
      type: "error",
      message: isZh
        ? "尚未配置大模型 API Key。请点击右上角钥匙图标配置后再开启赛马模式。"
        : "No LLM API Key configured. Click 'API Settings' in the top bar first.",
      missingKey: true,
    });
    return;
  }

  const project = await getProjectDetail(input.projectId);
  if (!project) {
    emit({
      type: "error",
      message: isZh ? "未找到该项目。" : "Project not found.",
    });
    return;
  }

  // 2. Resolve 2 parallel contenders
  const specs = resolveRaceContenders(baseLlm);
  // A failed secondary model should not keep repairing its own broken build.
  // Escalate that lane to the user's configured primary model for repair.
  const failedSpec = specs.find((spec) => spec.laneId === input.repairContext?.failedLaneId);
  if (failedSpec) {
    failedSpec.model = baseLlm.model;
    failedSpec.modelLabel = baseLlm.model;
  }

  const sourceArtifact = project.messages.find((message) => message.id === input.repairContext?.sourceMessageId)?.artifact;
  const preservedCandidate = sourceArtifact?.type === "race_result"
    ? sourceArtifact.candidates.find((candidate) => candidate.laneId !== input.repairContext?.failedLaneId && candidate.status === "ready")
    : undefined;

  const initialCandidates: RaceCandidate[] = specs.map((sp) => preservedCandidate?.laneId === sp.laneId ? preservedCandidate : ({
    laneId: sp.laneId,
    model: sp.model,
    modelLabel: sp.modelLabel,
    styleLabelZh: sp.styleLabelZh,
    styleLabelEn: sp.styleLabelEn,
    status: "streaming",
    charsStreamed: 0,
  }));
  emit({ type: "race_init", candidates: initialCandidates });


  // 1. Save User Prompt
  const userMsg = await appendChatMessage({
    projectId: project.id,
    role: "user",
    content: input.prompt.trim(),
  });
  emit({ type: "message_saved", message: userMsg });

  // Auto-name fresh project cleanly from prompt
  if (
    project.title === "Untitled App" ||
    project.title.startsWith("New ") ||
    project.title.startsWith("新建 ")
  ) {
    const cleanTitle = input.prompt.trim().slice(0, 26);
    const updatedProj = await updateProjectMeta(project.id, {
      title: cleanTitle,
      description: input.prompt.trim().slice(0, 120),
    });
    if (updatedProj) {
      emit({ type: "project_updated", project: updatedProj });
    }
  }

  const kickoffText = preservedCandidate
    ? (isZh
      ? `正在修复赛道 **${input.repairContext?.failedLaneId}**，改用当前配置模型 **${baseLlm.model}**；保留赛道 **${preservedCandidate.laneId}** 的现有方案继续对比。`
      : `Repairing Lane **${input.repairContext?.failedLaneId}** with configured model **${baseLlm.model}**, while preserving Lane **${preservedCandidate.laneId}** for comparison.`)
    : isZh
    ? `🏁 已启动 **赛马模式（Race Mode）**！正在并行调度 **${specs[0].modelLabel}**（${specs[0].styleLabelZh}）与 **${specs[1].modelLabel}**（${specs[1].styleLabelZh}）同步构建两套候选应用，完成后可在右侧同屏交互试玩并择优采纳。`
    : `🏁 **Race Mode** engaged! Running **${specs[0].modelLabel}** (${specs[0].styleLabelEn}) and **${specs[1].modelLabel}** (${specs[1].styleLabelEn}) in parallel—test both live side-by-side and pick your winner.`;

  const mikeMsg = await appendChatMessage({
    projectId: project.id,
    role: "agent",
    agentId: "mike",
    content: kickoffText,
    steps: [
      {
        id: "r1",
        label: isZh
          ? `并发启动赛道 A: ${specs[0].modelLabel} (${specs[0].styleLabelZh})`
          : `Launch Lane A: ${specs[0].modelLabel} (${specs[0].styleLabelEn})`,
        status: "done",
      },
      {
        id: "r2",
        label: isZh
          ? `并发启动赛道 B: ${specs[1].modelLabel} (${specs[1].styleLabelZh})`
          : `Launch Lane B: ${specs[1].modelLabel} (${specs[1].styleLabelEn})`,
        status: "done",
      },
    ],
  });
  emit({ type: "message_saved", message: mikeMsg });


  const existingFiles: Record<string, string> = {};
  for (const [k, v] of Object.entries(project.currentVersion?.files || {})) {
    if (!isIgnoredEntryBoilerplate(k)) existingFiles[k] = v;
  }
  const hasExisting = Object.keys(existingFiles).length > 0;
  const serializedExisting = hasExisting
    ? Object.entries(existingFiles)
        .map(([p, c]) => `<file path="${p}">\n${c}\n</file>`)
        .join("\n\n")
    : "";

  // 3. Execute both model streams 100% in parallel via Promise.all
  const finalCandidates = await Promise.all(
    specs.map(async (spec): Promise<RaceCandidate> => {
      if (preservedCandidate?.laneId === spec.laneId) {
        emit({ type: "race_lane_done", candidate: preservedCandidate });
        return preservedCandidate;
      }
      const t0 = Date.now();
      let lastProgressEmit = 0;

      const systemPrompt = isZh
        ? `你是 Atoms 赛马竞技场中的全栈前端专家 Alex（当前驱动模型：${spec.modelLabel}）。
请根据用户需求与专属视觉方向，构建一个 **100% 完整可交互、零报错的单文件高内聚 React + TypeScript + Tailwind CSS 应用**。

【专属视觉与交互方向】
${spec.styleDirectiveZh}

【强制规范】
1. 所有输出的标签内容（<version_title>、<summary>、<highlights>）以及生成网页上的所有按钮、标题、占位符与预置示例数据 **必须 100% 使用简体中文**！
2. 仅输出一个完整高内聚的 \`<file path="src/App.tsx">\`，包含 \`export default function App()\`。严禁引用未创建的文件或第三方外部库（仅允许 import "react" 与 "lucide-react"）。
3. **严禁空壳占位注释**：绝对禁止写 "// TODO"、"// 实现逻辑" 等未完成代码！所有交互、状态增删筛选、图表或游戏算法必须 100% 完整实现且打开即玩，并用 try/catch 包裹 localStorage 持久化。

4. 交互必须避免无限递归：游戏结束判断不要调用移动/更新函数，状态更新优先使用函数式 setState；移动/计分辅助函数必须写成返回 \`{ board, gained, moved }\` 的纯函数并在 \`moved === true\` 时一次性原子更新 \`board\`、\`score\` 与 \`bestScore\`，严禁手写只接数值的伪 \`setScore\` 包装函数却传入 \`prev => prev + gained\`！
5. 保持代码紧凑，控制在 180 行以内，避免大段示例数据。必须在输出预算内完整闭合代码与标签。

【严格输出格式】
<version_title>${spec.modelLabel}: 简短中文方案标题</version_title>
<summary>1~2句中文说明本方案的设计特色与实现亮点。</summary>
<highlights>
- 中文亮点 1
- 中文亮点 2
</highlights>
<file path="src/App.tsx">
// 完整可运行代码
</file>`
        : `You are Alex on the Atoms Race Arena (powered by ${spec.modelLabel}).
Build a 100% complete, interactive, zero-error single-file React + TypeScript + Tailwind CSS web app in \`src/App.tsx\`.

DESIGN DIRECTION:
${spec.styleDirectiveEn}

STRICT RULES:
1. Write all copy in **English**.
2. Output a single cohesive \`<file path="src/App.tsx">\` with \`export default function App()\`. Only import from \`"react"\` and \`"lucide-react"\`.
3. ZERO STUBS OR TODOS: Every interactive feature, state reducer, or game loop must be 100% working immediately, with localStorage persistence wrapped in try/catch.

4. Avoid recursive game-over checks calling move handlers. Return \`{ board, gained, moved }\` from pure move helpers and update \`board\`, \`score\`, and \`bestScore\` atomically in one functional \`setState\` call when \`moved === true\` (never pass a custom value-only \`setScore\` wrapper to helpers that pass \`prev => prev + gained\`).
5. Keep code compact, under 180 lines, with small sample data. Finish all code and tags within the output budget.

OUTPUT FORMAT:
<version_title>${spec.modelLabel}: Short Title</version_title>
<summary>1-2 sentence English summary of your design & implementation approach.</summary>
<highlights>
- Highlight 1
- Highlight 2
</highlights>
<file path="src/App.tsx">
// complete valid TypeScript React code
</file>`;

      const userPayload = hasExisting
        ? `${
            isZh ? "用户需求" : "User Request"
          }: ${input.prompt}\n\n=== EXISTING PROJECT FILES ===\n${serializedExisting}`
        : `${isZh ? "用户需求" : "User Request"}: ${input.prompt}`;

      const repairPayload = input.repairContext
        ? `\n\nPrevious preview failed: ${input.repairContext.errorMessage}\nFix the root cause instead of hiding exceptions. Game-over checks must not recursively call move handlers. Previous failing src/App.tsx for diagnosis:\n${input.repairContext.source}`
        : "";

      try {
        const signal = AbortSignal.any([
          ...(input.signal ? [input.signal] : []),
          AbortSignal.timeout(240_000),
        ]);
        const parsed = await generateRaceCandidate(
          [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPayload + repairPayload },
          ],
          { ...baseLlm, model: spec.model },
          {
            signal,
            temperature: spec.temperature,
            onProgress: (chars) => {
              const now = Date.now();
              if (now - lastProgressEmit > 320) {
                lastProgressEmit = now;
                emit({ type: "race_lane_progress", laneId: spec.laneId, chars });
              }
            },
          }
        );

        const doneCandidate: RaceCandidate = {
          laneId: spec.laneId,
          model: parsed.actualModel,
          modelLabel: parsed.actualModel,
          styleLabelZh: spec.styleLabelZh,
          styleLabelEn: spec.styleLabelEn,
          status: "ready",
          charsStreamed: parsed.chars,
          durationMs: Date.now() - t0,
          versionTitle: parsed.versionTitle,
          summary: parsed.summary,
          highlights: parsed.highlights,
          files: parsed.files,
        };

        emit({ type: "race_lane_done", candidate: doneCandidate });
        return doneCandidate;
      } catch (err) {
        const failedCandidate: RaceCandidate = {
          laneId: spec.laneId,
          model: spec.model,
          modelLabel: spec.modelLabel,
          styleLabelZh: spec.styleLabelZh,
          styleLabelEn: spec.styleLabelEn,
          status: "error",
          durationMs: Date.now() - t0,
          errorMessage:
            err instanceof Error && err.name === "TimeoutError"
              ? (isZh ? "生成超时，请精简需求后重试。" : "Generation timed out. Try a smaller request.")
              : err instanceof Error ? err.message : "Candidate generation failed",
        };
        emit({ type: "race_lane_done", candidate: failedCandidate });
        return failedCandidate;
      }
    })
  );

  // 4. Persist RaceArtifact message in chat history so candidates survive refreshes!
  const readyCount = finalCandidates.filter((c) => c.status === "ready").length;
  const raceArtifact: RaceArtifact = {
    type: "race_result",
    prompt: input.prompt,
    candidates: finalCandidates,
  };

  const summaryMsg = await appendChatMessage({
    projectId: project.id,
    role: "agent",
    agentId: "alex",
    content: readyCount === 0
      ? (isZh ? "两条赛道均未生成可用方案，请查看错误提示，调整需求或模型配置后重新提交。" : "Neither lane produced a valid build. Check the errors and retry with an updated prompt or model configuration.")
      : isZh
      ? `双模型赛马构建已完成（成功生成 ${readyCount}/2 套方案）！请在右侧同屏试玩两套界面，点击任意方案右上角的 **采纳此方案** 即可将其设为当前正式版本。`
      : `Parallel Race completed (${readyCount}/2 builds ready)! Test both candidates side-by-side on the right and click **Pick Winner** to adopt your favorite version.`,
    artifact: raceArtifact,
  });

  emit({ type: "message_saved", message: summaryMsg });
  emit({ type: "done" });
}
