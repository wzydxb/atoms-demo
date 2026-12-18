"use client";

import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { Globe, Check, ChevronDown } from "lucide-react";
import { AgentId } from "./types";

export type Locale = "zh" | "en";
export type LocalePreference = "system" | "zh" | "en";

const STORAGE_KEY = "atoms_locale_pref_v1";

function detectSystemLocale(): Locale {
  if (typeof navigator === "undefined") return "zh";
  const primary =
    navigator.languages?.[0] || navigator.language || "en";
  return primary.toLowerCase().startsWith("zh") ? "zh" : "en";
}

const DICT = {
  zh: {
    // Language Switcher
    langSystem: "跟随系统",
    langZh: "简体中文",
    langEn: "English",
    langAutoBadge: "自动",

    // Nav & Hero
    navDiscover: "探索广场",
    navAiTeam: "AI 团队",
    navMyProjects: "我的项目",
    engineReady: "引擎就绪",
    configureApiKey: "配置 API Key",
    heroBadge: "从氛围编程迈向多智能体全栈交付",
    heroTitle1: "你的专属 AI 创业团队，",
    heroTitle2: "让想法秒变可交互应用",
    heroSubtitle:
      "用自然语言描述需求，Mike、Emma、Bob 与 Alex 将按标准 SOP 协同完成 PRD、系统架构、多文件 React 代码与可视化点选微调。",
    startingWorkspace: "正在为你启动 Atoms 多智能体工作台...",
    discoverTitle: "Atoms 能构建什么？",
    discoverSubtitle:
      "点开任意项目即可查看多智能体协作记录、体验 Visual Select & Edit 点选编辑，或点击 Remix 一键复刻二创。",
    emptyCategoryTitle: "该分类下暂无项目",
    emptyCategorySub: "在上方输入框描述你的想法，或复刻一个精选案例开始构建！",
    remix: "复刻",
    footerTagline: "多智能体 SOP · 可视化点选编辑 · SQLite / Turso 持久化",

    // Categories
    catAll: "全部",
    catMyBuilds: "我的构建",
    catProductivity: "效率工具",
    catWebsite: "网站应用",
    catGame: "互动游戏",
    catDataAnalysis: "数据分析",
    catEcommerce: "电商零售",
    catCreative: "创意媒体",
    deleteProjectConfirm: "确定删除该项目吗？删除后无法恢复。",
    deleteBtn: "删除",

    // Prompt Composer
    teamMode: "团队模式",
    teamModeDescOn: "Mike + Emma + Bob + Alex 完整协作",
    teamModeDescOff: "已关闭 → 工程师快改模式 (直连 Alex)",
    engineerMode: "工程师模式",
    deepResearch: "深度调研",
    deepResearchDesc: "派 Iris 先做行业与交互基准调研",
    irisResearchBadge: "Iris 调研",
    raceMode: "赛马模式",
    raceModeDesc: "多模型并行生成两套方案，同屏交互对比择优",
    raceModeBadge: "多模型赛马",
    raceInProgress: "赛马模式并行竞速生成中...",
    raceFinishedPick: "双模型构建完成 · 请在下方同屏试玩并择优采纳",
    raceSplitView: "同屏并排",
    raceFocusA: "放大方案 A",
    raceFocusB: "放大方案 B",
    racePickWinner: "采纳此方案",
    racePickedBadge: "已采纳胜出",
    raceGenerating: "正在并行编写完整组件代码...",
    raceReopenBtn: "同屏对比候选方案",
    raceCardBadge: "多模型赛马结果",
    themePreset: "主题预设",
    mentionSpecialist: "点名 AI 团队成员（团队模式）",
    agentBtn: "点名",
    buildMode: "构建",
    buildModeDesc: "规划并直接生成可运行应用",
    planMode: "仅规划",
    planModeDesc: "先输出 PRD 与架构供你确认",
    startBtn: "开始构建",
    heroPlaceholder:
      "创建一个 SaaS 冲刺与收入看板、番茄专注工作台、独立品牌电商页或网页小游戏...",
    teamPlaceholder:
      "描述你想构建的功能，或输入 @ 点名 Emma、Bob、Alex、Sarah...",
    engineerPlaceholder:
      "工程师模式：直接让 Alex 修改界面细节、新增交互或调整逻辑...",

    // Workspace Header & Tabs
    loadingWorkspace: "正在加载 Atoms 工作台...",
    projectNotFound: "未找到该项目",
    returnHome: "返回 Atoms 首页",
    versionSnapshots: "历史版本快照",
    versionsCount: "个版本",
    noVersionsYet: "暂未生成版本",
    currentBadge: "当前",
    revertBtn: "回滚",
    tabPreview: "实时预览",
    tabCode: "源码",
    tabOverview: "发布概览",
    exportZip: "导出 ZIP",
    publish: "发布上线",
    updateLive: "更新发布",
    urlCopied: "链接已复制！",
    publishedToastPrefix: "已发布上线：",
    publishedToastSuffix: "（链接已复制到剪贴板）",
    openLiveApp: "打开线上应用",
    dismiss: "关闭",

    // Left Chat Stream
    teamReadyTitle: "Atoms AI 团队已就绪",
    teamReadySub:
      "在下方输入你的需求。在团队模式下，Mike、Emma、Bob 和 Alex 将分阶段接力交付。",
    actionRequired: "需要配置",
    configureNow: "立即配置 API Key",
    previewErrorDetected: "检测到预览运行异常",
    resolveBtn: "一键修复",
    stopGeneration: "停止生成",

    // Artifact Cards
    processingSteps: "正在执行 {n} 个步骤...",
    processedSteps: "已完成 {n} 个步骤",
    prdBadge: "产品需求规格 (PRD)",
    archBadge: "系统架构与文件树",
    researchBadge: "深度调研",
    seoBadge: "搜索引擎与社交分享卡片就绪",
    runtimeIssueBadge: "捕获到运行时异常",
    milestoneSuffix: "里程碑",
    inspectCode: "查看源码",
    activeBadge: "当前激活",

    // App Viewer & Visual Editor
    consoleBtn: "控制台",
    consoleTitle: "应用控制台日志",
    clearBtn: "清空",
    noConsoleLogs: "暂无控制台日志输出。",
    visualHintSelect: "鼠标悬停并点击预览画面中的任意元素，即可实时调样式、改字或暂存修改",
    visualHintText: "点击预览画面中的任意文字节点，即可直接在页面内编辑文案",
    sizeLabel: "字号",
    textLabel: "文字",
    fillLabel: "填充",
    editTextPlaceholder: "编辑元素文本内容...",
    askMorePlaceholder: "补充更多创意或修改要求（可选）...",
    askElementPlaceholder: "告诉 Atoms 你想怎么改这个元素...",
    pinBtn: "暂存",
    sendBtn: "发送",
    selectElementBtn: "点选元素",
    editTextBtn: "直接改字",
    themeBtn: "主题",
    designThemeToken: "设计系统主题色",
    pinnedDraftsLabel: "暂存修改槽:",
    applyPinsBtn: "打包应用",
    exitBtn: "退出",

    // Sandbox Frame
    waitingForBuildTitle: "等待 AI 团队构建首个版本...",
    waitingForBuildSub: "代码生成完成后，可交互应用将自动在此处实时渲染。",
    compileErrorBadge: "编译错误",
    compileErrorTitle: "语法或模块解析异常",
    runtimeErrorBadge: "运行时异常",
    runtimeErrorTitle: "生成的组件在渲染时遇到错误",
    runtimeErrorHint: "点击左侧对话栏中的「一键修复 (Resolve)」即可让 Alex 自动排查并修复此问题。",

    // Code Workspace
    filesHeader: "文件列表",
    linesSuffix: "行",
    unsavedBadge: "未保存",
    copiedBtn: "已复制",
    copyBtn: "复制",
    applyLiveBtn: "实时生效",
    saveNewVersionBtn: "存为新版本",

    // Overview Tab
    overviewTitle: "应用发布与生产概览",
    overviewSub: "管理独立公开访问链接、SEO 搜索卡片预览与无锁定全量源码导出。",
    hostedBadge: "托管部署状态",
    liveAtPrefix: "已上线于",
    notPublishedYet: "暂未发布公开链接",
    statsLine: "访问量: {views} · 被复刻: {remixes}",
    publishHint: "点击立即发布，即可为当前应用生成独立的公开访问路由。",
    visitLiveUrl: "访问线上地址",
    updateRelease: "更新线上版本",
    publishNow: "立即发布",
    seoSectionTitle: "SEO 与社交分享卡片预览",
    askSarahSeoBtn: "🚀 让 @Sarah 自动优化 SEO",
    escapeHatchTitle: "开发者逃生舱（导出完整源码 ZIP）",
    escapeHatchSub:
      "零平台锁定。一键导出标准 Vite + React + TypeScript + Tailwind 工程包，解压后直接 pnpm install && pnpm dev 即可本地运行。",
    downloadZipBtn: "下载完整工程 ZIP",

    // API Settings Modal
    llmModalTitle: "大模型引擎配置",
    llmModalSub: "支持任意 OpenAI 兼容接口驱动 Atoms 多智能体团队",
    serverKeyActive: "服务端默认密钥已生效",
    serverKeyActiveSub: "你可以直接开箱使用，也可以在下方填入自定义 Key 临时覆盖。",
    noServerKey: "服务端 .env.local 暂未配置默认密钥。",
    noServerKeySub: "在下方粘贴任意 OpenAI 兼容 API Key（仅保存在你的浏览器本地），即可立即运行真实多智能体生成。",
    quickPresets: "一键厂商预设",
    baseUrlLabel: "接口地址 (Base URL)",
    apiKeyLabel: "API 密钥",
    optionalOverride: "（可选覆盖）",
    modelNameLabel: "模型名称 (Model)",
    resetServerDefault: "恢复使用服务端默认配置",
    saveEngineBtn: "保存引擎配置",

    // Published App Floating Badge
    builtWithAtoms: "基于 Atoms 构建",
  },
  en: {
    // Language Switcher
    langSystem: "System",
    langZh: "简体中文",
    langEn: "English",
    langAutoBadge: "Auto",

    // Nav & Hero
    navDiscover: "Discover",
    navAiTeam: "AI Team",
    navMyProjects: "My Projects",
    engineReady: "Engine Ready",
    configureApiKey: "Configure API Key",
    heroBadge: "From Vibe Coding to Multi-Agent Product Delivery",
    heroTitle1: "Your AI team to build faster ",
    heroTitle2: "and launch live apps",
    heroSubtitle:
      "Describe your idea in plain language. Mike, Emma, Bob, and Alex collaborate across PRD, architecture, multi-file React code, and point-and-click Visual Editing.",
    startingWorkspace: "Spinning up your Atoms multi-agent workspace...",
    discoverTitle: "What can Atoms build?",
    discoverSubtitle:
      "Open any live project to inspect the multi-agent chat, test Visual Select & Edit, or click Remix to fork it.",
    emptyCategoryTitle: "No projects in this category yet.",
    emptyCategorySub:
      "Enter a prompt above or remix a showcase app to start building!",
    remix: "Remix",
    footerTagline:
      "Multi-Agent SOP · Live Visual Select & Edit · SQLite / Turso Persistence",

    // Categories
    catAll: "All",
    catMyBuilds: "My Builds",
    catProductivity: "Productivity",
    catWebsite: "Website",
    catGame: "Game",
    catDataAnalysis: "Data Analysis",
    catEcommerce: "E-commerce",
    catCreative: "Creative",
    deleteProjectConfirm: "Delete this project permanently?",
    deleteBtn: "Delete",

    // Prompt Composer
    teamMode: "Team Mode",
    teamModeDescOn: "Mike + Emma + Bob + Alex SOP",
    teamModeDescOff: "Off → Engineer Mode (Direct Alex)",
    engineerMode: "Engineer Mode",
    deepResearch: "Deep Research",
    deepResearchDesc: "Dispatch Iris for UX & market insights",
    irisResearchBadge: "Iris Research",
    raceMode: "Race Mode",
    raceModeDesc: "Run multiple models in parallel & pick the best build",
    raceModeBadge: "Race Mode",
    raceInProgress: "Race Mode running models in parallel...",
    raceFinishedPick: "Parallel builds ready · Test side-by-side & pick a winner",
    raceSplitView: "Side-by-Side",
    raceFocusA: "Focus A",
    raceFocusB: "Focus B",
    racePickWinner: "Pick Winner",
    racePickedBadge: "Winner Picked",
    raceGenerating: "Streaming React code in parallel...",
    raceReopenBtn: "Compare Candidates",
    raceCardBadge: "Multi-Model Race Result",
    themePreset: "Theme Preset",
    mentionSpecialist: "Mention Specialist (Team Mode)",
    agentBtn: "Agent",
    buildMode: "Build",
    buildModeDesc: "Plan & generate live app",
    planMode: "Plan",
    planModeDesc: "Draft PRD & Architecture first",
    startBtn: "Start",
    heroPlaceholder:
      "Create a SaaS sprint dashboard, interactive Pomodoro studio, e-commerce storefront, or browser game...",
    teamPlaceholder:
      "Describe what you want to build, or type @ to mention Emma, Bob, Alex, Sarah...",
    engineerPlaceholder:
      "Engineer Mode: Ask Alex to modify UI, add features, or refine logic...",

    // Workspace Header & Tabs
    loadingWorkspace: "Loading Atoms Workspace...",
    projectNotFound: "Project not found",
    returnHome: "Return to Atoms Home",
    versionSnapshots: "Version Snapshots",
    versionsCount: "versions",
    noVersionsYet: "No versions built yet.",
    currentBadge: "Current",
    revertBtn: "Revert",
    tabPreview: "Preview",
    tabCode: "Code",
    tabOverview: "Overview",
    exportZip: "Export ZIP",
    publish: "Publish",
    updateLive: "Update Live",
    urlCopied: "URL Copied!",
    publishedToastPrefix: "Published live at",
    publishedToastSuffix: "(link copied to clipboard)",
    openLiveApp: "Open Live App",
    dismiss: "Dismiss",

    // Left Chat Stream
    teamReadyTitle: "Your Atoms AI Team is Ready",
    teamReadySub:
      "Describe what you want to build below. In Team Mode, Mike, Emma, Bob, and Alex collaborate step-by-step.",
    actionRequired: "Action Required",
    configureNow: "Configure API Key Now",
    previewErrorDetected: "Preview Error Detected",
    resolveBtn: "Resolve",
    stopGeneration: "Stop Generation",

    // Artifact Cards
    processingSteps: "Processing {n} steps...",
    processedSteps: "Processed {n} steps",
    prdBadge: "PRD Specification",
    archBadge: "System Architecture",
    researchBadge: "Deep Research",
    seoBadge: "Search Engine & Social Card Ready",
    runtimeIssueBadge: "Runtime Issue Detected",
    milestoneSuffix: "Milestone",
    inspectCode: "Inspect Code",
    activeBadge: "Active",

    // App Viewer & Visual Editor
    consoleBtn: "Console",
    consoleTitle: "Application Console",
    clearBtn: "Clear",
    noConsoleLogs: "No console output recorded.",
    visualHintSelect:
      "Hover & click any element in the preview to inspect, restyle, or pin edits",
    visualHintText:
      "Click any text element in the preview to edit copy directly inline",
    sizeLabel: "Size",
    textLabel: "Text",
    fillLabel: "Fill",
    editTextPlaceholder: "Edit element text...",
    askMorePlaceholder: "Add more creative instructions (optional)...",
    askElementPlaceholder: "Ask Atoms to change this element...",
    pinBtn: "Pin",
    sendBtn: "Send",
    selectElementBtn: "Select element",
    editTextBtn: "Edit text",
    themeBtn: "Theme",
    designThemeToken: "Design Theme Token",
    pinnedDraftsLabel: "Pinned Drafts:",
    applyPinsBtn: "Apply",
    exitBtn: "Exit",

    // Sandbox Frame
    waitingForBuildTitle: "Waiting for AI team to build Version 1...",
    waitingForBuildSub:
      "Live application preview will appear here automatically.",
    compileErrorBadge: "Compile Error",
    compileErrorTitle: "Syntax or Module Resolution Issue",
    runtimeErrorBadge: "Runtime Exception Caught",
    runtimeErrorTitle: "The generated component encountered an error",
    runtimeErrorHint:
      "Click Resolve in the left Project Chat to let Alex automatically fix this issue.",

    // Code Workspace
    filesHeader: "Files",
    linesSuffix: "lines",
    unsavedBadge: "Unsaved",
    copiedBtn: "Copied",
    copyBtn: "Copy",
    applyLiveBtn: "Apply Live",
    saveNewVersionBtn: "Save New Version",

    // Overview Tab
    overviewTitle: "Release & Production Overview",
    overviewSub:
      "Manage live deployment URL, SEO launch metadata, and portable source export.",
    hostedBadge: "Hosted Deployment",
    liveAtPrefix: "Live at",
    notPublishedYet: "Not published yet",
    statsLine: "Views: {views} · Remixes: {remixes}",
    publishHint:
      "Click Publish to generate a standalone public URL for this application.",
    visitLiveUrl: "Visit Live URL",
    updateRelease: "Update Release",
    publishNow: "Publish Now",
    seoSectionTitle: "SEO & Social Discovery Preview",
    askSarahSeoBtn: "🚀 Ask @Sarah to Optimize SEO",
    escapeHatchTitle: "Developer Escape Hatch (Full Source ZIP)",
    escapeHatchSub:
      "Zero vendor lock-in. Export a complete Vite + React + TypeScript + Tailwind project ready for pnpm install && pnpm dev.",
    downloadZipBtn: "Download Project ZIP",

    // API Settings Modal
    llmModalTitle: "LLM Engine Configuration",
    llmModalSub: "OpenAI-compatible endpoint for the Atoms AI Team",
    serverKeyActive: "Server default key is active",
    serverKeyActiveSub:
      "You can use the app directly, or optionally override with your own API key below.",
    noServerKey: "No server key in .env.local yet.",
    noServerKeySub:
      "Paste any OpenAI-compatible API key below (saved locally in your browser) to run live multi-agent generation immediately.",
    quickPresets: "Quick Provider Presets",
    baseUrlLabel: "Base URL",
    apiKeyLabel: "API Key",
    optionalOverride: "(Optional override)",
    modelNameLabel: "Model Name",
    resetServerDefault: "Reset to Server Default",
    saveEngineBtn: "Save Engine Settings",

    // Published App Floating Badge
    builtWithAtoms: "Built with Atoms",
  },
} as const;

