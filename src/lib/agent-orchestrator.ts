import {
  AgentId,
  AgentStep,
  ArchitectureArtifact,
  BuildIntent,
  ChatMessage,
  CustomLlmConfig,
  PrdArtifact,
  Project,
  ProjectDetail,
  ProjectVersion,
  ResearchArtifact,
  SeoArtifact,
  VisualEditPin,
  WorkspaceMode,
} from "./types";
import {
  appendChatMessage,
  createProjectVersion,
  getProjectDetail,
  updateProjectMeta,
} from "./db";
import {
  completeChat,
  extractJsonObject,
  parseXmlFileBlocks,
  resolveLlmConfig,
  streamChat,
} from "./llm";
import { THEME_PRESETS } from "./agents";

export type StreamEvent =
  | {
      type: "agent_status";
      agentId: AgentId;
      statusText: string;
      steps: AgentStep[];
    }
  | {
      type: "file_streaming";
      agentId: "alex";
      filePath: string;
      chars: number;
    }
  | {
      type: "message_saved";
      message: ChatMessage;
    }
  | {
      type: "version_created";
      version: ProjectVersion;
      project: Project;
    }
  | {
      type: "project_updated";
      project: Project;
    }
  | {
      type: "error";
      message: string;
      missingKey?: boolean;
    }
  | {
      type: "done";
    };

export interface OrchestrateInput {
  projectId: string;
  prompt: string;
  mode: WorkspaceMode;
  intent: BuildIntent;
  deepResearch?: boolean;
  visualPins?: VisualEditPin[];
  errorContext?: {
    errorMessage: string;
    stack?: string;
  };
  customLlm?: CustomLlmConfig;
  locale?: "zh" | "en";
  signal?: AbortSignal;
}

function detectMentionedAgent(prompt: string): AgentId | null {
  const match = prompt.match(/@(mike|iris|emma|bob|alex|sarah)\b/i);
  if (!match) return null;
  return match[1].toLowerCase() as AgentId;
}

function serializeCurrentFiles(files?: Record<string, string>): string {
  if (!files || Object.keys(files).length === 0) return "(No existing files yet — greenfield project)";
  return Object.entries(files)
    .map(([filePath, code]) => `<file path="${filePath}">\n${code}\n</file>`)
    .join("\n\n");
}

function formatVisualPinsForPrompt(pins?: VisualEditPin[]): string {
  if (!pins || pins.length === 0) return "";
  const lines = pins.map((pin, idx) => {
    const styleEntries = Object.entries(pin.styleChanges || {})
      .map(([k, v]) => `${k}: ${v}`)
      .join(", ");
    return [
      `Draft Slot #${idx + 1}: Target <${pin.tagName}> (${pin.label || pin.selector})`,
      pin.originalText ? `  - Original text: "${pin.originalText.slice(0, 120)}"` : "",
      pin.newText && pin.newText !== pin.originalText
        ? `  - Updated text to apply: "${pin.newText}"`
        : "",
      styleEntries ? `  - Visual style overrides to bake into Tailwind/JSX: { ${styleEntries} }` : "",
      pin.instruction ? `  - User instruction for this element: "${pin.instruction}"` : "",
    ]
      .filter(Boolean)
      .join("\n");
  });

  return `\n\n=== PINNED VISUAL EDITOR DRAFTS (APPLY ALL IN ORDER) ===\n${lines.join("\n\n")}\n`;
}

