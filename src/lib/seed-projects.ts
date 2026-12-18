import { ArtifactCard, ChatMessage, Project, ProjectVersion } from "./types";

export interface SeedProjectBundle {
  project: Project;
  versions: ProjectVersion[];
  messages: ChatMessage[];
}

const NOW = "2026-12-18T08:00:00.000Z";

// Shared tiny bilingual hook embedded in showcase apps so they automatically follow
// Atoms' "System / 简体中文 / English" switcher in real time!
const SHOWCASE_I18N_HELPER = `import { useState, useEffect } from "react";

export type Lang = "zh" | "en";

function detectLang(): Lang {
  try {
    const pref = localStorage.getItem("atoms_locale_pref_v1");
    if (pref === "zh" || pref === "en") return pref;
  } catch {}
  if (typeof navigator !== "undefined") {
    const nav = navigator.languages?.[0] || navigator.language || "zh";
    return nav.toLowerCase().startsWith("zh") ? "zh" : "en";
  }
  return "zh";
}

export function useShowcaseLang(): Lang {
  const [lang, setLang] = useState<Lang>(detectLang);
  useEffect(() => {
    setLang(detectLang());
    const sync = () => setLang(detectLang());
    window.addEventListener("storage", sync);
    window.addEventListener("languagechange", sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener("languagechange", sync);
    };
  }, []);
  return lang;
}
`;