export type TranslationKey = keyof typeof DICT.zh;

export const AGENT_I18N: Record<
  Locale,
  Record<AgentId, { role: string; shortRole: string; tagline: string }>
> = {
  zh: {
    mike: {
      role: "团队负责人",
      shortRole: "负责人",
      tagline: "拆解复杂需求为标准 SOP 阶段，统筹调度各领域专家智能体。",
    },
    iris: {
      role: "深度调研员",
      shortRole: "调研",
      tagline: "深挖行业痛点、竞品交互基准与差异化产品洞察。",
    },
    emma: {
      role: "产品经理",
      shortRole: "产品",
      tagline: "将模糊想法转化为清晰 PRD、用户故事与设计系统规范。",
    },
    bob: {
      role: "系统架构师",
      shortRole: "架构",
      tagline: "设计模块化 React 组件树、状态数据流与本地持久化模型。",
    },
    alex: {
      role: "全栈工程师",
      shortRole: "工程师",
      tagline: "编写高质量多文件 React + Tailwind 代码，响应可视化微调与自愈修复。",
    },
    sarah: {
      role: "SEO 增长专家",
      shortRole: "增长",
      tagline: "打磨高转化搜索标题、描述标签与社交分享增长文案。",
    },
  },
  en: {
    mike: {
      role: "Team Leader",
      shortRole: "Leader",
      tagline: "Splits complex goals into SOP stages and orchestrates specialists.",
    },
    iris: {
      role: "Deep Researcher",
      shortRole: "Researcher",
      tagline: "Investigates domain insights, user pain points, and product benchmarks.",
    },
    emma: {
      role: "Product Manager",
      shortRole: "PM",
      tagline: "Turns raw ideas into crisp PRDs, user stories, and visual design tokens.",
    },
    bob: {
      role: "Architect",
      shortRole: "Architect",
      tagline: "Designs modular React component trees, state flow, and persistence schemas.",
    },
    alex: {
      role: "Engineer",
      shortRole: "Engineer",
      tagline: "Writes clean multi-file React + Tailwind code, handles visual edits & bug fixes.",
    },
    sarah: {
      role: "SEO Specialist",
      shortRole: "SEO",
      tagline: "Crafts high-converting meta titles, descriptions, and launch copy.",
    },
  },
};

