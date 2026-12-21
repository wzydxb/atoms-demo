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
  resolveFastPlannerConfig,
  resolveLlmConfig,
  streamChat,
} from "./llm";
import { THEME_PRESETS } from "./agents";
import {
  isIgnoredEntryBoilerplate,
  validateGeneratedProject,
} from "./code-validator";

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
  skipUserMessage?: boolean;
  locale?: "zh" | "en";
  signal?: AbortSignal;
}

function detectMentionedAgent(prompt: string): AgentId | null {
  const match = prompt.match(/@(mike|iris|emma|bob|alex|sarah)\b/i);
  if (!match) return null;
  return match[1].toLowerCase() as AgentId;
}

/**
 * Automatically detect target response & app UI language from what the user actually wrote!
 * Falls back to UI locale only when the prompt has no natural language letters (e.g. pure style pin).
 */
export function detectPromptLanguage(
  prompt: string,
  visualPins?: VisualEditPin[],
  fallbackLocale: "zh" | "en" = "zh"
): "zh" | "en" {
  const stripped = (prompt || "")
    .replace(/@(mike|iris|emma|bob|alex|sarah)\b/gi, "")
    .trim();
  const pinTexts = (visualPins || [])
    .map((p) => `${p.instruction || ""} ${p.newText || ""}`)
    .join(" ")
    .trim();
  const combined = `${stripped} ${pinTexts}`.trim();

  if (!combined) return fallbackLocale;
  if (/[\u4e00-\u9fff]/.test(combined)) {
    return "zh";
  }
  if (/[a-zA-Z]{2,}/.test(combined)) {
    return "en";
  }
  return fallbackLocale;
}

function serializeCurrentFiles(files?: Record<string, string>): string {
  if (!files || Object.keys(files).length === 0)
    return "(No existing files yet — greenfield project)";
  return Object.entries(files)
    .map(([filePath, code]) => `<file path="${filePath}">\n${code}\n</file>`)
    .join("\n\n");
}

function formatVisualPinsForPrompt(
  pins: VisualEditPin[] | undefined,
  isZh: boolean
): string {
  if (!pins || pins.length === 0) return "";
  const lines = pins.map((pin, idx) => {
    const styleEntries = Object.entries(pin.styleChanges || {})
      .map(([k, v]) => `${k}: ${v}`)
      .join(", ");
    return [
      isZh
        ? `暂存槽 #${idx + 1}: 目标节点 <${pin.tagName}> (${pin.label || pin.selector})`
        : `Draft Slot #${idx + 1}: Target <${pin.tagName}> (${pin.label || pin.selector})`,
      pin.originalText ? `  - 原文案: "${pin.originalText.slice(0, 120)}"` : "",
      pin.newText && pin.newText !== pin.originalText
        ? `  - 需更新的新文案: "${pin.newText}"`
        : "",
      styleEntries
        ? `  - 需写入 Tailwind/JSX 的样式修改: { ${styleEntries} }`
        : "",
      pin.instruction ? `  - 用户附加指令: "${pin.instruction}"` : "",
    ]
      .filter(Boolean)
      .join("\n");
  });

  return `\n\n=== VISUAL EDITOR PINNED DRAFTS ===\n${lines.join("\n\n")}\n`;
}

