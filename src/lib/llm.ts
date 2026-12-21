import { CustomLlmConfig } from "./types";
import { isIgnoredEntryBoilerplate } from "./code-validator";

export interface ResolvedLlmConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
  source: "custom" | "env" | "missing";
}

export function resolveLlmConfig(custom?: CustomLlmConfig): ResolvedLlmConfig {
  const customKey = custom?.apiKey?.trim();
  const envKey = process.env.OPENAI_API_KEY?.trim();

  const apiKey = customKey || envKey || "";
  const rawBase =
    custom?.baseUrl?.trim() ||
    process.env.OPENAI_BASE_URL?.trim() ||
    "https://api.deepseek.com/v1";
  const baseUrl = rawBase.replace(/\/+$/, "");
  let model =
    custom?.model?.trim() ||
    process.env.OPENAI_MODEL?.trim() ||
    "glm-4.5-flash";

  // Automatically upgrade legacy Zhipu 9B flash ID to free-tier glm-4.5-flash (with automatic fallback to glm-4-flash-250414)
  if (baseUrl.includes("bigmodel.cn") && model === "glm-4-flash") {
    model = "glm-4.5-flash";
  }

  return {
    apiKey,
    baseUrl,
    model,
    source: customKey ? "custom" : envKey ? "env" : "missing",
  };
}

/**
 * Uses Zhipu's fast free model (`glm-4-flash-250414`, separate concurrency pool, ~4s latency)
 * for lightweight JSON planning cards (Iris/Emma/Bob/Sarah) when the primary Zhipu model is `glm-4.5*`,
 * reserving the full `glm-4.5-flash` budget and concurrency bucket for Alex's TSX code generation.
 */
export function resolveFastPlannerConfig(
  config: ResolvedLlmConfig
): ResolvedLlmConfig {
  if (
    config.baseUrl.toLowerCase().includes("bigmodel.cn") &&
    /^glm-4\.[5-9]/i.test(config.model)
  ) {
    return {
      ...config,
      model: "glm-4-flash-250414",
    };
  }
  return config;
}

function resolveMaxOutputTokens(
  baseUrl: string,
  model: string,
  requested?: number
): number {
  const want = requested ?? 4095;
  if (
    baseUrl.toLowerCase().includes("bigmodel.cn") &&
    /^glm-4-(flash|air)/i.test(model)
  ) {
    return Math.min(want, 4095);
  }
  return Math.min(want, 8192);
}

export interface RaceContenderSpec {
  laneId: "A" | "B";
  model: string;
  modelLabel: string;
  styleLabelZh: string;
  styleLabelEn: string;
  styleDirectiveZh: string;
  styleDirectiveEn: string;
  temperature: number;
}

/**
 * Resolve two design contenders without overriding the configured primary model.
 * Providers may fall back to the same model; callers must display its actual identity.
 */
export function resolveRaceContenders(
  baseConfig: ResolvedLlmConfig
): [RaceContenderSpec, RaceContenderSpec] {
  const base = baseConfig.baseUrl.toLowerCase();

  if (base.includes("bigmodel.cn")) {
    return [
      {
        laneId: "A",
        model: baseConfig.model,
        modelLabel: baseConfig.model,
        styleLabelZh: "极简清爽现代风",
        styleLabelEn: "Clean Minimalist SaaS",
        styleDirectiveZh:
          "视觉方案 A（极简清爽现代风）：采用明亮纯白与浅灰画布（#F8FAFC）、电光蓝主色调（#3B66F5）、精致大圆角卡片与清晰的信息层级布局。",
        styleDirectiveEn:
          "Design Direction A (Clean Minimalist SaaS): Use a crisp light canvas (#F8FAFC), electric blue accents (#3B66F5), airy rounded-2xl cards, and clean hierarchy.",
        temperature: 0.3,
      },
      {
        laneId: "B",
        model: process.env.OPENAI_RACE_MODEL?.trim() || "glm-4-flash-250414",
        modelLabel: process.env.OPENAI_RACE_MODEL?.trim() || "glm-4-flash-250414",
        styleLabelZh: "高对比 Bento 驾驶舱",
        styleLabelEn: "Vibrant Bento Cockpit",
        styleDirectiveZh:
          "视觉方案 B（高对比 Bento 驾驶舱风）：采用富有视觉冲击力的渐变头部或深浅对比 Bento 网格布局（紫靛/翡翠撞色点缀），突出核心数据仪表与紧凑快捷操作。",
        styleDirectiveEn:
          "Design Direction B (Vibrant Bento Cockpit): Use a bold Bento grid layout with rich indigo/emerald contrast accents, prominent KPI gauges, and tactile controls.",
        temperature: 0.45,
      },
    ];
  }

  if (base.includes("openrouter.ai")) {
    const primaryModel = baseConfig.model || "anthropic/claude-3.7-sonnet";
    const secondaryModel =
      primaryModel.includes("deepseek")
        ? "google/gemini-2.5-flash"
        : "deepseek/deepseek-chat";
    return [
      {
        laneId: "A",
        model: primaryModel,
        modelLabel: primaryModel.split("/").pop() || "Model A",
        styleLabelZh: "极简现代画布",
        styleLabelEn: "Clean Minimalist Studio",
        styleDirectiveZh:
          "视觉方案 A：明亮清爽浅色现代风格，突出留白与优雅排版。",
        styleDirectiveEn:
          "Design Direction A: Clean light studio aesthetic with generous whitespace.",
        temperature: 0.3,
      },
      {
        laneId: "B",
        model: secondaryModel,
        modelLabel: secondaryModel.split("/").pop() || "Model B",
        styleLabelZh: "高对比 Bento 卡片",
        styleLabelEn: "Bold Bento Grid",
        styleDirectiveZh:
          "视觉方案 B：高对比 Bento 模块化网格布局，强化数据可视化与紧凑交互。",
        styleDirectiveEn:
          "Design Direction B: High-contrast Bento modular grid with rich visual widgets.",
        temperature: 0.45,
      },
    ];
  }

  // Generic OpenAI-compatible provider: run parallel architectural & design variants
  return [
    {
      laneId: "A",
      model: baseConfig.model,
      modelLabel: `${baseConfig.model} · Alpha`,
      styleLabelZh: "极简清爽现代风",
      styleLabelEn: "Minimalist Light UI",
      styleDirectiveZh:
        "视觉方案 A（极简清爽现代风）：明亮浅色卡片画布，突出简洁优雅的直觉式交互。",
      styleDirectiveEn:
        "Design Direction A (Minimalist Light UI): Airy light canvas with intuitive minimal controls.",
      temperature: 0.25,
    },
    {
      laneId: "B",
      model: baseConfig.model,
      modelLabel: `${baseConfig.model} · Beta`,
      styleLabelZh: "暗夜赛博驾驶舱",
      styleLabelEn: "Dark Cyber Cockpit",
      styleDirectiveZh:
        "视觉方案 B（暗夜高对比驾驶舱风）：采用深邃暗色系背景（bg-slate-950/900）搭配霓虹蓝紫高亮边框与仪表盘式紧凑网格布局，与方案 A 形成鲜明风格对比。",
      styleDirectiveEn:
        "Design Direction B (Dark Cyber Cockpit): Sleek dark-mode slate-950 surface with glowing indigo/emerald accents and a compact dashboard layout.",
      temperature: 0.55,
    },
  ];
}