export const SEED_PROJECT_I18N: Record<
  string,
  { zhTitle: string; zhDesc: string; enTitle: string; enDesc: string }
> = {
  "showcase-pulseboard": {
    zhTitle: "PulseBoard — AI 产品冲刺与 MRR 收入驾驶舱",
    zhDesc:
      "集成 7D/30D/90D 实时收入趋势切换、研发速率仪表盘与三栏状态流转看板的 SaaS 协同工作台。",
    enTitle: "PulseBoard — AI Product Sprint & MRR Cockpit",
    enDesc:
      "Interactive SaaS workspace combining live MRR metrics, velocity sparklines, and a status-switching sprint Kanban board.",
  },
  "showcase-focusflow": {
    zhTitle: "FocusFlow — 深度专注番茄钟与心流清单工作台",
    zhDesc:
      "配备平滑 SVG 环形倒计时、三种专注/休息节律切换与今日心流意图清单的极简效率应用。",
    enTitle: "FocusFlow — Deep Work Pomodoro & Ritual Studio",
    enDesc:
      "Minimalist focus timer featuring an animated SVG progress ring, flow presets, and daily intention checklist.",
  },
  "showcase-neonsynth": {
    zhTitle: "MemoryMatrix — 赛博霓虹记忆矩阵街机游戏",
    zhDesc:
      "支持关卡递进难度、节点闪烁记忆与本地最高分持久化的赛博风网页益智小游戏。",
    enTitle: "MemoryMatrix — Cyber Pattern Recall Arcade",
    enDesc:
      "Interactive browser memory & reflex game with progressive grid levels, streak multipliers, and persistent high score.",
  },
};