export const SEED_PROJECTS: SeedProjectBundle[] = [
  {
    project: {
      id: "showcase-pulseboard",
      title: "PulseBoard — AI 产品冲刺与 MRR 驾驶舱",
      description:
        "集成 7D/30D/90D 实时收入趋势切换、研发速率仪表盘与三栏状态流转看板的 SaaS 协同工作台。",
      category: "Productivity",
      mode: "team",
      theme: "atoms-blue",
      isPublic: true,
      isFeatured: true,
      publishedSlug: "pulseboard-cockpit",
      publishedVersionId: "ver-pulseboard-1",
      currentVersionId: "ver-pulseboard-1",
      remixedFromId: null,
      viewCount: 342,
      remixCount: 28,
      seoTitle: "PulseBoard — AI 团队冲刺与 MRR 收入驾驶舱",
      seoDescription:
        "在一个统一的 SaaS 驾驶舱内追踪 MRR 增长、交付速率与冲刺看板任务。",
      authorName: "Atoms Showcase",
      createdAt: NOW,
      updatedAt: NOW,
    },
    versions: [
      {
        id: "ver-pulseboard-1",
        projectId: "showcase-pulseboard",
        versionNumber: 1,
        title: "Version 1: SaaS 冲刺与收入驾驶舱全栈版",
        summary:
          "实现核心 MRR 趋势柱状图（7D/30D/90D）、冲刺交付速率卡片以及支持持久化增删流转的三栏看板。",
        entryFile: "src/App.tsx",
        createdAt: NOW,
        files: {
          "src/utils/i18n.ts": SHOWCASE_I18N_HELPER,
          "src/data/initialData.ts": `export interface TaskItem {
  id: string;
  titleZh: string;
  titleEn: string;
  tag: "Feature" | "Design" | "Infra";
  assignee: string;
  points: number;
  status: "todo" | "in_progress" | "done";
}

export const INITIAL_TASKS: TaskItem[] = [
  {
    id: "t-1",
    titleZh: "上线可视化元素点选编辑器 v2",
    titleEn: "Launch Visual Element Inspector v2",
    tag: "Feature",
    assignee: "Alex",
    points: 5,
    status: "in_progress",
  },
  {
    id: "t-2",
    titleZh: "设计多智能体协作时间轴卡片",
    titleEn: "Design Multi-Agent Activity Timeline",
    tag: "Design",
    assignee: "Emma",
    points: 3,
    status: "done",
  },
  {
    id: "t-3",
    titleZh: "接入 Turso 云端 SQLite 持久化",
    titleEn: "Turso Edge SQLite Replication",
    tag: "Infra",
    assignee: "Bob",
    points: 5,
    status: "todo",
  },
  {
    id: "t-4",
    titleZh: "支持一键复刻 (Remix) 项目快照",
    titleEn: "One-Click Remix Snapshot Cloner",
    tag: "Feature",
    assignee: "Alex",
    points: 3,
    status: "in_progress",
  },
];

export const REVENUE_SERIES: Record<string, { mrr: string; delta: string; bars: number[] }> = {
  "7d": { mrr: "$48,920", delta: "+14.2%", bars: [42, 55, 51, 68, 74, 82, 95] },
  "30d": { mrr: "$192,400", delta: "+28.6%", bars: [30, 45, 52, 60, 72, 85, 98] },
  "90d": { mrr: "$540,800", delta: "+41.9%", bars: [22, 35, 48, 63, 77, 88, 100] },
};
`,
          "src/components/MetricsPanel.tsx": `import React from "react";
import { TrendingUp, Zap, CheckCircle2, Sparkles } from "lucide-react";
import { REVENUE_SERIES } from "../data/initialData";
import { Lang } from "../utils/i18n";

interface Props {
  lang: Lang;
  range: "7d" | "30d" | "90d";
  onRangeChange: (r: "7d" | "30d" | "90d") => void;
  completedPoints: number;
  totalPoints: number;
}

export function MetricsPanel({ lang, range, onRangeChange, completedPoints, totalPoints }: Props) {
  const current = REVENUE_SERIES[range];
  const progress = totalPoints > 0 ? Math.round((completedPoints / totalPoints) * 100) : 0;
  const zh = lang === "zh";

  return (
    <section className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">
      <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-blue-600 bg-blue-50 px-2.5 py-1 rounded-full">
              {zh ? "实时营收脉搏 (MRR)" : "Live Revenue Pulse"}
            </span>
            <div className="flex items-baseline gap-3 mt-2">
              <h2 className="text-3xl font-bold text-slate-900">{current.mrr}</h2>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full">
                <TrendingUp className="w-3.5 h-3.5" />
                {current.delta}
              </span>
            </div>
          </div>
          <div className="inline-flex rounded-xl bg-slate-100 p-1">
            {(["7d", "30d", "90d"] as const).map((key) => (
              <button
                key={key}
                onClick={() => onRangeChange(key)}
                className={\`px-3 py-1.5 text-xs font-medium rounded-lg transition cursor-pointer \${
                  range === key ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"
                }\`}
              >
                {key.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-end gap-3 h-28 pt-4 px-1">
          {current.bars.map((val, idx) => (
            <div key={idx} className="flex-1 flex flex-col items-center gap-1.5">
              <div className="w-full bg-slate-100 rounded-t-lg h-20 flex items-end overflow-hidden">
                <div
                  style={{ height: \`\${val}%\` }}
                  className="w-full bg-gradient-to-t from-blue-600 to-indigo-400 rounded-t-lg transition-all duration-500"
                />
              </div>
              <span className="text-[10px] text-slate-400 font-medium">D{idx + 1}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="bg-gradient-to-br from-slate-900 via-slate-800 to-indigo-950 text-white rounded-2xl p-5 shadow-sm flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-indigo-300 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              {zh ? "冲刺交付速率" : "Sprint Velocity"}
            </span>
            <Zap className="w-4 h-4 text-amber-400" />
          </div>
          <p className="text-3xl font-bold mt-3">{progress}%</p>
          <p className="text-xs text-slate-300 mt-1">
            {zh
              ? \`已完成 \${completedPoints} / 共 \${totalPoints} 故事点\`
              : \`\${completedPoints} of \${totalPoints} story points shipped\`}
          </p>
        </div>
        <div className="mt-5">
          <div className="w-full h-2.5 bg-white/10 rounded-full overflow-hidden">
            <div
              style={{ width: \`\${progress}%\` }}
              className="h-full bg-gradient-to-r from-blue-400 to-emerald-400 rounded-full transition-all duration-500"
            />
          </div>
          <div className="flex items-center gap-2 mt-3 text-xs text-emerald-300">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{zh ? "本周五发版进度正常" : "On track for Friday release"}</span>
          </div>
        </div>
      </div>
    </section>
  );
}
`,
          "src/App.tsx": `import React, { useState, useEffect } from "react";
import { Plus, ArrowRight, Check, Layers, Trash2, RotateCcw } from "lucide-react";
import { INITIAL_TASKS, TaskItem } from "./data/initialData";
import { MetricsPanel } from "./components/MetricsPanel";
import { useShowcaseLang } from "./utils/i18n";

const STORAGE_KEY = "pulseboard_tasks_v2";

export default function App() {
  const lang = useShowcaseLang();
  const zh = lang === "zh";

  const [tasks, setTasks] = useState<TaskItem[]>(INITIAL_TASKS);
  const [hydrated, setHydrated] = useState(false);
  const [range, setRange] = useState<"7d" | "30d" | "90d">("30d");
  const [newTitle, setNewTitle] = useState("");
  const [newTag, setNewTag] = useState<TaskItem["tag"]>("Feature");

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) setTasks(JSON.parse(saved));
    } catch {}
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
    } catch {}
  }, [tasks, hydrated]);

  const addTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const text = newTitle.trim();
    const item: TaskItem = {
      id: "t-" + Date.now(),
      titleZh: text,
      titleEn: text,
      tag: newTag,
      assignee: "Alex",
      points: 3,
      status: "todo",
    };
    setTasks([item, ...tasks]);
    setNewTitle("");
  };

  const cycleStatus = (id: string) => {
    const order: TaskItem["status"][] = ["todo", "in_progress", "done"];
    setTasks(
      tasks.map((t) => {
        if (t.id !== id) return t;
        const next = order[(order.indexOf(t.status) + 1) % order.length];
        return { ...t, status: next };
      })
    );
  };

  const removeTask = (id: string) => setTasks(tasks.filter((t) => t.id !== id));

  const totalPoints = tasks.reduce((acc, t) => acc + t.points, 0);
  const completedPoints = tasks.filter((t) => t.status === "done").reduce((acc, t) => acc + t.points, 0);

  const columns: Array<{ key: TaskItem["status"]; label: string; dot: string }> = [
    { key: "todo", label: zh ? "待办需求池" : "Backlog", dot: "bg-slate-400" },
    { key: "in_progress", label: zh ? "研发进行中" : "In Flight", dot: "bg-blue-500" },
    { key: "done", label: zh ? "已上线交付" : "Shipped", dot: "bg-emerald-500" },
  ];

  const tagLabels: Record<TaskItem["tag"], string> = {
    Feature: zh ? "核心功能" : "Feature",
    Design: zh ? "体验设计" : "Design",
    Infra: zh ? "底层架构" : "Infra",
  };

  const tagStyle: Record<TaskItem["tag"], string> = {
    Feature: "bg-blue-50 text-blue-700 border-blue-200",
    Design: "bg-pink-50 text-pink-700 border-pink-200",
    Infra: "bg-purple-50 text-purple-700 border-purple-200",
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 p-6 md:p-8 font-sans">
      <div className="max-w-6xl mx-auto">
        <header className="flex flex-wrap items-center justify-between gap-4 mb-7">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-sm">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-slate-900">
                {zh ? "PulseBoard 冲刺驾驶舱" : "PulseBoard Cockpit"}
              </h1>
              <p className="text-xs text-slate-500">
                {zh ? "AI 原生团队研发效能与 MRR 营收工作台" : "AI-Native Product Velocity & Revenue Workspace"}
              </p>
            </div>
          </div>
          <button
            onClick={() => setTasks(INITIAL_TASKS)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white border border-slate-200 px-3 py-1.5 rounded-xl shadow-xs transition cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {zh ? "重置演示数据" : "Reset Demo Data"}
          </button>
        </header>

        <MetricsPanel
          lang={lang}
          range={range}
          onRangeChange={setRange}
          completedPoints={completedPoints}
          totalPoints={totalPoints}
        />

        <form onSubmit={addTask} className="bg-white p-3 rounded-2xl border border-slate-200/80 shadow-xs mb-6 flex flex-wrap gap-2">
          <input
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder={zh ? "输入新的冲刺交付事项..." : "Add a new sprint deliverable..."}
            className="flex-1 min-w-[200px] text-sm px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 focus:outline-none focus:border-blue-500"
          />
          <select
            value={newTag}
            onChange={(e) => setNewTag(e.target.value as TaskItem["tag"])}
            className="text-xs font-medium px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-700"
          >
            <option value="Feature">{tagLabels.Feature}</option>
            <option value="Design">{tagLabels.Design}</option>
            <option value="Infra">{tagLabels.Infra}</option>
          </select>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold px-4 py-2 rounded-xl transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {zh ? "新增交付项" : "Add Deliverable"}
          </button>
        </form>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {columns.map((col) => {
            const list = tasks.filter((t) => t.status === col.key);
            return (
              <div key={col.key} className="bg-slate-100/80 rounded-2xl p-4 border border-slate-200/60">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <span className={\`w-2 h-2 rounded-full \${col.dot}\`} />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">{col.label}</h3>
                  </div>
                  <span className="text-xs font-semibold text-slate-500 bg-white px-2 py-0.5 rounded-full border border-slate-200">
                    {list.length}
                  </span>
                </div>
                <div className="space-y-2.5">
                  {list.map((item) => (
                    <div
                      key={item.id}
                      className="bg-white rounded-xl p-3.5 border border-slate-200/90 shadow-xs hover:border-blue-300 transition group"
                    >
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span className={\`text-[11px] font-semibold px-2 py-0.5 rounded-md border \${tagStyle[item.tag]}\`}>
                          {tagLabels[item.tag]}
                        </span>
                        <button
                          onClick={() => removeTask(item.id)}
                          className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-rose-500 transition cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <p className="text-sm font-semibold text-slate-800 leading-snug">
                        {zh ? item.titleZh : item.titleEn}
                      </p>
                      <div className="flex items-center justify-between mt-3 pt-2.5 border-t border-slate-100">
                        <span className="text-[11px] text-slate-400 font-medium">
                          {item.points} {zh ? "点" : "pts"} · {item.assignee}
                        </span>
                        <button
                          onClick={() => cycleStatus(item.id)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:text-blue-800 cursor-pointer"
                        >
                          {item.status === "done" ? (
                            <>
                              <Check className="w-3 h-3" /> {zh ? "重新打开" : "Reopen"}
                            </>
                          ) : (
                            <>
                              {zh ? "推进状态" : "Advance"} <ArrowRight className="w-3 h-3" />
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
`,
        },
      },
    ],
    messages: [
      {
        id: "msg-pb-user",
        projectId: "showcase-pulseboard",
        role: "user",
        content:
          "帮我做一个叫 PulseBoard 的 SaaS 冲刺与 MRR 营收驾驶舱，支持 7D/30D/90D 营收图表切换、冲刺速率统计以及三栏任务流转看板。",
        createdAt: NOW,
      },
      {
        id: "msg-pb-mike",
        projectId: "showcase-pulseboard",
        role: "agent",
        agentId: "mike",
        content:
          "收到！已集结产品与研发团队打造 **PulseBoard**。Emma 将梳理核心 SaaS 指标与看板需求规格，Bob 负责设计支持 `localStorage` 持久化的多文件模块化架构，随后由 Alex 完成交互编码与上线预览。",
        steps: [
          { id: "s1", label: "解析创始人研发与营收看板场景", status: "done" },
          { id: "s2", label: "指派 Emma 输出产品 PRD 与设计规范", status: "done" },
          { id: "s3", label: "指派 Bob 与 Alex 完成模块化开发", status: "done" },
        ],
        createdAt: NOW,
      },
      {
        id: "msg-pb-emma",
        projectId: "showcase-pulseboard",
        role: "agent",
        agentId: "emma",
        content:
          "我已完成 **PulseBoard** 的产品规格定义，聚焦高密度核心指标可读性与一键推进的看板交互体验。",
        artifact: {
          type: "prd",
          appName: "PulseBoard 冲刺驾驶舱",
          positioning: "面向高敏捷 AI 团队的一体化 MRR 营收脉搏与冲刺交付追踪工作台。",
          targetUsers: "创业团队负责人、产品经理与 AI 原生工程团队",
          coreFeatures: [
            "支持 7D / 30D / 90D 时间窗口切换的 MRR 营收柱状图",
            "与看板任务点数实时联动的冲刺速率（Sprint Velocity）进度卡",
            "支持新增、删除、一键推进状态并自动本地持久化的三栏敏捷看板",
          ],
          designSystem: {
            vibe: "清爽浅色 SaaS 画布搭配深色高对比速率卡",
            primaryColor: "#2563EB",
            surfaceStyle: "#F8FAFC 画布 + 16px 圆角卡片",
          },
        },
        createdAt: NOW,
      },
      {
        id: "msg-pb-bob",
        projectId: "showcase-pulseboard",
        role: "agent",
        agentId: "bob",
        content:
          "系统架构设计完毕。将初始业务数据、顶部营收速率指标面板与看板主控制器拆分为清晰的 TypeScript 模块文件。",
        artifact: {
          type: "architecture",
          techStack: ["React 19", "TypeScript", "Tailwind CSS", "Lucide Icons", "LocalStorage"],
          stateStrategy: "顶层状态统一管理并与浏览器 LocalStorage 实时同步持久化。",
          filePlan: [
            { path: "src/data/initialData.ts", purpose: "强类型任务模型与多周期 MRR 营收序列数据" },
            { path: "src/components/MetricsPanel.tsx", purpose: "可切换周期的 MRR 趋势图与深色速率仪表卡" },
            { path: "src/App.tsx", purpose: "主工作台布局、新增交付表单与三栏状态流转看板" },
          ],
        },
        createdAt: NOW,
      },
      {
        id: "msg-pb-alex",
        projectId: "showcase-pulseboard",
        role: "agent",
        agentId: "alex",
        content:
          "**PulseBoard** 已在右侧实时预览区上线！你可以切换 **7D / 30D / 90D** 查看营收变化、新增冲刺任务，或点击卡片右下角的 **推进状态** 观察交付速率实时增长。也可以点击预览下方的 **点选元素** 直接对任意组件做可视化微调。",
        steps: [
          { id: "c1", label: "创建 src/data/initialData.ts", status: "done", fileTarget: "src/data/initialData.ts" },
          { id: "c2", label: "创建 src/components/MetricsPanel.tsx", status: "done", fileTarget: "src/components/MetricsPanel.tsx" },
          { id: "c3", label: "创建 src/App.tsx 并通过实时沙盒编译校验", status: "done", fileTarget: "src/App.tsx" },
        ],
        artifact: {
          type: "code_diff",
          versionNumber: 1,
          versionTitle: "Version 1: SaaS 冲刺与收入驾驶舱全栈版",
          changedFiles: [
            { path: "src/data/initialData.ts", action: "created", lines: 52 },
            { path: "src/components/MetricsPanel.tsx", action: "created", lines: 92 },
            { path: "src/App.tsx", action: "created", lines: 176 },
          ],
          highlights: [
            "交互式 7D/30D/90D MRR 趋势柱状图动画切换",
            "冲刺完成点数与百分比速率条实时联动",
            "看板任务新增、状态循环流转与演示数据一键重置",
          ],
        },
        versionId: "ver-pulseboard-1",
        versionNumber: 1,
        createdAt: NOW,
      },
    ],
  },
  {
    project: {
      id: "showcase-focusflow",
      title: "FocusFlow — 深度专注番茄钟与心流工作台",
      description:
        "配备平滑 SVG 环形倒计时、三种专注/休息节律切换与今日心流意图清单的极简效率应用。",
      category: "Website",
      mode: "team",
      theme: "emerald-mint",
      isPublic: true,
      isFeatured: true,
      publishedSlug: "focusflow-studio",
      publishedVersionId: "ver-focusflow-1",
      currentVersionId: "ver-focusflow-1",
      remixedFromId: null,
      viewCount: 219,
      remixCount: 19,
      seoTitle: "FocusFlow — 极简番茄专注时钟与心流任务清单",
      seoDescription: "通过平滑环形倒计时与专注目标队列快速进入深度工作心流。",
      authorName: "Atoms Showcase",
      createdAt: NOW,
      updatedAt: NOW,
    },
    versions: [
      {
        id: "ver-focusflow-1",
        projectId: "showcase-focusflow",
        versionNumber: 1,
        title: "Version 1: 深度专注环形计时器与心流清单",
        summary: "实现支持深度专注/短休/长休切换的 SVG 进度环计时器与右侧今日意图清单。",
        entryFile: "src/App.tsx",
        createdAt: NOW,
        files: {
          "src/utils/i18n.ts": SHOWCASE_I18N_HELPER,
          "src/components/TimerRing.tsx": `import React from "react";
import { Play, Pause, RotateCcw } from "lucide-react";
import { Lang } from "../utils/i18n";

interface Props {
  lang: Lang;
  secondsLeft: number;
  totalSeconds: number;
  isRunning: boolean;
  onToggle: () => void;
  onReset: () => void;
  accent: string;
}

export function TimerRing({ lang, secondsLeft, totalSeconds, isRunning, onToggle, onReset, accent }: Props) {
  const zh = lang === "zh";
  const radius = 104;
  const circumference = 2 * Math.PI * radius;
  const pct = totalSeconds > 0 ? secondsLeft / totalSeconds : 0;
  const dashOffset = circumference * (1 - pct);

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const secs = String(secondsLeft % 60)).padStart(2, "0");

  return (
    <div className="flex flex-col items-center">
      <div className="relative w-64 h-64 flex items-center justify-center">
        <svg className="w-full h-full -rotate-90" viewBox="0 0 240 240">
          <circle cx="120" cy="120" r={radius} stroke="#E2E8F0" strokeWidth="10" fill="none" />
          <circle
            cx="120"
            cy="120"
            r={radius}
            stroke={accent}
            strokeWidth="10"
            strokeLinecap="round"
            fill="none"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className="transition-all duration-500"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-5xl font-bold tracking-tight text-slate-900 tabular-nums">
            {mins}:{secs}
          </span>
          <span className="text-xs font-medium text-slate-400 mt-1.5">
            {isRunning
              ? zh ? "专注心流进行中..." : "Flow session active"
              : zh ? "随时准备开始专注" : "Ready when you are"}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-3 mt-5">
        <button
          onClick={onToggle}
          className="inline-flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm px-6 py-2.5 rounded-full shadow-sm transition cursor-pointer"
        >
          {isRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
          {isRunning ? (zh ? "暂停" : "Pause") : (zh ? "开始专注" : "Start Focus")}
        </button>
        <button
          onClick={onReset}
          className="p-2.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 transition cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
`,
          "src/App.tsx": `import React, { useState, useEffect } from "react";
import { Coffee, Brain, Sparkles, CheckCircle2, Circle, Plus } from "lucide-react";
import { TimerRing } from "./components/TimerRing";
import { useShowcaseLang } from "./utils/i18n";

const MODES = {
  focus: { zh: "深度专注", en: "Deep Focus", minutes: 25, color: "#059669" },
  short: { zh: "短暂小憩", en: "Short Break", minutes: 5, color: "#0284C7" },
  long: { zh: "长休充电", en: "Long Recharge", minutes: 15, color: "#7C3AED" },
};

export default function App() {
  const lang = useShowcaseLang();
  const zh = lang === "zh";

  const [mode, setMode] = useState<keyof typeof MODES>("focus");
  const [secondsLeft, setSecondsLeft] = useState(MODES.focus.minutes * 60);
  const [isRunning, setIsRunning] = useState(false);
  const [sessionsDone, setSessionsDone] = useState(3);
  const [rituals, setRituals] = useState([
    { id: 1, zh: "打磨 Visual Editor 悬浮工具栏体验", en: "Ship Visual Editor Context Toolbar", done: true },
    { id: 2, zh: "撰写工程架构取舍说明文档", en: "Write architectural trade-offs doc", done: false },
    { id: 3, zh: "验收移动端响应式视口预览", en: "Polish responsive mobile viewport", done: false },
  ]);
  const [draft, setDraft] = useState("");

  useEffect(() => {
    if (!isRunning) return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setIsRunning(false);
          setSessionsDone((s) => s + 1);
          return MODES[mode].minutes * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [isRunning, mode]);

  const switchMode = (next: keyof typeof MODES) => {
    setMode(next);
    setIsRunning(false);
    setSecondsLeft(MODES[next].minutes * 60);
  };

  const addRitual = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    const val = draft.trim();
    setRituals([...rituals, { id: Date.now(), zh: val, en: val, done: false }]);
    setDraft("");
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-emerald-50/70 via-white to-slate-50 text-slate-900 p-6 md:p-10 font-sans">
      <div className="max-w-4xl mx-auto">
        <header className="flex items-center justify-between mb-8">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center">
              <Brain className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900">
                {zh ? "FocusFlow 心流工作台" : "FocusFlow Studio"}
              </h1>
              <p className="text-xs text-slate-500">
                {zh ? "沉浸式番茄专注时钟与意图清单" : "Mindful Pomodoro & Deep Work Queue"}
              </p>
            </div>
          </div>
          <div className="inline-flex items-center gap-1.5 bg-white border border-emerald-200 px-3 py-1.5 rounded-full text-xs font-semibold text-emerald-700 shadow-2xs">
            <Sparkles className="w-3.5 h-3.5" />
            {zh ? \`今日已完成 \${sessionsDone} 轮专注\` : \`\${sessionsDone} Flow Sessions Today\`}
          </div>
        </header>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
          <div className="md:col-span-7 bg-white rounded-3xl border border-slate-200/80 p-7 shadow-sm">
            <div className="flex justify-center gap-1.5 mb-6 bg-slate-100 p-1 rounded-2xl w-fit mx-auto">
              {(Object.keys(MODES) as Array<keyof typeof MODES>).map((k) => (
                <button
                  key={k}
                  onClick={() => switchMode(k)}
                  className={\`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer \${
                    mode === k ? "bg-white text-slate-900 shadow-xs" : "text-slate-500 hover:text-slate-800"
                  }\`}
                >
                  {zh ? MODES[k].zh : MODES[k].en}
                </button>
              ))}
            </div>

            <TimerRing
              lang={lang}
              secondsLeft={secondsLeft}
              totalSeconds={MODES[mode].minutes * 60}
              isRunning={isRunning}
              onToggle={() => setIsRunning(!isRunning)}
              onReset={() => {
                setIsRunning(false);
                setSecondsLeft(MODES[mode].minutes * 60);
              }}
              accent={MODES[mode].color}
            />
          </div>

          <div className="md:col-span-5 bg-white rounded-3xl border border-slate-200/80 p-6 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Coffee className="w-4 h-4 text-emerald-600" />
                {zh ? "本轮专注目标" : "Session Intentions"}
              </h2>
              <span className="text-xs text-slate-400">
                {rituals.filter((r) => r.done).length}/{rituals.length}
              </span>
            </div>

            <form onSubmit={addRitual} className="flex gap-2 mb-4">
              <input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={zh ? "添加专注事项..." : "Add focus intention..."}
                className="flex-1 text-xs px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 focus:outline-none focus:border-emerald-500"
              />
              <button
                type="submit"
                className="p-2 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 transition cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
            </form>

            <div className="space-y-2">
              {rituals.map((item) => (
                <button
                  key={item.id}
                  onClick={() =>
                    setRituals(rituals.map((r) => (r.id === item.id ? { ...r, done: !r.done } : r)))
                  }
                  className="w-full flex items-center gap-2.5 text-left p-2.5 rounded-xl hover:bg-slate-50 border border-transparent hover:border-slate-200/70 transition cursor-pointer"
                >
                  {item.done ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <Circle className="w-4 h-4 text-slate-300 shrink-0" />
                  )}
                  <span className={\`text-xs font-medium \${item.done ? "line-through text-slate-400" : "text-slate-700"}\`}>
                    {zh ? item.zh : item.en}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
`,
        },
      },
    ],
    messages: [
      {
        id: "msg-ff-user",
        projectId: "showcase-focusflow",
        role: "user",
        content: "创建一个清爽治愈系的番茄钟与深度工作心流工作台，带 SVG 环形倒计时和本轮专注事项清单。",
        createdAt: NOW,
      },
      {
        id: "msg-ff-alex",
        projectId: "showcase-focusflow",
        role: "agent",
        agentId: "alex",
        content: "已完成 **FocusFlow 心流工作台**！支持平滑 SVG 进度环倒计时、三种专注与休息模式切换以及右侧交互式专注清单。",
        artifact: {
          type: "code_diff",
          versionNumber: 1,
          versionTitle: "Version 1: 深度专注环形计时器与心流清单",
          changedFiles: [
            { path: "src/components/TimerRing.tsx", action: "created", lines: 74 },
            { path: "src/App.tsx", action: "created", lines: 138 },
          ],
          highlights: ["平滑 SVG 环形进度倒计时", "深度专注 / 小憩 / 长休一键切换", "交互式今日专注事项队列"],
        },
        versionId: "ver-focusflow-1",
        versionNumber: 1,
        createdAt: NOW,
      },
    ],
  },
  {
    project: {
      id: "showcase-neonsynth",
      title: "MemoryMatrix — 赛博霓虹记忆矩阵街机",
      description:
        "支持关卡递进难度、节点闪烁记忆与本地最高分持久化的赛博风网页益智小游戏。",
      category: "Game",
      mode: "engineer",
      theme: "midnight-violet",
      isPublic: true,
      isFeatured: true,
      publishedSlug: "memory-matrix-arcade",
      publishedVersionId: "ver-neonsynth-1",
      currentVersionId: "ver-neonsynth-1",
      remixedFromId: null,
      viewCount: 487,
      remixCount: 41,
      seoTitle: "MemoryMatrix — 赛博霓虹记忆矩阵网页小游戏",
      seoDescription: "在逐级递增的 4x4 霓虹矩阵中挑战你的瞬时空间记忆力。",
      authorName: "Atoms Showcase",
      createdAt: NOW,
      updatedAt: NOW,
    },
    versions: [
      {
        id: "ver-neonsynth-1",
        projectId: "showcase-neonsynth",
        versionNumber: 1,
        title: "Version 1: 赛博霓虹记忆矩阵可玩版",
        summary: "实现 4x4 矩阵闪烁记忆与点选验证循环、关卡自动晋级与本地最高分记录。",
        entryFile: "src/App.tsx",
        createdAt: NOW,
        files: {
          "src/utils/i18n.ts": SHOWCASE_I18N_HELPER,
          "src/App.tsx": `import React, { useState, useEffect, useCallback } from "react";
import { Gamepad2, Trophy, Zap, RotateCcw, Sparkles } from "lucide-react";
import { useShowcaseLang } from "./utils/i18n";

type Phase = "idle" | "memorize" | "guess" | "won" | "lost";

export default function App() {
  const lang = useShowcaseLang();
  const zh = lang === "zh";

  const [level, setLevel] = useState(1);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [targets, setTargets] = useState<number[]>([]);
  const [picked, setPicked] = useState<number[]>([]);
  const [phase, setPhase] = useState<Phase>("idle");

  useEffect(() => {
    try {
      setBest(Number(localStorage.getItem("mm_best") || 0));
    } catch {}
  }, []);

  const gridSize = 16;
  const targetCount = Math.min(3 + level, 9);

  const startRound = useCallback((lvl: number) => {
    const count = Math.min(3 + lvl, 9);
    const pool = Array.from({ length: gridSize }, (_, i) => i);
    const chosen: number[] = [];
    while (chosen.length < count) {
      const idx = Math.floor(Math.random() * pool.length);
      chosen.push(pool.splice(idx, 1)[0]);
    }
    setTargets(chosen);
    setPicked([]);
    setPhase("memorize");
  }, []);

  useEffect(() => {
    if (phase !== "memorize") return;
    const t = setTimeout(() => setPhase("guess"), 1300);
    return () => clearTimeout(t);
  }, [phase]);

  const handleCellClick = (index: number) => {
    if (phase !== "guess" || picked.includes(index)) return;
    const nextPicked = [...picked, index];
    setPicked(nextPicked);

    if (!targets.includes(index)) {
      setPhase("lost");
      return;
    }

    const gained = 25 * level;
    const nextScore = score + gained;
    setScore(nextScore);
    if (nextScore > best) {
      setBest(nextScore);
      try {
        localStorage.setItem("mm_best", String(nextScore));
      } catch {}
    }

    if (nextPicked.length === targets.length) {
      setPhase("won");
      setTimeout(() => {
        const nextLevel = level + 1;
        setLevel(nextLevel);
        startRound(nextLevel);
      }, 900);
    }
  };

  const resetGame = () => {
    setLevel(1);
    setScore(0);
    startRound(1);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center p-6 font-sans">
      <div className="w-full max-w-md bg-slate-900/90 border border-indigo-500/30 rounded-3xl p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 flex items-center justify-center">
              <Gamepad2 className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight">
                {zh ? "MemoryMatrix 记忆矩阵" : "MemoryMatrix"}
              </h1>
              <p className="text-[11px] text-indigo-300">
                {zh ? "赛博神经瞬时记忆挑战" : "Neural Pattern Arcade"}
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 bg-slate-800 px-2.5 py-1 rounded-full text-amber-300 text-xs font-semibold">
            <Trophy className="w-3.5 h-3.5" /> {best}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2 mb-5 text-center">
          <div className="bg-slate-800/80 rounded-2xl p-2.5">
            <div className="text-[10px] uppercase text-slate-400">{zh ? "当前关卡" : "Level"}</div>
            <div className="text-lg font-bold text-indigo-400">{level}</div>
          </div>
          <div className="bg-slate-800/80 rounded-2xl p-2.5">
            <div className="text-[10px] uppercase text-slate-400">{zh ? "总得分" : "Score"}</div>
            <div className="text-lg font-bold text-emerald-400">{score}</div>
          </div>
          <div className="bg-slate-800/80 rounded-2xl p-2.5">
            <div className="text-[10px] uppercase text-slate-400">{zh ? "发光节点" : "Nodes"}</div>
            <div className="text-lg font-bold text-pink-400">{targetCount}</div>
          </div>
        </div>

        <div className="grid grid-cols-4 gap-2.5 mb-5">
          {Array.from({ length: gridSize }, (_, i) => {
            const isTarget = targets.includes(i);
            const isPicked = picked.includes(i);
            let cellStyle = "bg-slate-800 hover:bg-slate-700 border-slate-700";

            if (phase === "memorize" && isTarget) {
              cellStyle = "bg-indigo-500 border-indigo-300 shadow-lg shadow-indigo-500/40 scale-[1.03]";
            } else if (isPicked && isTarget) {
              cellStyle = "bg-emerald-500 border-emerald-300 shadow-md shadow-emerald-500/30";
            } else if (phase === "lost" && isPicked && !isTarget) {
              cellStyle = "bg-rose-500 border-rose-300";
            } else if (phase === "lost" && isTarget) {
              cellStyle = "bg-indigo-500/50 border-indigo-400/50";
            }

            return (
              <button
                key={i}
                onClick={() => handleCellClick(i)}
                className={\`aspect-square rounded-2xl border transition-all duration-200 cursor-pointer \${cellStyle}\`}
              />
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-slate-300 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
            <span>
              {phase === "idle" && (zh ? "点击右侧按钮开始闪烁矩阵" : "Press Start to flash pattern")}
              {phase === "memorize" && (zh ? "请记住所有亮起的紫色方块..." : "Memorize the glowing nodes...")}
              {phase === "guess" && (zh ? "请依次点击刚才亮起的方块！" : "Tap all glowing node positions!")}
              {phase === "won" && (zh ? "完美破解！即将进入下一关..." : "Matrix cleared! Next level...")}
              {phase === "lost" && (zh ? "点错节点啦！再来一局" : "Wrong node! Try again.")}
            </span>
          </p>
          <button
            onClick={resetGame}
            className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold px-4 py-2 rounded-xl transition cursor-pointer shrink-0"
          >
            {phase === "idle" ? <Zap className="w-3.5 h-3.5" /> : <RotateCcw className="w-3.5 h-3.5" />}
            {phase === "idle" ? (zh ? "开始挑战" : "Start Game") : (zh ? "重新开始" : "Restart")}
          </button>
        </div>
      </div>
    </div>
  );
}
`,
        },
      },
    ],
    messages: [
      {
        id: "msg-mm-user",
        projectId: "showcase-neonsynth",
        role: "user",
        content: "做一个酷炫的赛博霓虹风格网页记忆矩阵闯关小游戏，带关卡递增和最高分持久化。",
        createdAt: NOW,
      },
      {
        id: "msg-mm-alex",
        projectId: "showcase-neonsynth",
        role: "agent",
        agentId: "alex",
        content: "已在工程师模式下极速构建 **MemoryMatrix 记忆矩阵**！点击右侧预览中的 **开始挑战** 即可体验逐级递增的记忆闯关。",
        artifact: {
          type: "code_diff",
          versionNumber: 1,
          versionTitle: "Version 1: 赛博霓虹记忆矩阵可玩版",
          changedFiles: [{ path: "src/App.tsx", action: "created", lines: 158 }],
          highlights: ["4x4 霓虹矩阵闪烁记忆与点选判定", "关卡难度自动晋级", "最高分 LocalStorage 持久化"],
        },
        versionId: "ver-neonsynth-1",
        versionNumber: 1,
        createdAt: NOW,
      },
    ],
  },
];