export async function runMultiAgentTurn(
  input: OrchestrateInput,
  emit: (event: StreamEvent) => void
): Promise<void> {
  const isZh = (input.locale || "zh") === "zh";
  const llmConfig = resolveLlmConfig(input.customLlm);
  if (!llmConfig.apiKey) {
    emit({
      type: "error",
      message: isZh
        ? "尚未配置大模型 API Key。请点击右上角钥匙图标（或在 .env.local 中配置 OPENAI_API_KEY）接入 DeepSeek / OpenRouter / OpenAI。"
        : "No LLM API Key configured yet. Click 'API Settings' in the top bar (or set OPENAI_API_KEY in .env.local) to connect DeepSeek / OpenRouter / OpenAI.",
      missingKey: true,
    });
    return;
  }

  const project = await getProjectDetail(input.projectId);
  if (!project) {
    emit({ type: "error", message: "Project not found." });
    return;
  }

  // Persist user message first
  const userMsg = await appendChatMessage({
    projectId: project.id,
    role: "user",
    content:
      input.prompt.trim() ||
      (input.visualPins?.length
        ? `Apply ${input.visualPins.length} pinned visual edit${input.visualPins.length > 1 ? "s" : ""}`
        : "Update application"),
    visualPins: input.visualPins?.length ? input.visualPins : undefined,
  });
  emit({ type: "message_saved", message: userMsg });

  const mentioned = detectMentionedAgent(input.prompt);
  const existingFiles = project.currentVersion?.files || {};
  const hasExistingApp = Object.keys(existingFiles).length > 0;
  const themeObj =
    THEME_PRESETS.find((t) => t.id === project.theme) || THEME_PRESETS[0];

  const recentHistory = project.messages
    .slice(-6)
    .map((m) => `${m.role === "user" ? "User" : m.agentId?.toUpperCase() || "Agent"}: ${m.content}`)
    .join("\n");

  // 1) Direct @sarah SEO workflow
  if (mentioned === "sarah") {
    await runSarahSeo(project, input.prompt, existingFiles, isZh, llmConfig, emit, input.signal);
    emit({ type: "done" });
    return;
  }

  // 2) Fast Engineer Lane: Engineer mode, @alex, Visual Editor Pins, or Runtime Error Fix
  const isFastEngineerLane =
    input.mode === "engineer" ||
    mentioned === "alex" ||
    Boolean(input.visualPins && input.visualPins.length > 0) ||
    Boolean(input.errorContext);

  if (isFastEngineerLane) {
    await runAlexEngineer({
      project,
      userPrompt: input.prompt,
      existingFiles,
      themeName: `${themeObj.name} (Primary: ${themeObj.primary})`,
      visualPins: input.visualPins,
      errorContext: input.errorContext,
      isZh,
      llmConfig,
      emit,
      signal: input.signal,
    });
    emit({ type: "done" });
    return;
  }

  // 3) Direct single-specialist requests (@iris, @emma, @bob) when user explicitly only asked them
  if (mentioned === "iris") {
    await runIrisResearch(project.id, input.prompt, isZh, llmConfig, emit, input.signal);
    emit({ type: "done" });
    return;
  }

  // 4) Full Team Mode SOP (Mike -> [Iris] -> Emma -> Bob -> [Alex])
  const sopSteps: AgentStep[] = isZh
    ? [
        { id: "m1", label: "解析用户目标与核心交付边界", status: "done" },
        ...(input.deepResearch
          ? [{ id: "m-iris", label: "指派 Iris 执行行业与交互基准调研", status: "done" as const }]
          : []),
        { id: "m2", label: "协同 Emma (产品 PRD) 与 Bob (组件架构设计)", status: "done" },
        ...(input.intent === "build"
          ? [{ id: "m3", label: "指派 Alex 编写并校验多文件可交互 React 应用", status: "done" as const }]
          : [{ id: "m3", label: "在规划模式暂停，等待确认后再编码", status: "done" as const }]),
      ]
    : [
        { id: "m1", label: "Parse user goal & scope deliverables", status: "done" },
        ...(input.deepResearch
          ? [{ id: "m-iris", label: "Dispatch Iris for domain & UX benchmark research", status: "done" as const }]
          : []),
        { id: "m2", label: "Coordinate Emma (PRD) & Bob (Component Architecture)", status: "done" },
        ...(input.intent === "build"
          ? [{ id: "m3", label: "Assign Alex to build & verify live multi-file React app", status: "done" as const }]
          : [{ id: "m3", label: "Pause in Plan mode for user review before coding", status: "done" as const }]),
      ];

  emit({
    type: "agent_status",
    agentId: "mike",
    statusText: isZh
      ? "Mike 正在统筹多智能体团队..."
      : "Mike is coordinating the specialist team...",
    steps: sopSteps.map((s, idx) => ({ ...s, status: idx === 0 ? "running" : "done" })),
  });

  const mikeIntroRaw = await completeChat(
    [
      {
        role: "system",
        content:
          "You are Mike, AI Team Leader on the Atoms multi-agent software team. Write a crisp, energetic 2-sentence kickoff plan explaining how you are splitting the user's request across Emma (PM), Bob (Architect), and Alex (Engineer) (plus Iris if Deep Research is requested). Keep under 55 words, respond in the same language as the user's prompt.",
      },
      {
        role: "user",
        content: `User request: ${input.prompt}\nMode: Team Mode (${input.intent.toUpperCase()})${
          input.deepResearch ? " + Deep Research" : ""
        }\nExisting app present: ${hasExistingApp ? "Yes (iteration)" : "No (0-to-1 build)"}`,
      },
    ],
    llmConfig,
    { temperature: 0.5, maxTokens: 220, signal: input.signal }
  );

  const mikeMsg = await appendChatMessage({
    projectId: project.id,
    role: "agent",
    agentId: "mike",
    content: mikeIntroRaw.trim(),
    steps: sopSteps,
  });
  emit({ type: "message_saved", message: mikeMsg });

  let researchContext = "";
  if (input.deepResearch) {
    researchContext = await runIrisResearch(
      project.id,
      input.prompt,
      isZh,
      llmConfig,
      emit,
      input.signal
    );
  }

  // Stage: Emma (Product Manager)
  let prdArtifact: PrdArtifact | undefined;
  if (mentioned !== "bob") {
    prdArtifact = await runEmmaPrd(
      project,
      input.prompt,
      recentHistory,
      researchContext,
      `${themeObj.name} (${themeObj.primary})`,
      isZh,
      llmConfig,
      emit,
      input.signal
    );
  }

  if (mentioned === "emma") {
    emit({ type: "done" });
    return;
  }

  // Stage: Bob (Architect)
  const archArtifact = await runBobArchitect(
    project,
    input.prompt,
    prdArtifact,
    existingFiles,
    isZh,
    llmConfig,
    emit,
    input.signal
  );

  if (mentioned === "bob" || input.intent === "plan") {
    if (input.intent === "plan") {
      const planNote = await appendChatMessage({
        projectId: project.id,
        role: "agent",
        agentId: "mike",
        content: isZh
          ? "产品需求规格 (PRD) 与系统架构蓝图已就绪！请审阅上方卡片，确认无误后将右下角 **仅规划 → 构建** 切换并发送确认（或输入 `@alex 开始构建`）即可生成代码。"
          : "PRD & Architecture blueprint are ready! Review the cards above—when you're ready to ship code, switch **Plan → Build** and send confirmation (or `@alex build it`).",
      });
      emit({ type: "message_saved", message: planNote });
    }
    emit({ type: "done" });
    return;
  }

  // Stage: Alex (Engineer)
  await runAlexEngineer({
    project,
    userPrompt: input.prompt,
    existingFiles,
    themeName: `${themeObj.name} (Primary: ${themeObj.primary})`,
    prd: prdArtifact,
    architecture: archArtifact,
    isZh,
    llmConfig,
    emit,
    signal: input.signal,
  });

  emit({ type: "done" });
}