export const THEME_NAME_I18N: Record<Locale, Record<string, string>> = {
  zh: {
    "atoms-blue": "电光科技蓝",
    "emerald-mint": "翡翠森系绿",
    "sunset-coral": "暖阳珊瑚橙",
    "midnight-violet": "暗夜赛博紫",
  },
  en: {
    "atoms-blue": "Atoms Electric",
    "emerald-mint": "Emerald Studio",
    "sunset-coral": "Warm Coral",
    "midnight-violet": "Midnight Cyber",
  },
};

interface I18nContextValue {
  locale: Locale;
  preference: LocalePreference;
  setPreference: (pref: LocalePreference) => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  agentMeta: (id: AgentId) => { role: string; shortRole: string; tagline: string };
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [preference, setPreferenceState] = useState<LocalePreference>("system");
  const [systemLocale, setSystemLocale] = useState<Locale>("zh");

  useEffect(() => {
    setSystemLocale(detectSystemLocale());
    try {
      const saved = localStorage.getItem(STORAGE_KEY) as LocalePreference | null;
      if (saved === "system" || saved === "zh" || saved === "en") {
        setPreferenceState(saved);
      }
    } catch {}

    const onLangChange = () => {
      setSystemLocale(detectSystemLocale());
    };
    const onStorage = (e: StorageEvent) => {
      if (
        e.key === STORAGE_KEY &&
        (e.newValue === "system" || e.newValue === "zh" || e.newValue === "en")
      ) {
        setPreferenceState(e.newValue);
      }
    };
    window.addEventListener("languagechange", onLangChange);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("languagechange", onLangChange);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const locale: Locale =
    preference === "system" ? systemLocale : preference;

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = locale === "zh" ? "zh-CN" : "en";
    }
  }, [locale]);

  const setPreference = (next: LocalePreference) => {
    setPreferenceState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {}
  };

  const value = useMemo<I18nContextValue>(() => {
    const table = DICT[locale];
    return {
      locale,
      preference,
      setPreference,
      t: (key, vars) => {
        let str: string = table[key] ?? DICT.en[key] ?? key;
        if (vars) {
          for (const [k, v] of Object.entries(vars)) {
            str = str.replace(`{${k}}`, String(v));
          }
        }
        return str;
      },
      agentMeta: (id: AgentId) => AGENT_I18N[locale][id] || AGENT_I18N.en[id],
    };
  }, [locale, preference]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error("useI18n must be used inside <LanguageProvider>");
  }
  return ctx;
}

