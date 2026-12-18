"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Sparkles,
  GitFork,
  Eye,
  ArrowUpRight,
  KeyRound,
  Layers,
  Gamepad2,
  BarChart3,
  Globe,
  Loader2,
  CheckCircle2,
  Trash2,
} from "lucide-react";
import { AGENT_LIST, THEME_PRESETS } from "@/lib/agents";
import {
  AgentId,
  BuildIntent,
  CustomLlmConfig,
  Project,
  WorkspaceMode,
} from "@/lib/types";
import { PromptComposer } from "@/components/PromptComposer";
import {
  ApiSettingsModal,
  loadSavedLlmConfig,
} from "@/components/ApiSettingsModal";
import {
  LanguageSwitcher,
  SEED_PROJECT_I18N,
  useI18n,
} from "@/lib/i18n";

const QUICK_IDEAS = {
  zh: [
    {
      label: "SaaS 客户与销售漏斗看板",
      icon: BarChart3,
      prompt:
        "构建一个现代 SaaS 销售商机漏斗与营收看板，支持按阶段筛选商机、统计总签约金额与赢单率指标卡，以及弹窗新增客户商机并本地持久化。",
    },
    {
      label: "AI 记忆闪卡学习工作台",
      icon: Layers,
      prompt:
        "创建一个交互式间隔重复闪卡学习工作台，支持卡片翻转查看答案、卡组切换、掌握度进度条以及自定义新增闪卡功能。",
    },
    {
      label: "精品独立品牌电商页",
      icon: Globe,
      prompt:
        "设计一个极简精品咖啡与器具独立站电商页面，包含分类筛选、侧边滑出购物车、组合套装折扣自动计算与结算预览。",
    },
    {
      label: "霓虹反应力街机小游戏",
      icon: Gamepad2,
      prompt:
        "做一个让人上瘾的赛博霓虹网格反应力与连击网页小游戏，带难度等级、倒计时、得分特效与本地最高分排行榜。",
    },
  ],
  en: [
    {
      label: "SaaS CRM & Deal Pipeline",
      icon: BarChart3,
      prompt:
        "Build a modern SaaS Deal Pipeline & Revenue Tracker with stage filtering, deal value summary cards, win-rate gauge, and quick modal to add deals.",
    },
    {
      label: "AI Flashcard Study Studio",
      icon: Layers,
      prompt:
        "Create an interactive Spaced-Repetition Flashcard Studio with flip interaction, deck selector, mastery progress bar, and custom card creator.",
    },
    {
      label: "Indie Brand Storefront",
      icon: Globe,
      prompt:
        "Design a minimalist artisan coffee & gear e-commerce storefront with category tabs, slide-over shopping cart, bundle discount calculator, and checkout preview.",
    },
    {
      label: "Neon Reflex Mini-Game",
      icon: Gamepad2,
      prompt:
        "Build an addictive neon cyber-grid reaction & combo browser game with difficulty tiers, countdown clock, score popups, and persistent leaderboard.",
    },
  ],
};