// English translations for pre-seeded messages so switching 中文 <-> English translates showcase chats live!
export const SEED_MESSAGES_EN: Record<
  string,
  {
    content: string;
    stepsLabels?: string[];
    artifact?: ArtifactCard;
  }
> = {
  "msg-pb-user": {
    content:
      "Build a SaaS Sprint & MRR Cockpit called PulseBoard where founders can switch 7D/30D/90D revenue charts, monitor sprint velocity, and manage deliverables across a Kanban board.",
  },
  "msg-pb-mike": {
    content:
      "Got it! Assembling the specialist team to ship **PulseBoard**. Emma will structure the SaaS metrics & Kanban requirements, Bob will design a modular multi-file state schema with `localStorage` persistence, and Alex will build the interactive cockpit.",
    stepsLabels: [
      "Analyze founder dashboard workflow",
      "Assign PRD & Design System to Emma",
      "Assign Component Architecture to Bob & Alex",
    ],
  },
  "msg-pb-emma": {
    content:
      "I've defined the product specification for **PulseBoard** focusing on executive KPI clarity and single-click Kanban task progression.",
    artifact: {
      type: "prd",
      appName: "PulseBoard Cockpit",
      positioning: "Unified MRR pulse & sprint deliverable tracker for high-velocity AI teams.",
      targetUsers: "Startup founders, PMs, and AI-native engineering squads",
      coreFeatures: [
        "Timeframe-switchable MRR bar chart (7D / 30D / 90D)",
        "Real-time story-point velocity gauge linked to Kanban state",
        "3-column interactive Kanban (Backlog, In Flight, Shipped) with persistent storage",
      ],
      designSystem: {
        vibe: "Clean Light SaaS with dark contrast velocity widget",
        primaryColor: "#2563EB",
        surfaceStyle: "Rounded 16px cards on #F8FAFC canvas",
      },
    },
  },
  "msg-pb-bob": {
    content:
      "Architecture ready. Splitting domain seed data, the KPI analytics header, and the persistent Kanban controller into clean modular TypeScript files.",
    artifact: {
      type: "architecture",
      techStack: ["React 19", "TypeScript", "Tailwind CSS", "Lucide Icons", "LocalStorage"],
      stateStrategy: "Top-level React state synced automatically with browser LocalStorage.",
      filePlan: [
        { path: "src/data/initialData.ts", purpose: "Typed task models & multi-horizon MRR series" },
        { path: "src/components/MetricsPanel.tsx", purpose: "Interactive MRR bar chart & dark sprint velocity card" },
        { path: "src/App.tsx", purpose: "Main layout, task creation form, and 3-stage Kanban board" },
      ],
    },
  },
  "msg-pb-alex": {
    content:
      "**PulseBoard** is live in the App Viewer! Try switching between **7D / 30D / 90D** revenue views, adding a deliverable, or clicking **Advance** on any card to watch Sprint Velocity update live. You can also toggle **Select element** below the preview to visually tweak any block.",
    stepsLabels: [
      "Created src/data/initialData.ts",
      "Created src/components/MetricsPanel.tsx",
      "Created src/App.tsx & verified live preview",
    ],
    artifact: {
      type: "code_diff",
      versionNumber: 1,
      versionTitle: "Version 1: Full-stack Sprint & Revenue Cockpit",
      changedFiles: [
        { path: "src/data/initialData.ts", action: "created", lines: 52 },
        { path: "src/components/MetricsPanel.tsx", action: "created", lines: 92 },
        { path: "src/App.tsx", action: "created", lines: 176 },
      ],
      highlights: [
        "Interactive 7D/30D/90D MRR chart with animated bar transitions",
        "Live story-point velocity calculation tied to Kanban cards",
        "Persistent task creation, status cycling, and demo reset",
      ],
    },
  },
  "msg-ff-user": {
    content:
      "Create a calm, aesthetic Pomodoro & Deep Work ritual studio with an animated SVG countdown ring and task intentions queue.",
  },
  "msg-ff-alex": {
    content:
      "Built **FocusFlow Studio** with a smooth SVG progress ring, 3 flow presets (Deep Focus, Short Break, Long Recharge), and an interactive session intentions checklist.",
    artifact: {
      type: "code_diff",
      versionNumber: 1,
      versionTitle: "Version 1: Deep Work Timer & Ritual Queue",
      changedFiles: [
        { path: "src/components/TimerRing.tsx", action: "created", lines: 74 },
        { path: "src/App.tsx", action: "created", lines: 138 },
      ],
      highlights: [
        "Animated SVG circular countdown",
        "Focus / Break preset switcher",
        "Interactive intention checklist",
      ],
    },
  },
  "msg-mm-user": {
    content:
      "Make a sleek cyberpunk browser memory matrix game with escalating levels and high-score tracking.",
  },
  "msg-mm-alex": {
    content:
      "Shipped **MemoryMatrix** in Engineer Mode! Click **Start Game** in the preview to test your pattern recall across escalating levels.",
    artifact: {
      type: "code_diff",
      versionNumber: 1,
      versionTitle: "Version 1: Playable Cyber Pattern Arcade",
      changedFiles: [{ path: "src/App.tsx", action: "created", lines: 158 }],
      highlights: [
        "4x4 neon matrix flash & recall loop",
        "Auto-advancing difficulty levels",
        "Persistent high score",
      ],
    },
  },
};