export function LanguageSwitcher({
  compact = false,
  dark = false,
}: {
  compact?: boolean;
  dark?: boolean;
}) {
  const { locale, preference, setPreference, t } = useI18n();
  const [open, setOpen] = useState(false);

  const currentLabel =
    preference === "system"
      ? `${t("langSystem")} (${locale === "zh" ? "中" : "EN"})`
      : preference === "zh"
      ? "简体中文"
      : "English";

  const shortLabel =
    preference === "system"
      ? locale === "zh"
        ? "中/A"
        : "EN/A"
      : preference === "zh"
      ? "中文"
      : "EN";

  const options: Array<{ value: LocalePreference; label: string; hint?: string }> = [
    {
      value: "system",
      label: t("langSystem"),
      hint: locale === "zh" ? "中文" : "EN",
    },
    { value: "zh", label: "简体中文" },
    { value: "en", label: "English" },
  ];

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className={`inline-flex items-center gap-1.5 text-xs font-semibold rounded-full border transition cursor-pointer ${
          compact ? "px-2.5 py-1.5" : "px-3 py-1.5"
        } ${
          dark
            ? "bg-zinc-800 border-zinc-700 text-zinc-200 hover:bg-zinc-700"
            : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
        }`}
        title={t("langSystem")}
      >
        <Globe className="w-3.5 h-3.5 text-[#3B66F5]" />
        <span>{compact ? shortLabel : currentLabel}</span>
        <ChevronDown className="w-3 h-3 opacity-60" />
      </button>

      {open && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setOpen(false)}
          />
          <div
            className={`absolute right-0 z-50 w-44 bg-white border border-slate-200 rounded-2xl shadow-xl p-1.5 text-slate-800 ${
              dark ? "bottom-full mb-2" : "top-full mt-1.5"
            }`}
          >
            {options.map((opt) => {
              const active = preference === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    setPreference(opt.value);
                    setOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-medium transition cursor-pointer ${
                    active
                      ? "bg-blue-50 text-[#3B66F5] font-semibold"
                      : "hover:bg-slate-50 text-slate-700"
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    <span>{opt.label}</span>
                    {opt.hint && (
                      <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-100 text-slate-500">
                        {opt.hint}
                      </span>
                    )}
                  </span>
                  {active && <Check className="w-3.5 h-3.5 text-[#3B66F5]" />}
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