async function runIrisResearch(
  projectId: string,
  userPrompt: string,
  isZh: boolean,
  llmConfig: ReturnType<typeof resolveLlmConfig>,
  emit: (e: StreamEvent) => void,
  signal?: AbortSignal
): Promise<string> {
  const steps: AgentStep[] = isZh
    ? [
        { id: "ir1", label: "对标同类产品核心交互体验与用户预期", status: "running" },
        { id: "ir2", label: "提炼可落地的差异化功能亮点", status: "running" },
      ]
    : [
        { id: "ir1", label: "Benchmark top category UX patterns & user expectations", status: "running" },
        { id: "ir2", label: "Synthesize actionable product differentiators", status: "running" },
      ];
  emit({
    type: "agent_status",
    agentId: "iris",
    statusText: isZh
      ? "Iris 正在开展深度产品与交互调研..."
      : "Iris is conducting deep product & UX research...",
    steps,
  });

  const raw = await completeChat(
    [
      {
        role: "system",
        content: `You are Iris, Deep Researcher on the Atoms AI team. Return ONLY valid JSON matching:
{
  "commentary": "1-2 sentence executive takeaway in user's language",
  "topic": "Short research title",
  "insights": ["3 concrete domain/UX insights"],
  "recommendations": ["3 high-impact product design recommendations"]
}`,
      },
      { role: "user", content: userPrompt },
    ],
    llmConfig,
    { temperature: 0.5, maxTokens: 700, signal }
  );

  const parsed = extractJsonObject(raw, {
    commentary: "Completed domain benchmark analysis and identified core UX differentiators.",
    topic: "Product & UX Benchmark Analysis",
    insights: [
      "Users value immediate interactive data over empty onboarding states",
      "Clear visual hierarchy with KPI cards + actionable controls drives retention",
      "Local persistence ensures zero friction across sessions",
    ],
    recommendations: [
      "Pre-populate realistic sample data with 1-click reset/add actions",
      "Use crisp micro-interactions and status badges",
      "Ensure responsive desktop and mobile viewports",
    ],
  });

  const artifact: ResearchArtifact = {
    type: "research",
    topic: parsed.topic,
    insights: parsed.insights,
    recommendations: parsed.recommendations,
  };

  const msg = await appendChatMessage({
    projectId,
    role: "agent",
    agentId: "iris",
    content: parsed.commentary,
    steps: steps.map((s) => ({ ...s, status: "done" })),
    artifact,
  });
  emit({ type: "message_saved", message: msg });

  return `Insights: ${parsed.insights.join("; ")}. Recommendations: ${parsed.recommendations.join("; ")}`;
}