export interface LlmMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

function buildExtraBody(baseUrl: string, model: string): Record<string, unknown> {
  if (baseUrl.includes("bigmodel.cn") && /^glm-4\.[5-9]/i.test(model)) {
    return { thinking: { type: "disabled" } };
  }
  return {};
}

export async function completeChat(
  messages: LlmMessage[],
  config: ResolvedLlmConfig,
  options?: { temperature?: number; maxTokens?: number; signal?: AbortSignal }
): Promise<string> {
  if (!config.apiKey) {
    throw new Error(
      "LLM API Key is not configured. Click 'API Settings' in the top bar or set OPENAI_API_KEY in .env.local."
    );
  }

  const endpoint = config.baseUrl.endsWith("/chat/completions")
    ? config.baseUrl
    : `${config.baseUrl}/chat/completions`;

  let res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model: config.model,
      messages,
      temperature: options?.temperature ?? 0.5,
      max_tokens: options?.maxTokens ?? 4095,
      stream: false,
      ...buildExtraBody(config.baseUrl, config.model),
    }),
    signal: options?.signal,
  });

  // Seamless fallback to unlimited free glm-4-flash-250414 if Zhipu Air gift quota ever exhausts
  if (
    !res.ok &&
    config.baseUrl.includes("bigmodel.cn") &&
    config.model !== "glm-4-flash-250414"
  ) {
    res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: "glm-4-flash-250414",
        messages,
        temperature: options?.temperature ?? 0.5,
        max_tokens: options?.maxTokens ?? 4095,
        stream: false,
      }),
      signal: options?.signal,
    });
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`LLM API error (${res.status}): ${errText.slice(0, 280)}`);
  }

  const data = await res.json();
  return data?.choices?.[0]?.message?.content || "";
}