export default function HomePage() {
  const router = useRouter();
  const { locale, t, agentMeta } = useI18n();

  const [projects, setProjects] = useState<Project[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [creating, setCreating] = useState(false);
  const [remixingId, setRemixingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState("All");
  const [hoveredAgent, setHoveredAgent] = useState<AgentId | null>(null);

  const [mode, setMode] = useState<WorkspaceMode>("team");
  const [intent, setIntent] = useState<BuildIntent>("build");
  const [deepResearch, setDeepResearch] = useState(false);
  const [raceMode, setRaceMode] = useState(false);
  const [theme, setTheme] = useState("atoms-blue");

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [serverLlm, setServerLlm] = useState<{
    configured: boolean;
    baseUrl: string;
    model: string;
  } | null>(null);
  const [customLlm, setCustomLlm] = useState<CustomLlmConfig>({});

  useEffect(() => {
    setCustomLlm(loadSavedLlmConfig());
    fetch("/api/projects")
      .then((r) => r.json())
      .then((d) => setProjects(d.projects || []))
      .finally(() => setLoadingProjects(false));

    fetch("/api/llm-status")
      .then((r) => r.json())
      .then((d) => setServerLlm(d))
      .catch(() => {});
  }, []);

  const isLlmReady = Boolean(customLlm.apiKey || serverLlm?.configured);

  const handleStartBuild = async (promptText: string) => {
    if (!promptText.trim() || creating) return;
    setCreating(true);
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: locale === "zh" ? "新建 Atoms 应用" : "New Atoms Project",
          description: promptText.slice(0, 140),
          mode,
          theme,
        }),
      });
      const data = await res.json();
      if (data.project?.id) {
        sessionStorage.setItem(
          `atoms_autostart_${data.project.id}`,
          JSON.stringify({
            prompt: promptText,
            mode,
            intent,
            deepResearch,
            raceMode,
          })
        );
        router.push(`/project/${data.project.id}`);
      } else {
        setCreating(false);
      }
    } catch {
      setCreating(false);
    }
  };

  const handleRemix = async (e: React.MouseEvent, projectId: string) => {
    e.stopPropagation();
    if (remixingId) return;
    setRemixingId(projectId);
    try {
      const res = await fetch(`/api/projects/${projectId}/remix`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale }),
      });
      const data = await res.json();
      if (data.project?.id) {
        router.push(`/project/${data.project.id}`);
      }
    } finally {
      setRemixingId(null);
    }
  };

  const handleDeleteProject = async (
    e: React.MouseEvent,
    projectId: string
  ) => {
    e.stopPropagation();
    if (deletingId) return;
    if (!window.confirm(t("deleteProjectConfirm"))) return;
    setDeletingId(projectId);
    try {
      const res = await fetch(`/api/projects/${projectId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setProjects((prev) => prev.filter((p) => p.id !== projectId));
      }
    } finally {
      setDeletingId(null);
    }
  };

  const categoryItems = [
    { key: "All", label: t("catAll") },
    { key: "My Builds", label: t("catMyBuilds") },
    { key: "Productivity", label: t("catProductivity") },
    { key: "Website", label: t("catWebsite") },
    { key: "Game", label: t("catGame") },
  ];

  const categoryLabelMap: Record<string, string> = {
    Productivity: t("catProductivity"),
    Website: t("catWebsite"),
    Game: t("catGame"),
    "Data Analysis": t("catDataAnalysis"),
    "E-commerce": t("catEcommerce"),
    Creative: t("catCreative"),
  };

  const filteredProjects = projects.filter((p) => {
    if (activeCategory === "All") return true;
    if (activeCategory === "My Builds") return !p.isFeatured;
    return p.category.toLowerCase() === activeCategory.toLowerCase();
  });

  const starterList = QUICK_IDEAS[locale];

  return (
    <div className="min-h-screen bg-[#FFFFFF] text-[#111827] font-sans">
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto h-16 px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-8">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-[#3B66F5] flex items-center justify-center shadow-xs">
                <svg
                  className="w-4.5 h-4.5 text-white"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                >
                  <circle cx="12" cy="12" r="3" />
                  <ellipse
                    cx="12"
                    cy="12"
                    rx="10"
                    ry="4.5"
                    transform="rotate(30 12 12)"
                  />
                  <ellipse
                    cx="12"
                    cy="12"
                    rx="10"
                    ry="4.5"
                    transform="rotate(-30 12 12)"
                  />
                </svg>
              </div>
              <span className="text-lg font-extrabold tracking-tight text-slate-900">
                Atoms
              </span>
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-blue-50 text-[#3B66F5] border border-blue-200">
                Studio
              </span>
            </div>

            <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
              <a href="#discover" className="hover:text-slate-900 transition">
                {t("navDiscover")}
              </a>
              <a href="#ai-team" className="hover:text-slate-900 transition">
                {t("navAiTeam")}
              </a>
              <button
                onClick={() => {
                  setActiveCategory("My Builds");
                  document
                    .getElementById("discover")
                    ?.scrollIntoView({ behavior: "smooth" });
                }}
                className="hover:text-slate-900 transition cursor-pointer"
              >
                {t("navMyProjects")}
              </button>
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <LanguageSwitcher />

            <button
              onClick={() => setSettingsOpen(true)}
              className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-1.5 rounded-full border transition cursor-pointer ${
                isLlmReady
                  ? "bg-emerald-50/80 text-emerald-700 border-emerald-200 hover:bg-emerald-100/70"
                  : "bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100"
              }`}
            >
              {isLlmReady ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <KeyRound className="w-3.5 h-3.5 text-amber-600" />
              )}
              <span className="hidden sm:inline">
                {isLlmReady
                  ? `${t("engineReady")} (${
                      customLlm.model || serverLlm?.model || "LLM"
                    })`
                  : t("configureApiKey")}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden pt-12 pb-16 px-4 sm:px-6 bg-gradient-to-b from-[#F5F7FF] via-[#FAFBFD] to-white">
        <div className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[780px] h-[340px] rounded-full bg-gradient-to-r from-blue-400/15 via-indigo-400/15 to-pink-400/10 blur-3xl" />

        <div className="max-w-3xl mx-auto text-center relative z-10">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white border border-slate-200/90 shadow-2xs text-xs font-semibold text-slate-700 mb-6">
            <Sparkles className="w-3.5 h-3.5 text-[#3B66F5]" />
            <span>{t("heroBadge")}</span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-slate-950 leading-[1.16]">
            {t("heroTitle1")}
            <span className="bg-gradient-to-r from-[#3B66F5] to-indigo-600 bg-clip-text text-transparent">
              {t("heroTitle2")}
            </span>
          </h1>

          <p className="mt-4 text-sm sm:text-base text-slate-600 max-w-2xl mx-auto leading-relaxed">
            {t("heroSubtitle")}
          </p>

          {/* Meet Your AI Team Avatar Strip */}
          <div id="ai-team" className="mt-7 mb-5 flex flex-col items-center">
            <div className="flex items-center justify-center flex-wrap gap-2">
              {AGENT_LIST.map((agent) => {
                const meta = agentMeta(agent.id);
                return (
                  <div
                    key={agent.id}
                    onMouseEnter={() => setHoveredAgent(agent.id)}
                    onMouseLeave={() => setHoveredAgent(null)}
                    className={`relative inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-semibold transition select-none bg-white shadow-2xs hover:-translate-y-0.5 ${agent.badgeBg} ${agent.badgeText}`}
                  >
                    <span>{agent.avatarEmoji}</span>
                    <span>{agent.name}</span>
                    <span className="text-[10px] opacity-70 font-medium">
                      · {meta.shortRole}
                    </span>
                  </div>
                );
              })}
            </div>
            {hoveredAgent && (
              <p className="text-xs text-slate-500 mt-2 h-4 transition-all">
                {agentMeta(hoveredAgent).tagline}
              </p>
            )}
          </div>

          {/* Floating Hero Composer */}
          <div className="mt-4 text-left">
            <PromptComposer
              variant="hero"
              mode={mode}
              onModeChange={setMode}
              intent={intent}
              onIntentChange={setIntent}
              deepResearch={deepResearch}
              onDeepResearchChange={setDeepResearch}
              raceMode={raceMode}
              onRaceModeChange={setRaceMode}
              theme={theme}
              onThemeChange={setTheme}
              disabled={creating}
              placeholder={t("heroPlaceholder")}
              onSubmit={handleStartBuild}
            />
          </div>

          {creating && (
            <div className="mt-3 inline-flex items-center gap-2 text-xs font-semibold text-[#3B66F5]">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              {t("startingWorkspace")}
            </div>
          )}

          {/* Quick Starter Pills */}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            {starterList.map((idea) => {
              const Icon = idea.icon;
              return (
                <button
                  key={idea.label}
                  type="button"
                  disabled={creating}
                  onClick={() => handleStartBuild(idea.prompt)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white hover:bg-blue-50/60 border border-slate-200 hover:border-blue-300 text-xs font-medium text-slate-700 hover:text-[#3B66F5] shadow-2xs transition cursor-pointer"
                >
                  <Icon className="w-3.5 h-3.5 text-[#3B66F5]" />
                  <span>{idea.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Discover & Showcase Section */}
      <section id="discover" className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-7">
          <div>
            <h2 className="text-2xl font-extrabold tracking-tight text-slate-900">
              {t("discoverTitle")}
            </h2>
            <p className="text-sm text-slate-500 mt-1">
              {t("discoverSubtitle")}
            </p>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {categoryItems.map((cat) => (
              <button
                key={cat.key}
                onClick={() => setActiveCategory(cat.key)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
                  activeCategory === cat.key
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 hover:bg-slate-200/80 text-slate-600"
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>

        {loadingProjects ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-72 rounded-3xl bg-slate-100 animate-pulse"
              />
            ))}
          </div>
        ) : filteredProjects.length === 0 ? (
          <div className="text-center py-16 bg-slate-50 rounded-3xl border border-dashed border-slate-200">
            <p className="text-sm font-medium text-slate-600">
              {t("emptyCategoryTitle")}
            </p>
            <p className="text-xs text-slate-400 mt-1">
              {t("emptyCategorySub")}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredProjects.map((proj) => {
              const preset =
                THEME_PRESETS.find((tItem) => tItem.id === proj.theme) ||
                THEME_PRESETS[0];
              const seedI18n = SEED_PROJECT_I18N[proj.id];
              const displayTitle = seedI18n
                ? locale === "zh"
                  ? seedI18n.zhTitle
                  : seedI18n.enTitle
                : locale === "zh"
                ? proj.title.replace(/\s*\(Remix\)$/i, "（复刻）")
                : proj.title.replace(/（复刻）$/, " (Remix)");
              const displayDesc = seedI18n
                ? locale === "zh"
                  ? seedI18n.zhDesc
                  : seedI18n.enDesc
                : proj.description;
              const displayCat =
                categoryLabelMap[proj.category] || proj.category;

              return (
                <div
                  key={proj.id}
                  onClick={() => router.push(`/project/${proj.id}`)}
                  className="group bg-white rounded-3xl border border-slate-200/90 hover:border-blue-300 shadow-xs hover:shadow-xl transition-all duration-300 overflow-hidden flex flex-col cursor-pointer"
                >
                  <div
                    className="h-44 p-5 relative flex flex-col justify-between overflow-hidden"
                    style={{
                      background: `linear-gradient(135deg, ${preset.primary}18 0%, ${preset.secondary} 100%)`,
                    }}
                  >
                    <div className="flex items-center justify-between relative z-10">
                      <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-white/90 text-slate-800 shadow-2xs">
                        {displayCat}
                      </span>
                      <span className="text-[10px] font-semibold uppercase tracking-wider px-2.5 py-1 rounded-full bg-slate-900/80 text-white">
                        {proj.mode === "team"
                          ? t("teamMode")
                          : t("engineerMode")}
                      </span>
                    </div>

                    <div className="bg-white/95 backdrop-blur-xs rounded-2xl border border-slate-200/80 p-3.5 shadow-md transform group-hover:-translate-y-1 transition duration-300">
                      <div className="flex items-center gap-1.5 mb-2">
                        <span className="w-2 h-2 rounded-full bg-rose-400" />
                        <span className="w-2 h-2 rounded-full bg-amber-400" />
                        <span className="w-2 h-2 rounded-full bg-emerald-400" />
                        <span className="ml-2 text-[10px] font-mono text-slate-400 truncate">
                          {proj.publishedSlug
                            ? `${proj.publishedSlug}.atoms.app`
                            : "workspace.atoms.app"}
                        </span>
                      </div>
                      <div className="text-xs font-bold text-slate-900 truncate">
                        {displayTitle}
                      </div>
                      <div className="mt-1.5 flex items-center gap-1.5">
                        {preset.preview.map((c, idx) => (
                          <span
                            key={idx}
                            className="h-1.5 flex-1 rounded-full"
                            style={{ backgroundColor: c }}
                          />
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="p-5 flex-1 flex flex-col justify-between">
                    <div>
                      <h3 className="text-base font-bold text-slate-900 group-hover:text-[#3B66F5] transition line-clamp-1">
                        {displayTitle}
                      </h3>
                      <p className="text-xs text-slate-500 mt-1.5 line-clamp-2 leading-relaxed">
                        {displayDesc}
                      </p>
                    </div>

                    <div className="flex items-center justify-between mt-5 pt-3.5 border-t border-slate-100">
                      <div className="flex items-center gap-3 text-xs text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <Eye className="w-3.5 h-3.5" /> {proj.viewCount}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <GitFork className="w-3.5 h-3.5" /> {proj.remixCount}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {!proj.isFeatured && (
                          <button
                            type="button"
                            onClick={(e) => handleDeleteProject(e, proj.id)}
                            disabled={deletingId === proj.id}
                            title={t("deleteBtn")}
                            className="p-1.5 rounded-full text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                          >
                            {deletingId === proj.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => handleRemix(e, proj.id)}
                          disabled={remixingId === proj.id}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold bg-[#3B66F5] hover:bg-[#2F56DF] text-white shadow-2xs transition cursor-pointer"
                        >
                          {remixingId === proj.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <GitFork className="w-3 h-3" />
                          )}
                          <span>{t("remix")}</span>
                        </button>
                        <span className="p-1.5 rounded-full bg-slate-100 text-slate-600 group-hover:bg-blue-50 group-hover:text-[#3B66F5] transition">
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Dark Charcoal Footer with Language Switcher (like atoms.dev) */}
      <footer className="bg-[#18181B] text-slate-400 py-10 px-4 sm:px-6 mt-12">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-2.5 text-white font-bold">
            <span className="w-6 h-6 rounded-lg bg-[#3B66F5] inline-flex items-center justify-center text-[11px]">
              A
            </span>
            <span>Atoms Studio</span>
          </div>
          <div className="flex items-center gap-4">
            <span>{t("footerTagline")}</span>
            <LanguageSwitcher dark />
          </div>
        </div>
      </footer>

      <ApiSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        serverStatus={serverLlm}
        onConfigUpdated={(cfg) => setCustomLlm(cfg)}
      />
    </div>
  );
}