async function runEmmaPrd(
  project: ProjectDetail,
  userPrompt: string,
  recentHistory: string,
  researchContext: string,
  themeHint: string,
  isZh: boolean,
  llmConfig: ReturnType<typeof resolveLlmConfig>,
  emit: (e: StreamEvent) => void,
  signal?: AbortSignal
): Promise<PrdArtifact> {
  const steps: AgentStep[] = isZh
    ? [
        { id: "em1", label: "定义产品核心定位与用户故事", status: "running" },
        { id: "em2", label: "制定视觉主题与交互设计规范", status: "running" },
      ]
    : [
        { id: "em1", label: "Define product positioning & user stories", status: "running" },
        { id: "em2", label: "Establish visual theme & interaction tokens", status: "running" },
      ];
  emit({
    type: "agent_status",
    agentId: "emma",
    statusText: isZh
      ? "Emma 正在撰写结构化产品需求规格 (PRD)..."
      : "Emma is drafting the structured PRD...",
    steps,
  });

  const raw = await completeChat(
    [
      {
        role: "system",
        content: `You are Emma, Product Manager on the Atoms AI team. Turn the user's request into a sharp, buildable web app PRD. Return ONLY valid JSON in the user's language:
{
  "commentary": "1-2 sentence PM summary",
  "appName": "Concise memorable product title",
  "category": "One of: Productivity | Website | Game | E-commerce | Data Analysis | Creative",
  "positioning": "1-sentence value proposition",
  "targetUsers": "Target user persona",
  "coreFeatures": ["4 concrete, genuinely interactive features (no fake backend auth walls)"],
  "designSystem": {
    "vibe": "Aesthetic direction",
    "primaryColor": "#HEX",
    "surfaceStyle": "Card & canvas styling"
  }
}`,
      },
      {
        role: "user",
        content: `User request: ${userPrompt}\nPreferred theme: ${themeHint}\n${
          researchContext ? `Research findings: ${researchContext}\n` : ""
        }Recent context:\n${recentHistory}`,
      },
    ],
    llmConfig,
    { temperature: 0.5, maxTokens: 900, signal }
  );

  const parsed = extractJsonObject(raw, {
    commentary: "Structured the product specification and interactive user journeys.",
    appName: project.title || "Atoms Interactive App",
    category: project.category || "Productivity",
    positioning: userPrompt.slice(0, 120),
    targetUsers: "Modern digital creators & teams",
    coreFeatures: [
      "Interactive primary workspace with rich pre-loaded sample items",
      "Create, filter, update, and delete items with instant UI feedback",
      "Visual metrics summary & responsive mobile/desktop layout",
      "Automatic browser localStorage state persistence",
    ],
    designSystem: {
      vibe: "Clean modern SaaS craft",
      primaryColor: "#3B66F5",
      surfaceStyle: "Crisp rounded cards with subtle 1px borders",
    },
  });

  const artifact: PrdArtifact = {
    type: "prd",
    appName: parsed.appName,
    positioning: parsed.positioning,
    targetUsers: parsed.targetUsers,
    coreFeatures: parsed.coreFeatures,
    designSystem: parsed.designSystem,
  };

  // Auto-enrich untitled or fresh project title & description
  if (
    !project.currentVersion ||
    project.title === "Untitled App" ||
    project.title.startsWith("New ") ||
    project.title.startsWith("新建 ")
  ) {
    const updated = await updateProjectMeta(project.id, {
      title: parsed.appName,
      description: parsed.positioning,
      category: parsed.category || "Website",
      seoTitle: `${parsed.appName} — Built with Atoms`,
      seoDescription: parsed.positioning,
    });
    if (updated) {
      emit({ type: "project_updated", project: updated });
    }
  }

  const msg = await appendChatMessage({
    projectId: project.id,
    role: "agent",
    agentId: "emma",
    content: parsed.commentary,
    steps: steps.map((s) => ({ ...s, status: "done" })),
    artifact,
  });
  emit({ type: "message_saved", message: msg });

  return artifact;
}