export async function streamChat(
  messages: LlmMessage[],
  config: ResolvedLlmConfig,
  onDelta: (chunk: string, fullSoFar: string) => void,
  options?: { temperature?: number; maxTokens?: number; signal?: AbortSignal; onModelResolved?: (model: string) => void }
): Promise<string> {
  if (!config.apiKey) {
    throw new Error(
      "LLM API Key is not configured. Click 'API Settings' in the top bar or set OPENAI_API_KEY in .env.local."
    );
  }

  const endpoint = config.baseUrl.endsWith("/chat/completions")
    ? config.baseUrl
    : `${config.baseUrl}/chat/completions`;

  let actualModel = config.model;
  let res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model: config.model,
      messages,
      temperature: options?.temperature ?? 0.4,
      max_tokens: resolveMaxOutputTokens(
        config.baseUrl,
        config.model,
        options?.maxTokens
      ),
      stream: true,
      ...buildExtraBody(config.baseUrl, config.model),
    }),
    signal: options?.signal,
  });

  if (
    !res.ok &&
    config.baseUrl.includes("bigmodel.cn") &&
    config.model !== "glm-4-flash-250414" &&
    [400, 403, 404, 429, 500, 502, 503, 504].includes(res.status)
  ) {
    await res.body?.cancel();
    actualModel = "glm-4-flash-250414";
    res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: "glm-4-flash-250414",
        messages,
        temperature: options?.temperature ?? 0.4,
        max_tokens: Math.min(options?.maxTokens ?? 4095, 4095),
        stream: true,
      }),
      signal: options?.signal,
    });
  }

  if (!res.ok || !res.body) {
    const errText = await res.text().catch(() => "");
    throw new Error(`LLM stream error (${res.status}): ${errText.slice(0, 280)}`);
  }

  options?.onModelResolved?.(actualModel);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let fullText = "";

  const consumeLine = (rawLine: string) => {
    const line = rawLine.trim();
    if (!line.startsWith("data:")) return;
    const payload = line.slice(5).trim();
    if (!payload || payload === "[DONE]") return;
    let parsed;
    try { parsed = JSON.parse(payload); } catch { return; }
    if (parsed.error) {
      throw new Error(`LLM stream error: ${String(parsed.error.message || "Provider rejected generation").slice(0, 280)}`);
    }
    const choice = parsed.choices?.[0];
    if (choice?.finish_reason === "length") {
      throw new Error("模型输出达到长度上限，代码未完整生成。请精简需求后重试。");
    }
    if (choice?.finish_reason === "content_filter") {
      throw new Error("模型拒绝生成此内容，请调整需求后重试。");
    }
    const delta = choice?.delta?.content;
    if (typeof delta === "string" && delta.length > 0) {
      fullText += delta;
      onDelta(delta, fullText);
    }
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";
      for (const line of lines) consumeLine(line);
    }
    consumeLine(buffer + decoder.decode());
    if (!fullText.trim()) throw new Error("模型未返回内容，请重试或检查模型配置。");
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }

  return fullText;
}

export function extractJsonObject<T>(raw: string, fallback: T): T {
  try {
    const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const candidate = fenced ? fenced[1].trim() : raw.trim();
    const firstBrace = candidate.indexOf("{");
    const lastBrace = candidate.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(candidate.slice(firstBrace, lastBrace + 1)) as T;
    }
    return JSON.parse(candidate) as T;
  } catch {
    return fallback;
  }
}

export function parseXmlFileBlocks(
  raw: string,
  existingFiles?: Record<string, string>
): {
  summary: string;
  versionTitle: string;
  highlights: string[];
  files: Record<string, string>;
} {
  const files: Record<string, string> = {};
  const fileRegex = /<file\s+path=["']([^"']+)["'][^>]*>([\s\S]*?)<\/file>/gi;
  let match: RegExpExecArray | null;

  while ((match = fileRegex.exec(raw)) !== null) {
    const filePath = match[1].trim().replace(/^\/+/, "");
    if (isIgnoredEntryBoilerplate(filePath)) continue;
    let content = match[2];
    content = content
      .replace(/^\s*```[a-zA-Z]*\n/, "")
      .replace(/\n```\s*$/, "");
    files[filePath] = content.trim() + "\n";
  }

  // Safe fallback if model emitted a single ```tsx code block without <file> tags
  if (Object.keys(files).length === 0) {
    const codeFence = raw.match(
      /```(?:tsx|jsx|typescript|javascript)\s*([\s\S]*?)```/i
    );
    if (codeFence && codeFence[1].includes("export ")) {
      const code = codeFence[1].trim() + "\n";
      const definesApp =
        /(?:function|const|class)\s+App\b/.test(code) ||
        !existingFiles ||
        Object.keys(existingFiles).length === 0;

      if (definesApp) {
        files["src/App.tsx"] = code;
      } else if (existingFiles) {
        // Match component name against existing file basename so we never clobber src/App.tsx!
        const matchedExisting = Object.keys(existingFiles).find((p) => {
          const base = p
            .split("/")
            .pop()
            ?.replace(/\.(tsx|ts|jsx|js)$/, "");
          return (
            base &&
            base !== "App" &&
            new RegExp(`(?:function|const|class)\\s+${base}\\b`).test(code)
          );
        });
        if (matchedExisting) {
          files[matchedExisting] = code;
        }
      }
    }
  }

  const summaryMatch = raw.match(/<summary>([\s\S]*?)<\/summary>/i);
  const titleMatch = raw.match(/<version_title>([\s\S]*?)<\/version_title>/i);
  const highlightsMatch = raw.match(/<highlights>([\s\S]*?)<\/highlights>/i);

  const summary = summaryMatch
    ? summaryMatch[1].trim()
    : "Implemented interactive React components and updated live preview.";
  const versionTitle = titleMatch
    ? titleMatch[1].trim()
    : "Updated Application Build";
  const highlights = highlightsMatch
    ? highlightsMatch[1]
        .split("\n")
        .map((s) => s.replace(/^[-*•\d.)\s]+/, "").trim())
        .filter(Boolean)
        .slice(0, 4)
    : Object.keys(files).map((p) => `Updated ${p}`);

  return { summary, versionTitle, highlights, files };
}