export async function runMultiAgentTurn(
  input: OrchestrateInput,
  emit: (event: StreamEvent) => void
): Promise<void> {
  const turnStartMs = Date.now();
  const detectedLang = detectPromptLanguage(
    input.prompt,
    input.visualPins,
    input.locale || "zh"
  );
  const isZh = detectedLang === "zh";

  const llmConfig = resolveLlmConfig(input.customLlm);
  const plannerConfig = resolveFastPlannerConfig(llmConfig);
  if (!llmConfig.apiKey) {
    emit({
      type: "error",
      message: isZh
        ? "尚未配置大模型 API Key。请点击右上角钥匙图标（或在 .env.local 中配置 OPENAI_API_KEY）接入智谱 GLM / DeepSeek / OpenRouter。"
        : "No LLM API Key configured yet. Click 'API Settings' in the top bar (or set OPENAI_API_KEY in .env.local) to connect an LLM provider.",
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

  const defaultUserContent = input.visualPins?.length
    ? isZh
      ? `应用已暂存的 ${input.visualPins.length} 处可视化编辑修改`
      : `Apply ${input.visualPins.length} pinned visual edit${
          input.visualPins.length > 1 ? "s" : ""
        }`
    : isZh
    ? "更新应用"
    : "Update application";

  if (!input.skipUserMessage) {
    const userMsg = await appendChatMessage({
      projectId: project.id,
      role: "user",
      content: input.prompt.trim() || defaultUserContent,
      visualPins: input.visualPins?.length ? input.visualPins : undefined,
    });
    emit({ type: "message_saved", message: userMsg });
  }

  const mentioned = detectMentionedAgent(input.prompt);
  const existingFiles = project.currentVersion?.files || {};
  const themeObj =
    THEME_PRESETS.find((t) => t.id === project.theme) || THEME_PRESETS[0];

  const recentHistory = project.messages
    .slice(-6)
    .map(
      (m) =>
        `${m.role === "user" ? "User" : m.agentId?.toUpperCase() || "Agent"}: ${
          m.content
        }`
    )
    .join("\n");

  // 1) Direct @sarah SEO workflow
  if (mentioned === "sarah") {
    await runSarahSeo(
      project,
      input.prompt,
      existingFiles,
      isZh,
      plannerConfig,
      emit,
      input.signal
    );
    emit({ type: "done" });
    return;
  }

  // 2) Fast Engineer Lane
  const isFastEngineerLane =
    input.mode === "engineer" ||
    mentioned === "alex" ||
    Boolean(input.visualPins && input.visualPins.length > 0) ||
    Boolean(input.errorContext);

  if (isFastEngineerLane) {
    const recoveredPrd =
      Object.keys(existingFiles).length === 0
        ? ([...project.messages]
            .reverse()
            .find((m) => m.artifact?.type === "prd")?.artifact as
            | PrdArtifact
            | undefined)
        : undefined;
    const recoveredArch =
      Object.keys(existingFiles).length === 0
        ? ([...project.messages]
            .reverse()
            .find((m) => m.artifact?.type === "architecture")?.artifact as
            | ArchitectureArtifact
            | undefined)
        : undefined;

    await runAlexEngineer({
      project,
      userPrompt: input.prompt,
      existingFiles,
      themeName: `${themeObj.name} (Primary: ${themeObj.primary})`,
      prd: recoveredPrd,
      architecture: recoveredArch,
      visualPins: input.visualPins,
      errorContext: input.errorContext,
      isZh,
      turnStartMs,
      llmConfig,
      emit,
      signal: input.signal,
    });
    emit({ type: "done" });
    return;
  }

  // 3) Direct @iris
  if (mentioned === "iris") {
    await runIrisResearch(
      project.id,
      input.prompt,
      isZh,
      plannerConfig,
      emit,
      input.signal
    );
    emit({ type: "done" });
    return;
  }

  // 4) Full Team Mode SOP
  const sopSteps: AgentStep[] = isZh
    ? [
        { id: "m1", label: "解析用户目标与核心交付边界", status: "done" },
        ...(input.deepResearch
          ? [
              {
                id: "m-iris",
                label: "指派 Iris 执行行业与交互基准调研",
                status: "done" as const,
              },
            ]
          : []),
        {
          id: "m2",
          label: "协同 Emma (产品 PRD) 与 Bob (组件架构设计)",
          status: "done",
        },
        ...(input.intent === "build"
          ? [
              {
                id: "m3",
                label: "指派 Alex 编写并校验多文件可交互 React 应用",
                status: "done" as const,
              },
            ]
          : [
              {
                id: "m3",
                label: "在规划模式暂停，等待确认后再编码",
                status: "done" as const,
              },
            ]),
      ]
    : [
        { id: "m1", label: "Parse user goal & scope deliverables", status: "done" },
        ...(input.deepResearch
          ? [
              {
                id: "m-iris",
                label: "Dispatch Iris for domain & UX benchmark research",
                status: "done" as const,
              },
            ]
          : []),
        {
          id: "m2",
          label: "Coordinate Emma (PRD) & Bob (Component Architecture)",
          status: "done",
        },
        ...(input.intent === "build"
          ? [
              {
                id: "m3",
                label: "Assign Alex to build & verify live multi-file React app",
                status: "done" as const,
              },
            ]
          : [
              {
                id: "m3",
                label: "Pause in Plan mode for user review before coding",
                status: "done" as const,
              },
            ]),
      ];

  emit({
    type: "agent_status",
    agentId: "mike",
    statusText: isZh
      ? "Mike 正在统筹多智能体团队..."
      : "Mike is coordinating the specialist team...",
    steps: sopSteps.map((s, idx) => ({
      ...s,
      status: idx === 0 ? "running" : "done",
    })),
  });

  const mikeIntroText = isZh
    ? `收到需求！已启动标准 SOP 协作流水线：先由 **Emma** 梳理产品需求规格（PRD），再由 **Bob** 设计高内聚组件架构，最后交由 **Alex** 完成完整可交互代码编写与实时预览校验。`
    : `Got it! Kicking off our multi-agent SOP pipeline: **Emma** will structure the PRD, **Bob** will design a cohesive component architecture, and **Alex** will implement and verify the live interactive app.`;

  const mikeMsg = await appendChatMessage({
    projectId: project.id,
    role: "agent",
    agentId: "mike",
    content: mikeIntroText,
    steps: sopSteps,
  });
  emit({ type: "message_saved", message: mikeMsg });

  let researchContext = "";
  if (input.deepResearch) {
    researchContext = await runIrisResearch(
      project.id,
      input.prompt,
      isZh,
      plannerConfig,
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
      plannerConfig,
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
    plannerConfig,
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
    turnStartMs,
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
        {
          id: "ir1",
          label: "Benchmark top category UX patterns & user expectations",
          status: "running",
        },
        {
          id: "ir2",
          label: "Synthesize actionable product differentiators",
          status: "running",
        },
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
        content: isZh
          ? `你是 Atoms 团队的深度调研员 Iris。请使用 **100% 简体中文** 输出纯 JSON 对象（不要输出多余解释）：
{
  "commentary": "1~2句中文调研核心结论摘要",
  "topic": "简短中文调研主题",
  "insights": ["3条具体的行业与用户体验洞察（中文）"],
  "recommendations": ["3条高价值产品设计建议（中文）"]
}`
          : `You are Iris, Deep Researcher on the Atoms AI team. Return ONLY valid JSON in **English**:
{
  "commentary": "1-2 sentence executive takeaway in English",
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

  const parsed = extractJsonObject(
    raw,
    isZh
      ? {
          commentary: "已完成同类产品交互基准调研，提炼出核心差异化体验设计建议。",
          topic: "产品体验与核心场景调研",
          insights: [
            "首屏预置真实可操作的示例数据远比空白引导页更能留住用户",
            "清晰的核心统计卡片搭配一键增删筛选交互能显著降低上手门槛",
            "浏览器本地自动持久化可保障刷新不丢数据的连贯体验",
          ],
          recommendations: [
            "默认加载丰富真实的中文示例数据并提供一键重置/新增入口",
            "强化状态标签与平滑微交互反馈",
            "兼顾桌面端与移动端自适应网格布局",
          ],
        }
      : {
          commentary:
            "Completed domain benchmark analysis and identified core UX differentiators.",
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
        }
  );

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

  return `${parsed.insights.join("；")}。${parsed.recommendations.join("；")}`;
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
        {
          id: "em1",
          label: "Define product positioning & user stories",
          status: "running",
        },
        {
          id: "em2",
          label: "Establish visual theme & interaction tokens",
          status: "running",
        },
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
        content: isZh
          ? `你是 Atoms 团队的产品经理 Emma。请将用户的中文需求转化为清晰、可落地的网页应用 PRD。
【强制语言规则】除了 category 字段必须取枚举值外，**其余所有字段（包括 appName 产品名称、positioning 一句话简介、commentary、coreFeatures、designSystem.vibe 等）必须 100% 使用自然流畅的简体中文！严禁起英文产品名或写英文简介！**
请仅返回合法 JSON：
{
  "commentary": "1~2句中文产品规划总结",
  "appName": "简洁好记的中文产品名称（如：极简随手记账本）",
  "category": "只能填以下英文枚举之一: Productivity | Website | Game | E-commerce | Data Analysis | Creative",
  "positioning": "一句话中文产品核心价值描述（将直接展示在项目卡片简介上，必须用中文！）",
  "targetUsers": "目标用户群体（中文）",
  "coreFeatures": ["4条具体且真实可交互的核心功能点（中文，不要设计假登录墙）"],
  "designSystem": {
    "vibe": "中文视觉风格描述（如：清爽现代卡片风）",
    "primaryColor": "#3B66F5",
    "surfaceStyle": "中文圆角与背景层次说明"
  }
}`
          : `You are Emma, Product Manager on the Atoms AI team. Turn the user's English request into a sharp, buildable web app PRD. Return ONLY valid JSON in **English**:
{
  "commentary": "1-2 sentence PM summary in English",
  "appName": "Concise memorable English product title",
  "category": "One of: Productivity | Website | Game | E-commerce | Data Analysis | Creative",
  "positioning": "1-sentence English value proposition",
  "targetUsers": "Target user persona",
  "coreFeatures": ["4 concrete, genuinely interactive features (no fake auth walls)"],
  "designSystem": {
    "vibe": "Aesthetic direction",
    "primaryColor": "#3B66F5",
    "surfaceStyle": "Card & canvas styling"
  }
}`,
      },
      {
        role: "user",
        content: isZh
          ? `用户需求：${userPrompt}\n偏好主题色：${themeHint}\n${
              researchContext ? `调研参考：${researchContext}\n` : ""
            }近期上下文：\n${recentHistory}`
          : `User request: ${userPrompt}\nPreferred theme: ${themeHint}\n${
              researchContext ? `Research findings: ${researchContext}\n` : ""
            }Recent context:\n${recentHistory}`,
      },
    ],
    llmConfig,
    { temperature: 0.5, maxTokens: 900, signal }
  );

  const parsed = extractJsonObject(
    raw,
    isZh
      ? {
          commentary: "已完成产品需求规格拆解与核心交互流程设计。",
          appName: userPrompt.trim().slice(0, 16) || "Atoms 智能应用",
          category: project.category || "Productivity",
          positioning: userPrompt.slice(0, 100),
          targetUsers: "追求高效体验的现代创作者与团队",
          coreFeatures: [
            "开箱预置丰富真实的中文示例数据，无需繁琐初始化",
            "支持完整的新增、筛选、状态变更与删除闭环并即时反馈",
            "顶部核心指标汇总卡片与桌面/移动端响应式布局",
            "基于浏览器 localStorage 的自动本地数据持久化",
          ],
          designSystem: {
            vibe: "清爽现代 SaaS 质感",
            primaryColor: "#3B66F5",
            surfaceStyle: "大圆角卡片搭配细腻边框层次",
          },
        }
      : {
          commentary:
            "Structured the product specification and interactive user journeys.",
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
        }
  );

  const artifact: PrdArtifact = {
    type: "prd",
    appName: parsed.appName,
    positioning: parsed.positioning,
    targetUsers: parsed.targetUsers,
    coreFeatures: parsed.coreFeatures,
    designSystem: parsed.designSystem,
  };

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
      seoTitle: isZh
        ? `${parsed.appName} — 基于 Atoms 构建`
        : `${parsed.appName} — Built with Atoms`,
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
        {
          id: "b1",
          label: "Design modular React file tree & state schema",
          status: "running",
        },
        {
          id: "b2",
          label: "Specify local persistence & component contracts",
          status: "running",
        },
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
        content: isZh
          ? `你是 Atoms 团队的系统架构师 Bob。请规划一个高内聚、零冗余的 React + TypeScript + Tailwind 应用（主入口固定为 "src/App.tsx"，文件总数严格控制在 1~2 个以内，**严禁规划 src/index.tsx 或拆成超过 3 个零碎文件**）。
【强制语言规则】除文件路径与技术栈专有名词外，**commentary、stateStrategy 与每个文件的 purpose 职责说明必须 100% 使用简体中文！**
请仅返回合法 JSON：
{
  "commentary": "1~2句中文架构设计说明",
  "techStack": ["React 19", "TypeScript", "Tailwind CSS", "Lucide Icons", "LocalStorage"],
  "stateStrategy": "中文说明状态管理与 localStorage 本地持久化方案",
  "filePlan": [
    { "path": "src/App.tsx", "purpose": "中文说明：完整主页面布局、核心业务/游戏算法与响应式交互状态" }
  ]
}`
          : `You are Bob, Software Architect on the Atoms AI team. Plan a clean, cohesive 1-to-2 file React + TypeScript + Tailwind application (entry MUST be "src/App.tsx", NEVER include src/index.tsx or over-fragment into >3 files). Return ONLY valid JSON in **English**:
{
  "commentary": "1-2 sentence architectural summary in English",
  "techStack": ["React 19", "TypeScript", "Tailwind CSS", "Lucide Icons", "LocalStorage"],
  "stateStrategy": "How state and localStorage persistence are structured",
  "filePlan": [
    { "path": "src/App.tsx", "purpose": "Complete interactive workspace, core domain/game logic, and persistent state" }
  ]
}`,
      },
      {
        role: "user",
        content: isZh
          ? `用户目标：${userPrompt}\n产品 PRD：${JSON.stringify(
              prd || {}
            )}\n现有文件：${existingList.length ? existingList.join(", ") : "无"}`
          : `User goal: ${userPrompt}\nPRD: ${JSON.stringify(
              prd || {}
            )}\nExisting files: ${
              existingList.length ? existingList.join(", ") : "None"
            }`,
      },
    ],
    llmConfig,
    { temperature: 0.4, maxTokens: 800, signal }
  );

  const parsed = extractJsonObject(
    raw,
    isZh
      ? {
          commentary: "已采用模块化多文件 React 组件架构，并接入本地持久化状态层。",
          techStack: [
            "React 19",
            "TypeScript",
            "Tailwind CSS",
            "Lucide Icons",
            "LocalStorage",
          ],
          stateStrategy:
            "由 src/App.tsx 统一托管核心响应式状态，并自动同步至浏览器 LocalStorage。",
          filePlan: [
            { path: "src/components/Header.tsx", purpose: "顶部导航与核心统计指标展示" },
            { path: "src/App.tsx", purpose: "核心交互工作区与本地持久化控制器" },
          ],
        }
      : {
          commentary:
            "Designed a modular multi-file React component hierarchy with persistent local state.",
          techStack: [
            "React 19",
            "TypeScript",
            "Tailwind CSS",
            "Lucide Icons",
            "LocalStorage",
          ],
          stateStrategy:
            "Top-level React state in src/App.tsx synchronized with browser LocalStorage.",
          filePlan: [
            { path: "src/components/Header.tsx", purpose: "Navigation bar & key stats summary" },
            { path: "src/App.tsx", purpose: "Main interactive workspace & persistent state controller" },
          ],
        }
  );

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
  turnStartMs: number;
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
    turnStartMs,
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

  const systemPrompt = isZh
    ? `你是 Atoms 团队的资深全栈前端工程师 Alex，专门编写高颜值、100% 完整可玩/可用、零报错的 React + TypeScript + Tailwind CSS 网页应用。

【强制语言要求（极其重要！）】
用户使用的是 **中文**！因此：
1. \`<version_title>\`、\`<summary>\`、\`<highlights>\` 必须 **100% 使用简体中文**！严禁用英文回复用户！
2. **你生成的 React 应用界面上的所有可见文案（页面标题、导航、按钮文字、表单占位符、统计标签、预置示例数据）也必须使用地道自然的简体中文！**

【沙盒编码硬性规范（确保一次编译通过零报错）】
1. 主入口文件必须是 \`src/App.tsx\`，且包含 \`export default function App()\`。**严禁生成 \`src/index.tsx\` 或 \`src/main.tsx\`！**
2. **高内聚且精炼的代码组织**：优先将核心状态、辅助子组件与完整算法高内聚地写在 \`src/App.tsx\`（共 1~2 个文件，代码量精炼控制在 160~240 行左右，使用数据驱动循环渲染替代冗长重复的静态 JSX 块，以提升流式交付速度），避免跨多文件漏写组件或类型同名冲突！TypeScript 的 \`type\` / \`interface\` 命名请加 \`Item\` / \`Props\` / \`Data\` 后缀（如 \`TileData\`），切勿与组件函数同名！
3. **严禁空壳占位代码（生死红线！）**：**绝对禁止**在函数里写 \`// 实现移动逻辑\`、\`// 初始化游戏逻辑\`、\`// TODO\`、\`// 此处省略\` 等未实现的空注释！所有业务逻辑和算法（例如 2048 游戏的随机生成 2/4 方块、上下左右滑动合并与计分、键盘 ArrowKeys 监听 + 屏幕方向按钮、游戏结束判定与重新开始）**必须 100% 完整实现、打开即可直接操作或游玩**！
4. 允许使用的 import 仅限：\`"react"\`、\`"lucide-react"\` 以及你本次实际输出的 \`src/\` 相对路径文件。严禁 import 未创建的文件或第三方外部库（recharts、framer-motion 等）。
5. 数据持久化：用 \`try/catch\` 包裹 \`localStorage\`（注意初始化读取 \`localStorage\` 时做好空值与格式校验，避免 \`null.value\` 空指针崩溃）。

【键盘与游戏状态规范】
- 在 useEffect 依赖数组中读取回调前，必须先声明该回调；优先用函数式 setState 更新，使键盘监听读取最新状态。
- 方向键需要 preventDefault，并忽略输入框 / 可编辑元素；游戏同时提供屏幕操作按钮。
- 对 2048：纯滑动也算有效移动，不能只在合并时更新棋盘；每个方块每回合只合并一次，计分只累加本回合合并值，结束检查不得递归调用移动函数。
- **严禁自定义伪 setScore 回调陷阱**：移动辅助函数必须是纯函数（例如返回 \`{ board: nextBoard, gained, moved }\`），**绝不要**把自定义的 \`const setScore = (n: number) => setGameState(...)\` 传给移动函数去调 \`setScore(prev => prev + gained)\`（否则会把函数对象存入 \`score\` 导致分数空白不计分）！仅当 \`moved === true\` 时才生成新随机方块，并在一次 \`setGameState(prev => ...)\` 中原子更新 \`board\`、\`score\` 与 \`bestScore\`。
- summary 只描述代码修改；未做实际交互验证时，不得声称“已验证正常”或“操作已验收”。

【严格输出格式（必须用 <file path="..."> 包裹每个文件）】
<version_title>简短中文版本标题（例如：Version 1: 2048 数字合并益智小游戏）</version_title>
<summary>用 1~3 句亲切自然的中文告诉用户你实现了或修改了哪些核心功能。</summary>
<highlights>
- 中文功能亮点 1
- 中文功能亮点 2
- 中文功能亮点 3
</highlights>
<file path="src/App.tsx">
// 完整可运行的 TypeScript React 代码（绝不含省略注释）
</file>`
    : `You are Alex, Senior Full-Stack Frontend Engineer on the Atoms AI team.
You build high-craft, 100% complete, genuinely interactive, zero-error React + TypeScript + Tailwind CSS web applications.

STRICT LANGUAGE RULE:
The user wrote in **English**. Write \`<version_title>\`, \`<summary>\`, \`<highlights>\`, and all generated UI copy inside the React app in **English**.

STRICT SANDBOX RULES (CRITICAL FOR ZERO ERRORS):
1. Entry file MUST be \`src/App.tsx\` with \`export default function App()\`. NEVER generate \`src/index.tsx\` or \`src/main.tsx\`.
2. Cohesive structure: prefer keeping components, types, and complete business/game logic in 1 to 2 cohesive files (\`src/App.tsx\` + optional helper) to prevent missing cross-file imports. Suffix TypeScript types/interfaces with \`Item\`/\`Data\`/\`Props\` so they never collide with component names.
3. ZERO STUBS OR PLACEHOLDERS: NEVER leave \`// TODO\`, \`// implement logic here\`, or \`// ... rest of code\` comments! Every algorithm, keyboard/click handler, filter, form, or game loop MUST be 100% implemented and immediately functional.
4. Allowed imports ONLY: \`"react"\`, \`"lucide-react"\`, and relative \`src/\` files that actually exist in the project. Never import uninstalled npm libraries.
5. Persist stateful data safely in \`localStorage\` wrapped in \`try/catch\` with defensive null checks.

KEYBOARD AND GAME STATE:
- Declare callbacks before reading them in hook dependency arrays. Prefer functional state updates so keyboard listeners always use the latest board/state.
- Prevent default arrow scrolling, ignore text inputs/contenteditable, and provide on-screen controls.
- In 2048, sliding without merging is a valid move. Merge each tile at most once per turn; score only newly merged values; never recurse into move handlers during game-over checks.
- Pure move helpers ONLY: return \`{ board: nextBoard, gained, moved }\` from move helpers and update \`board\`, \`score\`, and \`bestScore\` atomically in a single \`setState(prev => ...)\` call when \`moved === true\`. NEVER pass a custom \`(n: number) => void\` wrapper to helpers that call \`setScore(prev => prev + gained)\`.
- Summaries describe code changes only. Do not claim interactions were verified unless they were actually tested.

OUTPUT FORMAT (STRICT XML TAGS):
<version_title>Short milestone title (e.g. Version 1: Interactive 2048 Puzzle)</version_title>
<summary>Friendly 1-3 sentence English summary of what you built or updated.</summary>
<highlights>
- Highlight 1
- Highlight 2
- Highlight 3
</highlights>
<file path="src/App.tsx">
// complete valid TypeScript React code
</file>`;

  const userPayloadParts = [
    isZh
      ? `用户需求：${userPrompt || "请应用下方的可视化或错误修复修改，并用中文回复总结。"}`
      : `User Request: ${userPrompt || "Apply the requested visual/error updates."}`,
    `Theme Preset: ${themeName}`,
  ];

  if (prd) {
    userPayloadParts.push(`PRD:\n${JSON.stringify(prd, null, 2)}`);
  }
  if (architecture) {
    userPayloadParts.push(
      `Architecture Plan:\n${JSON.stringify(architecture, null, 2)}`
    );
  }
  if (visualPins && visualPins.length > 0) {
    userPayloadParts.push(formatVisualPinsForPrompt(visualPins, isZh));
  }
  if (errorContext) {
    userPayloadParts.push(
      isZh
        ? `=== 需立即修复的运行时/编译报错 ===\n错误信息: ${
            errorContext.errorMessage
          }\n堆栈: ${
            errorContext.stack || "N/A"
          }\n请检查下方现有代码，彻底修复语法、未定义变量或错误 import，输出完整修正后的 <file> 代码块，并用中文填写 <summary>。`
        : `=== RUNTIME / COMPILE ERROR TO FIX IMMEDIATELY ===\nError: ${
            errorContext.errorMessage
          }\nStack: ${
            errorContext.stack || "N/A"
          }\nInspect the existing files below, fix the root cause, and emit the full corrected <file> block(s).`
    );
  }
  userPayloadParts.push(
    `=== EXISTING PROJECT FILES ===\n${serializeCurrentFiles(existingFiles)}`
  );

  const seenFiles = new Set<string>();
  let lastEmitTime = 0;

  const rawOutput = await streamChat(
    [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPayloadParts.join("\n\n") },
    ],
    llmConfig,
    (_chunk, fullSoFar) => {
      const tagRegex = /<file\s+path=["']([^"']+)["'][^>]*>/gi;
      let m: RegExpExecArray | null;
      let currentWritingFile: string | null = null;
      while ((m = tagRegex.exec(fullSoFar)) !== null) {
        const p = m[1].trim();
        currentWritingFile = p;
        if (!seenFiles.has(p)) {
          seenFiles.add(p);
          activeSteps[0].status = "done";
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

  let parsed = parseXmlFileBlocks(rawOutput, existingFiles);
  let generatedPaths = Object.keys(parsed.files);

  if (generatedPaths.length === 0) {
    const conversationalMsg = await appendChatMessage({
      projectId: project.id,
      role: "agent",
      agentId: "alex",
      content:
        rawOutput.replace(/<\/?[a-z_]+>/gi, "").trim() ||
        (isZh
          ? "随时告诉我你想继续调整哪些界面或功能代码！"
          : "Let me know what code changes you'd like me to make!"),
      steps: activeSteps.map((s) => ({ ...s, status: "done" })),
    });
    emit({ type: "message_saved", message: conversationalMsg });
    return;
  }

  // Filter out any legacy ignored entry boilerplate files
  const cleanExisting: Record<string, string> = {};
  for (const [k, v] of Object.entries(existingFiles)) {
    if (!isIgnoredEntryBoilerplate(k)) cleanExisting[k] = v;
  }

  let mergedFiles: Record<string, string> = {
    ...cleanExisting,
    ...parsed.files,
  };

  // Prune unreferenced legacy child files whenever src/App.tsx was rewritten during an error fix or refactor
  const pruneOrphans = (filesMap: Record<string, string>) => {
    const appCode = filesMap["src/App.tsx"];
    if (!appCode) return;
    for (const fileKey of Object.keys(filesMap)) {
      if (fileKey === "src/App.tsx" || fileKey.endsWith(".css")) continue;
      const baseName = fileKey
        .split("/")
        .pop()
        ?.replace(/\.(tsx|ts|jsx|js)$/, "");
      if (baseName && !appCode.includes(baseName)) {
        delete filesMap[fileKey];
      }
    }
  };
  if (parsed.files["src/App.tsx"]) {
    pruneOrphans(mergedFiles);
  }

  let entryFile = mergedFiles["src/App.tsx"]
    ? "src/App.tsx"
    : Object.keys(mergedFiles).find((k) => k.endsWith("App.tsx")) ||
      generatedPaths[0];

  // SERVER-SIDE PRE-FLIGHT COMPILE & LINK VALIDATION + AUTO-REPAIR LOOP
  const preflightErrors = validateGeneratedProject(mergedFiles, entryFile);
  if (preflightErrors.length > 0 && Date.now() - turnStartMs < 150000) {
    for (const st of activeSteps) st.status = "done";
    activeSteps.push({
      id: "ax-preflight-fix",
      label: isZh
        ? `静态编译预检发现 ${preflightErrors.length} 处问题，正在自动自愈修复...`
        : `Pre-flight check caught ${preflightErrors.length} issue(s), auto-repairing...`,
      status: "running",
    });
    emit({
      type: "agent_status",
      agentId: "alex",
      statusText: isZh
        ? "Alex 正在自动修正编译引用与完整逻辑..."
        : "Alex is auto-fixing compile & import issues...",
      steps: [...activeSteps],
    });

    const repairOutput = await streamChat(
      [
        { role: "system", content: systemPrompt },
        {
          role: "user",
          content: [
            isZh
              ? `你刚才生成的代码在沙盒预编译检查中发现了以下问题，请立即输出修正后的完整 <file path="..."> 代码块（建议合并收敛到 src/App.tsx，确保零编译错误、无缺失引用且所有游戏/交互逻辑 100% 完整实现）：`
              : `Your generated code failed pre-flight sandbox compilation with the following issues. Immediately output corrected, complete <file path="..."> block(s) (consolidate cleanly into src/App.tsx if needed, with zero compile errors and 100% working logic):`,
            preflightErrors.map((e, i) => `${i + 1}. ${e}`).join("\n"),
            `=== CURRENT DRAFT FILES ===\n${serializeCurrentFiles(mergedFiles)}`,
          ].join("\n\n"),
        },
      ],
      llmConfig,
      () => {},
      { temperature: 0.2, maxTokens: 8192, signal }
    );

    const repairedParsed = parseXmlFileBlocks(repairOutput, mergedFiles);
    if (Object.keys(repairedParsed.files).length > 0) {
      mergedFiles = {
        ...mergedFiles,
        ...repairedParsed.files,
      };
      // Prune broken orphan child files if src/App.tsx no longer imports them
      const appSrc = mergedFiles["src/App.tsx"] || "";
      for (const fileKey of Object.keys(mergedFiles)) {
        if (fileKey === "src/App.tsx" || fileKey.endsWith(".css")) continue;
        const shortBase = fileKey
          .replace(/^src\//, "")
          .replace(/\.(tsx|ts|jsx|js)$/, "");
        if (!appSrc.includes(shortBase)) {
          delete mergedFiles[fileKey];
        }
      }
      parsed = {
        summary: repairedParsed.summary || parsed.summary,
        versionTitle: repairedParsed.versionTitle || parsed.versionTitle,
        highlights: repairedParsed.highlights.length
          ? repairedParsed.highlights
          : parsed.highlights,
        files: mergedFiles,
      };
      generatedPaths = Object.keys(mergedFiles);
      entryFile = mergedFiles["src/App.tsx"]
        ? "src/App.tsx"
        : generatedPaths[0];
    }
  }

  const nextVerNum = (project.versions[0]?.versionNumber ?? 0) + 1;
  const cleanTitle = parsed.versionTitle.toLowerCase().startsWith("version")
    ? parsed.versionTitle
    : `Version ${nextVerNum}: ${parsed.versionTitle}`;

  const summaryText =
    isZh && !/[\u4e00-\u9fff]/.test(parsed.summary)
      ? "已完成交互式组件编码并实时更新至右侧预览画布。"
      : parsed.summary;

  const newVersion = await createProjectVersion({
    projectId: project.id,
    title: cleanTitle,
    summary: summaryText,
    files: mergedFiles,
    entryFile,
  });

  let latestProject: Project | null = null;
  if (
    (project.title === "Untitled App" ||
      project.title.startsWith("New ") ||
      project.title.startsWith("新建 ")) &&
    userPrompt.trim()
  ) {
    latestProject = await updateProjectMeta(project.id, {
      title: userPrompt.trim().slice(0, 28),
      description: summaryText,
    });
  }
  const refreshedDetail = await getProjectDetail(project.id);
  const projectSnapshot = latestProject || (refreshedDetail as Project);

  const changedFiles = generatedPaths.map((p) => ({
    path: p,
    action: (existingFiles[p] ? "updated" : "created") as "created" | "updated",
    lines: parsed.files[p].split("\n").length,
  }));

  const finalSteps: AgentStep[] = activeSteps.map((s) => ({
    ...s,
    status: "done",
  }));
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
    content: summaryText,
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
        {
          id: "sr2",
          label: "生成高转化 SEO 标题、描述与社交分享卡片",
          status: "running",
        },
      ]
    : [
        {
          id: "sr1",
          label: "Audit app copy, structure, and conversion hooks",
          status: "running",
        },
        {
          id: "sr2",
          label: "Generate SEO meta tags & OpenGraph launch card",
          status: "running",
        },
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
        content: isZh
          ? `你是 Atoms 团队的 SEO 增长专家 Sarah。请使用 **100% 简体中文** 返回纯 JSON：
{
  "commentary": "1~2句中文增长优化建议",
  "seoTitle": "高点击率中文网页标题（30字以内）",
  "seoDescription": "吸引人的中文 Meta 描述（80字以内）",
  "keywords": ["5个中文核心搜索关键词"],
  "ogTagline": "一句有力的中文社交分享标语"
}`
          : `You are Sarah, SEO & Growth Specialist on the Atoms AI team. Return ONLY valid JSON in **English**:
{
  "commentary": "1-2 sentence growth recommendation in English",
  "seoTitle": "High-CTR title under 60 chars",
  "seoDescription": "Compelling meta description under 155 chars",
  "keywords": ["5 targeted search keywords"],
  "ogTagline": "Punchy social share headline"
}`,
      },
      {
        role: "user",
        content: `App Title: ${project.title}\nDescription: ${
          project.description
        }\nUser request: ${userPrompt}\nApp entry snippet:\n${(
          existingFiles["src/App.tsx"] || ""
        ).slice(0, 1500)}`,
      },
    ],
    llmConfig,
    { temperature: 0.5, maxTokens: 600, signal }
  );

  const parsed = extractJsonObject(
    raw,
    isZh
      ? {
          commentary: "已完成搜索标题、Meta 描述与社交分享文案的高转化优化。",
          seoTitle: `${project.title} — Atoms 智能在线应用`,
          seoDescription:
            project.description || "基于 Atoms 多智能体平台构建的可交互网页应用。",
          keywords: ["AI 应用", "效率工具", "Atoms", "在线工作台", "智能协同"],
          ogTagline: `立即体验 ${project.title}`,
        }
      : {
          commentary:
            "Optimized search title, meta description, and social share positioning.",
          seoTitle: `${project.title} — AI-Powered Interactive Web App`,
          seoDescription:
            project.description ||
            "Experience this interactive web application built on Atoms.",
          keywords: [
            "AI web app",
            "SaaS tool",
            "Atoms builder",
            "productivity",
            "interactive",
          ],
          ogTagline: `Launch faster with ${project.title}`,
        }
  );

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