async function runBobArchitect(
  project: ProjectDetail,
  userPrompt: string,
  prd: PrdArtifact | undefined,
  existingFiles: Record<string, string>,
  isZh: boolean,
  llmConfig: ReturnType<typeof resolveLlmConfig>,
  emit: (e: StreamEvent) => void,
  signal?: AbortSignal
): Promise<ArchitectureArtifact> {
  const steps: AgentStep[] = isZh
    ? [
        { id: "b1", label: "设计模块化 React 文件树与状态模型", status: "running" },
        { id: "b2", label: "规划本地持久化与组件通信契约", status: "running" },
      ]
    : [
        { id: "b1", label: "Design modular React file tree & state schema", status: "running" },
        { id: "b2", label: "Specify local persistence & component contracts", status: "running" },
      ];
  emit({
    type: "agent_status",
    agentId: "bob",
    statusText: isZh
      ? "Bob 正在设计系统组件架构与目录..."
      : "Bob is designing the component architecture...",
    steps,
  });

  const existingList = Object.keys(existingFiles);
  const raw = await completeChat(
    [
      {
        role: "system",
        content: `You are Bob, Software Architect on the Atoms AI team. Plan a clean, modular 2-to-4 file React + TypeScript + Tailwind application (entry MUST be "src/App.tsx"). Return ONLY valid JSON in the user's language:
{
  "commentary": "1-2 sentence architectural summary",
  "techStack": ["React 19", "TypeScript", "Tailwind CSS", "Lucide Icons", "LocalStorage"],
  "stateStrategy": "How state and localStorage persistence are structured",
  "filePlan": [
    { "path": "src/data/...", "purpose": "Typed models & rich initial data" },
    { "path": "src/components/...", "purpose": "Focused interactive UI component" },
    { "path": "src/App.tsx", "purpose": "Root layout & state orchestration" }
  ]
}`,
      },
      {
        role: "user",
        content: `User goal: ${userPrompt}\nPRD: ${JSON.stringify(prd || {})}\nExisting files: ${
          existingList.length ? existingList.join(", ") : "None"
        }`,
      },
    ],
    llmConfig,
    { temperature: 0.4, maxTokens: 800, signal }
  );

  const parsed = extractJsonObject(raw, {
    commentary: "Designed a modular multi-file React component hierarchy with persistent local state.",
    techStack: ["React 19", "TypeScript", "Tailwind CSS", "Lucide Icons", "LocalStorage"],
    stateStrategy: "Top-level React state in src/App.tsx synchronized with browser LocalStorage.",
    filePlan: [
      { path: "src/components/Header.tsx", purpose: "Navigation bar & key stats summary" },
      { path: "src/App.tsx", purpose: "Main interactive workspace & persistent state controller" },
    ],
  });

  const artifact: ArchitectureArtifact = {
    type: "architecture",
    techStack: parsed.techStack,
    stateStrategy: parsed.stateStrategy,
    filePlan: parsed.filePlan,
  };

  const msg = await appendChatMessage({
    projectId: project.id,
    role: "agent",
    agentId: "bob",
    content: parsed.commentary,
    steps: steps.map((s) => ({ ...s, status: "done" })),
    artifact,
  });
  emit({ type: "message_saved", message: msg });

  return artifact;
}

async function runAlexEngineer(params: {
  project: ProjectDetail;
  userPrompt: string;
  existingFiles: Record<string, string>;
  themeName: string;
  prd?: PrdArtifact;
  architecture?: ArchitectureArtifact;
  visualPins?: VisualEditPin[];
  errorContext?: { errorMessage: string; stack?: string };
  isZh: boolean;
  llmConfig: ReturnType<typeof resolveLlmConfig>;
  emit: (e: StreamEvent) => void;
  signal?: AbortSignal;
}): Promise<void> {
  const {
    project,
    userPrompt,
    existingFiles,
    themeName,
    prd,
    architecture,
    visualPins,
    errorContext,
    isZh,
    llmConfig,
    emit,
    signal,
  } = params;

  const hasExisting = Object.keys(existingFiles).length > 0;
  const activeSteps: AgentStep[] = [
    {
      id: "ax-init",
      label: errorContext
        ? isZh
          ? "诊断运行时错误堆栈并准备修复方案"
          : "Diagnose runtime stack trace & prepare fix"
        : visualPins?.length
        ? isZh
          ? `将 ${visualPins.length} 处可视化暂存修改同步至 JSX 源码`
          : `Apply ${visualPins.length} pinned visual edit(s) to JSX source`
        : hasExisting
        ? isZh
          ? "分析现有代码结构并规划增量更新"
          : "Analyze existing codebase & plan targeted edits"
        : isZh
        ? "初始化多文件 React + Tailwind 应用工程"
        : "Scaffold multi-file React + Tailwind project",
      status: "running",
    },
  ];

  emit({
    type: "agent_status",
    agentId: "alex",
    statusText: errorContext
      ? isZh
        ? "Alex 正在自动修复运行异常..."
        : "Alex is resolving the runtime issue..."
      : isZh
      ? "Alex 正在编写 React + Tailwind 代码..."
      : "Alex is writing React + Tailwind code...",
    steps: activeSteps,
  });

  const systemPrompt = `You are Alex, Senior Full-Stack Frontend Engineer on the Atoms AI team.
You build high-craft, genuinely interactive, production-grade React + TypeScript + Tailwind CSS web applications that run immediately inside our browser sandbox.

STRICT SANDBOX RULES (CRITICAL FOR ZERO ERRORS):
1. Entry file MUST be \`src/App.tsx\` with \`export default function App()\`.
2. Modular files: organize code cleanly into 2 to 4 files (e.g. \`src/data/*.ts\`, \`src/components/*.tsx\`, \`src/App.tsx\`). When editing an existing app, you ONLY need to output the \`<file path="...">\` blocks that changed or were added—unchanged files are preserved automatically.
3. Allowed imports ONLY:
   - \`import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";\`
   - \`import { IconName, ... } from "lucide-react";\` (standard Lucide icons)
   - Relative imports to other files in \`src/\` (e.g. \`import { Card } from "./components/Card";\`)
   - DO NOT import external npm libraries like framer-motion, recharts, axios, radix-ui, orshadcn paths that don't exist in \`src/\`. Build charts/modals/tabs natively with SVG + Tailwind CSS!
4. Rich UX & Data:
   - Pre-populate realistic, engaging sample data so the app looks alive immediately.
   - Make every button, filter, tab, modal, form, or game control genuinely functional.
   - Persist stateful user creations in \`localStorage\` wrapped in \`try/catch\`.
   - Use refined visual craft: crisp typography, balanced padding, rounded-2xl cards, subtle borders, hover states, and responsive mobile + desktop grids.

OUTPUT FORMAT (STRICT XML TAGS, NO OUTER MARKDOWN EXPLANATION NEEDED):
<version_title>Short milestone title (e.g. Version 2: Added Dark Filter & Export)</version_title>
<summary>Friendly 1-3 sentence explanation in the user's language of what you built or updated.</summary>
<highlights>
- Highlight 1
- Highlight 2
- Highlight 3
</highlights>
<file path="src/App.tsx">
// complete valid TypeScript React code for this file (never use "// ... rest of code" placeholders!)
</file>`;

  const userPayloadParts = [
    `User Request: ${userPrompt || "Apply the requested visual/error updates."}`,
    `Active Theme Preset: ${themeName}`,
  ];

  if (prd) {
    userPayloadParts.push(`Emma's PRD:\n${JSON.stringify(prd, null, 2)}`);
  }
  if (architecture) {
    userPayloadParts.push(`Bob's Architecture Plan:\n${JSON.stringify(architecture, null, 2)}`);
  }
  if (visualPins && visualPins.length > 0) {
    userPayloadParts.push(formatVisualPinsForPrompt(visualPins));
  }
  if (errorContext) {
    userPayloadParts.push(
      `=== RUNTIME / COMPILE ERROR TO FIX IMMEDIATELY ===\nError: ${errorContext.errorMessage}\nStack: ${
        errorContext.stack || "N/A"
      }\nInspect the existing files below, fix the root cause (syntax, undefined variable, bad import, or JSX error), and emit the full corrected <file> block(s).`
    );
  }
  userPayloadParts.push(`=== EXISTING PROJECT FILES ===\n${serializeCurrentFiles(existingFiles)}`);

  const seenFiles = new Set<string>();
  let lastEmitTime = 0;

  const rawOutput = await streamChat(
    [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPayloadParts.join("\n\n") },
    ],
    llmConfig,
    (_chunk, fullSoFar) => {
      // Detect any <file path="..."> tags opened so far for real-time UI feedback!
      const tagRegex = /<file\s+path=["']([^"']+)["'][^>]*>/gi;
      let m: RegExpExecArray | null;
      let currentWritingFile: string | null = null;
      while ((m = tagRegex.exec(fullSoFar)) !== null) {
        const p = m[1].trim();
        currentWritingFile = p;
        if (!seenFiles.has(p)) {
          seenFiles.add(p);
          activeSteps[0].status = "done";
          // Mark previous file steps done
          for (const st of activeSteps) st.status = "done";
          activeSteps.push({
            id: `file-${p}`,
            label: isZh
              ? `${existingFiles[p] ? "更新" : "编写"} ${p}`
              : `${existingFiles[p] ? "Updating" : "Writing"} ${p}`,
            status: "running",
            fileTarget: p,
          });
          emit({
            type: "agent_status",
            agentId: "alex",
            statusText: isZh
              ? `Alex 正在编写 ${p}...`
              : `Alex is coding ${p}...`,
            steps: [...activeSteps],
          });
        }
      }

      const now = Date.now();
      if (currentWritingFile && now - lastEmitTime > 350) {
        lastEmitTime = now;
        emit({
          type: "file_streaming",
          agentId: "alex",
          filePath: currentWritingFile,
          chars: fullSoFar.length,
        });
      }
    },
    { temperature: 0.3, maxTokens: 8192, signal }
  );

  const parsed = parseXmlFileBlocks(rawOutput);
  const generatedPaths = Object.keys(parsed.files);

  if (generatedPaths.length === 0) {
    // Model replied conversationally without changing code
    const conversationalMsg = await appendChatMessage({
      projectId: project.id,
      role: "agent",
      agentId: "alex",
      content: rawOutput.replace(/<\/?[a-z_]+>/gi, "").trim() || "Let me know what code changes you'd like me to make!",
      steps: activeSteps.map((s) => ({ ...s, status: "done" })),
    });
    emit({ type: "message_saved", message: conversationalMsg });
    return;
  }

  // Merge onto existing files
  const mergedFiles: Record<string, string> = {
    ...existingFiles,
    ...parsed.files,
  };

  // Ensure src/App.tsx exists
  const entryFile = mergedFiles["src/App.tsx"]
    ? "src/App.tsx"
    : Object.keys(mergedFiles).find((k) => k.endsWith("App.tsx")) || generatedPaths[0];

  const nextVerNum = (project.versions[0]?.versionNumber ?? 0) + 1;
  const cleanTitle = parsed.versionTitle.toLowerCase().startsWith("version")
    ? parsed.versionTitle
    : `Version ${nextVerNum}: ${parsed.versionTitle}`;

  const newVersion = await createProjectVersion({
    projectId: project.id,
    title: cleanTitle,
    summary: parsed.summary,
    files: mergedFiles,
    entryFile,
  });

  // Update project title if still generic
  let latestProject: Project | null = null;
  if (project.title === "Untitled App" && userPrompt.trim()) {
    latestProject = await updateProjectMeta(project.id, {
      title: userPrompt.trim().slice(0, 42),
      description: parsed.summary,
    });
  }
  const refreshedDetail = await getProjectDetail(project.id);
  const projectSnapshot = latestProject || (refreshedDetail as Project);

  const changedFiles = generatedPaths.map((p) => ({
    path: p,
    action: (existingFiles[p] ? "updated" : "created") as "created" | "updated",
    lines: parsed.files[p].split("\n").length,
  }));

  const finalSteps: AgentStep[] = activeSteps.map((s) => ({ ...s, status: "done" }));
  finalSteps.push({
    id: "ax-bundle",
    label: isZh
      ? `编译并热更新至 Version ${newVersion.versionNumber}`
      : `Compiled & hot-reloaded Version ${newVersion.versionNumber}`,
    status: "done",
  });

  const alexMsg = await appendChatMessage({
    projectId: project.id,
    role: "agent",
    agentId: "alex",
    content: parsed.summary,
    steps: finalSteps,
    artifact: {
      type: "code_diff",
      versionNumber: newVersion.versionNumber,
      versionTitle: cleanTitle,
      changedFiles,
      highlights: parsed.highlights,
    },
    versionId: newVersion.id,
    versionNumber: newVersion.versionNumber,
  });

  emit({
    type: "version_created",
    version: newVersion,
    project: projectSnapshot,
  });
  emit({ type: "message_saved", message: alexMsg });
}

async function runSarahSeo(
  project: ProjectDetail,
  userPrompt: string,
  existingFiles: Record<string, string>,
  isZh: boolean,
  llmConfig: ReturnType<typeof resolveLlmConfig>,
  emit: (e: StreamEvent) => void,
  signal?: AbortSignal
): Promise<void> {
  const steps: AgentStep[] = isZh
    ? [
        { id: "sr1", label: "审查应用结构与核心价值主张", status: "running" },
        { id: "sr2", label: "生成高转化 SEO 标题、描述与社交分享卡片", status: "running" },
      ]
    : [
        { id: "sr1", label: "Audit app copy, structure, and conversion hooks", status: "running" },
        { id: "sr2", label: "Generate SEO meta tags & OpenGraph launch card", status: "running" },
      ];
  emit({
    type: "agent_status",
    agentId: "sarah",
    statusText: isZh
      ? "Sarah 正在打磨 SEO 元信息与推广文案..."
      : "Sarah is crafting SEO metadata & launch copy...",
    steps,
  });

  const raw = await completeChat(
    [
      {
        role: "system",
        content: `You are Sarah, SEO & Growth Specialist on the Atoms AI team. Return ONLY valid JSON in the user's language:
{
  "commentary": "1-2 sentence growth recommendation",
  "seoTitle": "High-CTR title under 60 chars",
  "seoDescription": "Compelling meta description under 155 chars",
  "keywords": ["5 targeted search keywords"],
  "ogTagline": "Punchy social share headline"
}`,
      },
      {
        role: "user",
        content: `App Title: ${project.title}\nDescription: ${project.description}\nUser request: ${userPrompt}\nApp entry snippet:\n${(
          existingFiles["src/App.tsx"] || ""
        ).slice(0, 1500)}`,
      },
    ],
    llmConfig,
    { temperature: 0.5, maxTokens: 600, signal }
  );

  const parsed = extractJsonObject(raw, {
    commentary: "Optimized search title, meta description, and social share positioning.",
    seoTitle: `${project.title} — AI-Powered Interactive Web App`,
    seoDescription: project.description || "Experience this interactive web application built on Atoms.",
    keywords: ["AI web app", "SaaS tool", "Atoms builder", "productivity", "interactive"],
    ogTagline: `Launch faster with ${project.title}`,
  });

  const updated = await updateProjectMeta(project.id, {
    seoTitle: parsed.seoTitle,
    seoDescription: parsed.seoDescription,
  });
  if (updated) {
    emit({ type: "project_updated", project: updated });
  }

  const artifact: SeoArtifact = {
    type: "seo",
    seoTitle: parsed.seoTitle,
    seoDescription: parsed.seoDescription,
    keywords: parsed.keywords,
    ogTagline: parsed.ogTagline,
  };

  const msg = await appendChatMessage({
    projectId: project.id,
    role: "agent",
    agentId: "sarah",
    content: parsed.commentary,
    steps: steps.map((s) => ({ ...s, status: "done" })),
    artifact,
  });
  emit({ type: "message_saved", message: msg });
}
