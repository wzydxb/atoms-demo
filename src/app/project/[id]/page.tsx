"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  History,
  Eye,
  Code2,
  LayoutDashboard,
  Download,
  Rocket,
  GitFork,
  KeyRound,
  Loader2,
  Check,
  ExternalLink,
  RotateCcw,
  Square,
  AlertTriangle,
  Wrench,
  Sparkles,
  Pin,
  Globe,
} from "lucide-react";
import { AGENTS } from "@/lib/agents";
import {
  AgentId,
  AgentStep,
  BuildIntent,
  ChatMessage,
  CustomLlmConfig,
  ProjectDetail,
  RaceArtifact,
  FusionArtifact,
  RaceCandidate,
  VisualEditPin,
  WorkspaceMode,
} from "@/lib/types";
import { StreamEvent } from "@/lib/agent-orchestrator";
import type { RaceStreamEvent, RunRaceInput } from "@/lib/race-orchestrator";
import { AppViewer } from "@/components/AppViewer";
import { FusionWorkbench, type FusionSource } from "@/components/FusionWorkbench";
import { RaceArena } from "@/components/RaceArena";
import { buildRaceRetryRequest } from "@/lib/race-retry";
import { recoverPendingRace } from "@/lib/race-recovery";
import { resolveCodeSource, shouldCompareCode, type CodeSourceSelection } from "@/lib/code-source";
import { CodeWorkspace } from "@/components/CodeWorkspace";
import { PromptComposer } from "@/components/PromptComposer";
import { ArtifactRenderer, StepsAccordion } from "@/components/ArtifactCards";
import {
  ApiSettingsModal,
  loadSavedLlmConfig,
} from "@/components/ApiSettingsModal";
import { downloadProjectAsZip } from "@/lib/export-zip";
import {
  LanguageSwitcher,
  Locale,
  SEED_PROJECT_I18N,
  useI18n,
} from "@/lib/i18n";
import { SEED_MESSAGES_EN } from "@/lib/seed-projects";
import { InlineMarkdown } from "@/components/InlineMarkdown";

function localizeMessageForDisplay(
  msg: ChatMessage,
  locale: Locale
): ChatMessage {
  if (locale === "en" && SEED_MESSAGES_EN[msg.id]) {
    const enPatch = SEED_MESSAGES_EN[msg.id];
    return {
      ...msg,
      content: enPatch.content,
      steps:
        msg.steps && enPatch.stepsLabels
          ? msg.steps.map((s, i) => ({
              ...s,
              label: enPatch.stepsLabels?.[i] || s.label,
            }))
          : msg.steps,
      artifact: enPatch.artifact || msg.artifact,
    };
  }

  // Dynamic bidirectional translation for system Remix & Revert messages
  if (locale === "zh") {
    const remixEn = msg.content.match(
      /^Remixed \*\*(.+?)\*\* into your workspace!/
    );
    if (remixEn) {
      return {
        ...msg,
        content: `已将 **${remixEn[1]}** 复刻到你的专属工作台！全部源码已载入 **Version 1**。直接在下方告诉团队你想定制的新功能，或点击预览下方的 **点选元素** 对任意组件做可视化微调。`,
      };
    }
    const revertEn = msg.content.match(
      /^Reverted workspace active state back to \*\*Version (\d+)\*\* \((.+)\)\.$/
    );
    if (revertEn) {
      return {
        ...msg,
        content: `已将工作台回滚至 **Version ${revertEn[1]}**（${revertEn[2]}）。`,
      };
    }
  } else {
    const remixZh = msg.content.match(/^已将 \*\*(.+?)\*\* 复刻到你的专属工作台！/);
    if (remixZh) {
      return {
        ...msg,
        content: `Remixed **${remixZh[1]}** into your workspace! All source files are loaded in **Version 1**. Tell the team what you'd like to customize, or use **Select element** below the preview to visually edit any component.`,
      };
    }
    const revertZh = msg.content.match(
      /^已将工作台回滚至 \*\*Version (\d+)\*\*（(.+)）。$/
    );
    if (revertZh) {
      return {
        ...msg,
        content: `Reverted workspace active state back to **Version ${revertZh[1]}** (${revertZh[2]}).`,
      };
    }
  }

  return msg;
}

export default function ProjectWorkspacePage() {
  const params = useParams<{ id: string }>();
  const projectId = params.id;
  const router = useRouter();
  const { locale, t, agentMeta } = useI18n();

  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"preview" | "code" | "overview">(
    "preview"
  );

  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");

  const [mode, setMode] = useState<WorkspaceMode>("team");
  const [intent, setIntent] = useState<BuildIntent>("build");
  const [deepResearch, setDeepResearch] = useState(false);
  const [raceMode, setRaceMode] = useState(false);
  const [codeSourceSelection, setCodeSourceSelection] = useState<CodeSourceSelection>(null);
  const [fusionDialog, setFusionDialog] = useState<{ source: FusionSource; draft?: { messageId: string; artifact: FusionArtifact } } | null>(null);
  const [visualPins, setVisualPins] = useState<VisualEditPin[]>([]);

  // Active Race Arena state (when streaming a race or comparing candidates)
  const [activeRace, setActiveRace] = useState<{
    candidates: RaceCandidate[];
    prompt: string;
    messageId?: string;
    selectedLaneId?: "A" | "B";
  } | null>(null);
  const [selectingWinnerLane, setSelectingWinnerLane] = useState<
    "A" | "B" | null
  >(null);

  const [isStreaming, setIsStreaming] = useState(false);
  const [liveStatus, setLiveStatus] = useState<{
    agentId: AgentId;
    statusText: string;
    steps: AgentStep[];
  } | null>(null);
  const [streamingFile, setStreamingFile] = useState<string | null>(null);
  const [streamError, setStreamError] = useState<{
    message: string;
    missingKey?: boolean;
  } | null>(null);

  const [runtimeError, setRuntimeError] = useState<{
    errorMessage: string;
    stack?: string;
  } | null>(null);

  const [showHistory, setShowHistory] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [justPublishedSlug, setJustPublishedSlug] = useState<string | null>(
    null
  );
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [serverLlm, setServerLlm] = useState<{
    configured: boolean;
    baseUrl: string;
    model: string;
  } | null>(null);
  const [customLlm, setCustomLlm] = useState<CustomLlmConfig>({});

  const chatEndRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const autoStartedRef = useRef(false);
  const raceHydratedProjectRef = useRef<string | null>(null);

  const fetchProject = useCallback(async () => {
    const res = await fetch(`/api/projects/${projectId}`);
    if (!res.ok) {
      setLoading(false);
      return null;
    }
    const data = await res.json();
    const detail = data.project as ProjectDetail;
    setProject(detail);
    if (raceHydratedProjectRef.current !== projectId && !abortRef.current) {
      raceHydratedProjectRef.current = projectId;
      const recovered = recoverPendingRace(detail.messages);
      setActiveRace(recovered);
      setRaceMode(Boolean(recovered));
    }
    setTitleDraft(detail.title);
    setMode(detail.mode || "team");
    setLoading(false);
    return detail;
  }, [projectId]);

  useEffect(() => {
    setCustomLlm(loadSavedLlmConfig());
    fetch("/api/llm-status")
      .then((r) => r.json())
      .then((d) => setServerLlm(d))
      .catch(() => {});
  }, []);

  const sendTurn = useCallback(
    async (opts: {
      prompt: string;
      overrideMode?: WorkspaceMode;
      overrideIntent?: BuildIntent;
      overrideResearch?: boolean;
      pins?: VisualEditPin[];
      errorContext?: { errorMessage: string; stack?: string };
      skipUserMessage?: boolean;
      isAutoContinuation?: boolean;
    }) => {
      if (isStreaming && !opts.isAutoContinuation) return;
      setStreamError(null);
      setIsStreaming(true);

      const controller = new AbortController();
      abortRef.current = controller;
      const latestCustomLlm = loadSavedLlmConfig();
      const effectiveMode = opts.overrideMode || mode;
      const effectiveIntent = opts.overrideIntent || intent;
      let shouldAutoContinueAlex = false;

      try {
        const res = await fetch(`/api/projects/${projectId}/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt: opts.prompt,
            mode: effectiveMode,
            intent: effectiveIntent,
            deepResearch:
              opts.overrideResearch !== undefined
                ? opts.overrideResearch
                : deepResearch,
            visualPins: opts.pins,
            errorContext: opts.errorContext,
            customLlm: latestCustomLlm,
            skipUserMessage: Boolean(opts.skipUserMessage),
            locale,
          }),
          signal: controller.signal,
        });

        if (!res.ok || !res.body) {
          throw new Error(`Request failed (${res.status})`);
        }

        if (opts.pins && opts.pins.length > 0) {
          setVisualPins([]);
        }
        if (opts.errorContext) {
          setRuntimeError(null);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let receivedDone = false;
        let receivedError = false;
        let receivedVersion = false;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const chunks = buffer.split("\n\n");
          buffer = chunks.pop() || "";

          for (const chunk of chunks) {
            const line = chunk.trim();
            if (!line.startsWith("data:")) continue;
            const rawJson = line.slice(5).trim();
            if (!rawJson) continue;

            const evt = JSON.parse(rawJson) as StreamEvent;

            if (evt.type === "done") {
              receivedDone = true;
            } else if (evt.type === "agent_status") {
              setLiveStatus({
                agentId: evt.agentId,
                statusText: evt.statusText,
                steps: evt.steps,
              });
            } else if (evt.type === "file_streaming") {
              setStreamingFile(evt.filePath);
            } else if (evt.type === "message_saved") {
              setProject((prev) =>
                prev
                  ? {
                      ...prev,
                      messages: [...prev.messages, evt.message],
                    }
                  : prev
              );
            } else if (evt.type === "version_created") {
              receivedVersion = true;
              setProject((prev) =>
                prev
                  ? {
                      ...prev,
                      ...evt.project,
                      currentVersionId: evt.version.id,
                      currentVersion: evt.version,
                      versions: [evt.version, ...prev.versions],
                    }
                  : prev
              );
              setActiveTab("preview");
            } else if (evt.type === "project_updated") {
              setProject((prev) =>
                prev
                  ? {
                      ...prev,
                      ...evt.project,
                    }
                  : prev
              );
              setTitleDraft(evt.project.title);
            } else if (evt.type === "error") {
              receivedError = true;
              setStreamError({
                message: evt.message,
                missingKey: evt.missingKey,
              });
            }
          }
        }

        if (!receivedDone && !receivedError && !controller.signal.aborted) {
          const latest = await fetchProject();
          const hasVersionNow = Boolean(latest?.currentVersion) || receivedVersion;
          if (
            !hasVersionNow &&
            !opts.isAutoContinuation &&
            effectiveMode === "team" &&
            effectiveIntent === "build"
          ) {
            shouldAutoContinueAlex = true;
          } else if (!receivedVersion) {
            setStreamError({
              message:
                locale === "zh"
                  ? "代码生成流连接超时中断。请发送「@alex 继续生成代码」完成构建。"
                  : "Code generation stream timed out before completion. Send '@alex continue building' to resume.",
            });
          }
        }
      } catch (err) {
        if ((err as Error)?.name !== "AbortError") {
          setStreamError({
            message:
              err instanceof Error
                ? err.message
                : "Stream connection interrupted.",
          });
        }
      } finally {
        if (!shouldAutoContinueAlex) {
          setIsStreaming(false);
          setLiveStatus(null);
          setStreamingFile(null);
          abortRef.current = null;
        }
      }

      if (shouldAutoContinueAlex) {
        await sendTurn({
          prompt: opts.prompt,
          overrideMode: "engineer",
          overrideIntent: "build",
          skipUserMessage: true,
          isAutoContinuation: true,
        });
      }
    },
    [projectId, isStreaming, mode, intent, deepResearch, locale, fetchProject]
  );

  const sendRaceTurn = useCallback(
    async (promptText: string, repairContext?: RunRaceInput["repairContext"]) => {
      if (isStreaming || !promptText.trim()) return;
      setStreamError(null);
      setIsStreaming(true);
      setActiveRace(null);
      setCodeSourceSelection(null);
      setActiveTab("preview");

      const controller = new AbortController();
      abortRef.current = controller;
      const latestCustomLlm = loadSavedLlmConfig();

      try {
        const res = await fetch(`/api/projects/${projectId}/race`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt: promptText,
            repairContext,
            customLlm: latestCustomLlm,
            locale,
          }),
          signal: controller.signal,
        });

        if (!res.ok || !res.body) {
          throw new Error(`Race request failed (${res.status})`);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let raceCompleted = false;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const chunks = buffer.split("\n\n");
          buffer = chunks.pop() || "";

          for (const chunk of chunks) {
            const line = chunk.trim();
            if (!line.startsWith("data:")) continue;
            const rawJson = line.slice(5).trim();
            if (!rawJson) continue;

            const evt = JSON.parse(rawJson) as RaceStreamEvent;

            if (evt.type === "done") {
              raceCompleted = true;
            } else if (evt.type === "race_init") {
              setActiveRace({
                candidates: evt.candidates,
                prompt: promptText,
              });
            } else if (evt.type === "race_lane_progress") {
              setActiveRace((prev) =>
                prev
                  ? {
                      ...prev,
                      candidates: prev.candidates.map((c) =>
                        c.laneId === evt.laneId
                          ? { ...c, charsStreamed: evt.chars }
                          : c
                      ),
                    }
                  : prev
              );
            } else if (evt.type === "race_lane_done") {
              setActiveRace((prev) =>
                prev
                  ? {
                      ...prev,
                      candidates: prev.candidates.map((c) =>
                        c.laneId === evt.candidate.laneId ? evt.candidate : c
                      ),
                    }
                  : prev
              );
            } else if (evt.type === "message_saved") {
              setProject((prev) =>
                prev
                  ? {
                      ...prev,
                      messages: [...prev.messages, evt.message],
                    }
                  : prev
              );
              if (evt.message.artifact?.type === "race_result") {
                const raceArt = evt.message.artifact;
                setActiveRace({
                  candidates: raceArt.candidates,
                  prompt: raceArt.prompt,
                  messageId: evt.message.id,
                  selectedLaneId: raceArt.selectedLaneId,
                });
              }
            } else if (evt.type === "project_updated") {
              setProject((prev) =>
                prev ? { ...prev, ...evt.project } : prev
              );
              setTitleDraft(evt.project.title);
            } else if (evt.type === "error") {
              raceCompleted = true;
              setStreamError({
                message: evt.message,
                missingKey: evt.missingKey,
              });
            }
          }
        }
        if (!raceCompleted && !controller.signal.aborted) {
          throw new Error(locale === "zh" ? "赛马连接已中断，请重新提交。已完成的方案仍可试玩与采纳。" : "Race connection interrupted. Completed candidates are still available; submit again to retry.");
        }
      } catch (err) {
        if ((err as Error)?.name !== "AbortError") {
          setStreamError({
            message:
              err instanceof Error
                ? err.message
                : "Race stream interrupted.",
          });
        }
      } finally {
        setActiveRace((prev) => prev ? {
          ...prev,
          candidates: prev.candidates.map((candidate) => candidate.status === "streaming" ? {
            ...candidate,
            status: "error" as const,
            errorMessage: locale === "zh" ? "生成已停止，请重新提交重试。" : "Generation stopped. Submit again to retry.",
          } : candidate),
        } : prev);
        setIsStreaming(false);
        abortRef.current = null;
      }
    },
    [projectId, isStreaming, locale]
  );

  const handlePickRaceWinner = async (candidate: RaceCandidate) => {
    if (!project || selectingWinnerLane) return;
    setSelectingWinnerLane(candidate.laneId);
    try {
      const res = await fetch(`/api/projects/${project.id}/race/select`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          candidate,
          messageId: activeRace?.messageId,
          locale,
        }),
      });
      if (!res.ok) {
        const error = await res.json().catch(() => ({}));
        throw new Error(error.error || (locale === "zh" ? "采纳方案失败，请重试。" : "Failed to adopt candidate. Please retry."));
      }
      if (res.ok) {
        const data = await res.json();
        setProject(data.project);
        setActiveRace(null);
        setRaceMode(false);
        setActiveTab("preview");
      }
    } catch (error) {
      setStreamError({ message: error instanceof Error ? error.message : "Failed to adopt candidate" });
    } finally {
      setSelectingWinnerLane(null);
    }
  };

  useEffect(() => {
    fetchProject().then((loaded) => {
      if (!loaded || autoStartedRef.current) return;
      const autoKey = `atoms_autostart_${projectId}`;
      const pendingRaw = sessionStorage.getItem(autoKey);
      if (pendingRaw) {
        autoStartedRef.current = true;
        sessionStorage.removeItem(autoKey);
        try {
          const parsed = JSON.parse(pendingRaw);
          if (parsed.mode) setMode(parsed.mode);
          if (parsed.intent) setIntent(parsed.intent);
          if (parsed.deepResearch) setDeepResearch(true);
          if (parsed.raceMode) {
            setRaceMode(true);
            sendRaceTurn(parsed.prompt);
          } else {
            sendTurn({
              prompt: parsed.prompt,
              overrideMode: parsed.mode,
              overrideIntent: parsed.intent,
              overrideResearch: parsed.deepResearch,
            });
          }
        } catch {}
      }
    });
  }, [fetchProject, projectId, sendTurn, sendRaceTurn]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [project?.messages.length, liveStatus?.agentId, liveStatus?.steps.length]);

  const handleSaveTitle = async () => {
    setEditingTitle(false);
    if (!project || !titleDraft.trim() || titleDraft.trim() === project.title)
      return;
    const res = await fetch(`/api/projects/${project.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: titleDraft.trim() }),
    });
    if (res.ok) {
      const d = await res.json();
      setProject((prev) => (prev ? { ...prev, ...d.project } : prev));
    }
  };

  const handleThemeChange = async (nextTheme: string) => {
    if (!project) return;
    setProject({ ...project, theme: nextTheme });
    await fetch(`/api/projects/${project.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ theme: nextTheme }),
    });
  };

  const handleModeChange = async (nextMode: WorkspaceMode) => {
    setMode(nextMode);
    if (!project) return;
    setProject({ ...project, mode: nextMode });
    await fetch(`/api/projects/${project.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: nextMode }),
    });
  };

  const handleSaveCodeFiles = async (
    nextFiles: Record<string, string>,
    createSnapshot: boolean
  ) => {
    if (!project) return;
    const res = await fetch(`/api/projects/${project.id}/files`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ files: nextFiles, createSnapshot }),
    });
    if (res.ok) {
      const data = await res.json();
      const ver = data.version;
      setProject((prev) => {
        if (!prev) return prev;
        const exists = prev.versions.some((v) => v.id === ver.id);
        return {
          ...prev,
          currentVersionId: ver.id,
          currentVersion: ver,
          versions: exists
            ? prev.versions.map((v) => (v.id === ver.id ? ver : v))
            : [ver, ...prev.versions],
        };
      });
    }
  };

  const handleRevert = async (versionId: string) => {
    if (!project || isStreaming) return;
    const res = await fetch(`/api/projects/${project.id}/revert`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ versionId, locale }),
    });
    if (res.ok) {
      const data = await res.json();
      setProject(data.project);
      setShowHistory(false);
    }
  };

  const handlePublish = async () => {
    if (!project || publishing) return;
    setPublishing(true);
    try {
      const res = await fetch(`/api/projects/${project.id}/publish`, {
        method: "POST",
      });
      const data = await res.json();
      if (res.ok && data.slug) {
        setProject((prev) =>
          prev
            ? {
                ...prev,
                ...data.project,
              }
            : prev
        );
        setJustPublishedSlug(data.slug);
        const url = `${window.location.origin}/app/${data.slug}`;
        navigator.clipboard.writeText(url).catch(() => {});
        setCopiedUrl(true);
        setTimeout(() => setCopiedUrl(false), 2500);
      }
    } finally {
      setPublishing(false);
    }
  };

  const handleRemixCurrent = async () => {
    if (!project) return;
    const res = await fetch(`/api/projects/${project.id}/remix`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ locale }),
    });
    const data = await res.json();
    if (data.project?.id) {
      router.push(`/project/${data.project.id}`);
    }
  };

  if (loading) {
    return (
      <div className="h-screen flex items-center justify-center bg-white text-slate-500 gap-2 text-sm">
        <Loader2 className="w-4 h-4 animate-spin text-[#3B66F5]" />
        {t("loadingWorkspace")}
      </div>
    );
  }

  if (!project) {
    return (
      <div className="h-screen flex flex-col items-center justify-center bg-white gap-3">
        <p className="text-sm font-semibold text-slate-700">
          {t("projectNotFound")}
        </p>
        <button
          onClick={() => router.push("/")}
          className="text-xs font-semibold text-[#3B66F5] hover:underline cursor-pointer"
        >
          {t("returnHome")}
        </button>
      </div>
    );
  }

  const latestRaceMessage = [...project.messages].reverse().find((message) => message.artifact?.type === "race_result");
  const latestRaceArtifact = latestRaceMessage?.artifact;
  const latestCodeRace = latestRaceArtifact?.type === "race_result" ? latestRaceArtifact : undefined;
  const codeRace = activeRace || latestCodeRace;
  const codeRaceMessageId = activeRace ? activeRace.messageId : latestRaceMessage?.id;
  const openFusion = (candidates: RaceCandidate[], messageId?: string) => {
    if (messageId) setFusionDialog({ source: { messageId, candidates } });
  };
  const defaultCompare = Boolean(activeRace || !project.currentVersion || (latestCodeRace?.selectedVersionId && latestCodeRace.selectedVersionId === project.currentVersionId));
  const showCodeComparison = shouldCompareCode(codeRace?.candidates, codeSourceSelection, defaultCompare);
  const compareCandidates = (codeRace?.candidates || []).filter((candidate) => candidate.files && Object.keys(candidate.files).length > 0);
  const codeView = resolveCodeSource(project.currentVersion?.files, codeRace?.candidates, codeSourceSelection === null && !defaultCompare ? "current" : codeSourceSelection);
  const currentFiles = project.currentVersion?.files || {};
  const sourceFileCount = Object.keys(activeTab === "code" ? codeView.files : currentFiles).length;
  const entryFile = project.currentVersion?.entryFile || "src/App.tsx";
  const isLlmReady = Boolean(customLlm.apiKey || serverLlm?.configured);
  const seedTitleI18n = SEED_PROJECT_I18N[project.id];
  const displayProjectTitle = seedTitleI18n
    ? locale === "zh"
      ? seedTitleI18n.zhTitle
      : seedTitleI18n.enTitle
    : locale === "zh"
    ? project.title.replace(/\s*\(Remix\)$/i, "（复刻）")
    : project.title.replace(/（复刻）$/, " (Remix)");

  return (
    <div className="h-screen flex flex-col bg-white text-slate-900 overflow-hidden font-sans">
      {/* Top Project Workspace Toolbar */}
      <header className="h-13 border-b border-slate-200/90 px-3.5 flex items-center justify-between gap-2 shrink-0 bg-white z-30">
        <div className="flex items-center gap-2 min-w-0">
          <button
            onClick={() => router.push("/")}
            className="p-1.5 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <div className="w-6 h-6 rounded-lg bg-[#3B66F5] text-white font-extrabold text-xs flex items-center justify-center shrink-0">
            A
          </div>

          {editingTitle ? (
            <input
              autoFocus
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={handleSaveTitle}
              onKeyDown={(e) => e.key === "Enter" && handleSaveTitle()}
              className="text-sm font-bold text-slate-900 bg-slate-100 px-2.5 py-1 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#3B66F5]"
            />
          ) : (
            <button
              onClick={() => setEditingTitle(true)}
              className="text-sm font-bold text-slate-900 hover:bg-slate-100 px-2 py-1 rounded-lg truncate max-w-[200px] cursor-pointer"
            >
              {displayProjectTitle}
            </button>
          )}

          {/* Version History Popover */}
          <div className="relative">
            <button
              onClick={() => setShowHistory(!showHistory)}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 hover:bg-slate-100 px-2 py-1 rounded-lg transition cursor-pointer"
            >
              <History className="w-3.5 h-3.5" />
              {project.currentVersion && (
                <span className="font-mono text-[11px]">
                  v{project.currentVersion.versionNumber}
                </span>
              )}
            </button>

            {showHistory && (
              <div className="absolute top-10 left-0 z-50 w-80 bg-white border border-slate-200 rounded-2xl shadow-2xl p-3">
                <div className="text-xs font-bold text-slate-900 mb-2 flex items-center justify-between">
                  <span>{t("versionSnapshots")}</span>
                  <span className="text-[11px] font-normal text-slate-400">
                    {project.versions.length} {t("versionsCount")}
                  </span>
                </div>
                {project.versions.length === 0 ? (
                  <p className="text-xs text-slate-400 py-3">
                    {t("noVersionsYet")}
                  </p>
                ) : (
                  <div className="max-h-72 overflow-y-auto space-y-1.5">
                    {project.versions.map((ver) => {
                      const isCurrent = ver.id === project.currentVersionId;
                      return (
                        <div
                          key={ver.id}
                          className={`p-2.5 rounded-xl border text-xs ${
                            isCurrent
                              ? "border-blue-200 bg-blue-50/50"
                              : "border-slate-200/70 hover:bg-slate-50"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-slate-800 truncate">
                              v{ver.versionNumber} ·{" "}
                              {ver.title.replace(/^Version \d+:\s*/i, "")}
                            </span>
                            {isCurrent ? (
                              <span className="text-[10px] font-bold text-[#3B66F5] bg-blue-100 px-2 py-0.5 rounded-full">
                                {t("currentBadge")}
                              </span>
                            ) : (
                              <button
                                onClick={() => handleRevert(ver.id)}
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#3B66F5] hover:underline shrink-0 cursor-pointer"
                              >
                                <RotateCcw className="w-3 h-3" />
                                {t("revertBtn")}
                              </button>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">
                            {ver.summary}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Center View Mode Switcher */}
        <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl shrink-0">
          <button
            onClick={() => setActiveTab("preview")}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
              activeTab === "preview"
                ? "bg-white text-slate-900 shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            <span>{t("tabPreview")}</span>
          </button>

          <button
            onClick={() => setActiveTab("code")}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
              activeTab === "code"
                ? "bg-white text-slate-900 shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>{t("tabCode")}</span>
            {sourceFileCount > 0 && (
              <span className="text-[10px] text-slate-400 font-mono">
                {sourceFileCount}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab("overview")}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
              activeTab === "overview"
                ? "bg-white text-slate-900 shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <LayoutDashboard className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t("tabOverview")}</span>
          </button>
        </div>

        {/* Right Actions: Language, API Settings, Remix, Export ZIP, Publish */}
        <div className="flex items-center gap-1.5 shrink-0">
          <LanguageSwitcher compact />

          <button
            onClick={() => setSettingsOpen(true)}
            className={`p-2 rounded-xl border text-xs transition cursor-pointer ${
              isLlmReady
                ? "border-slate-200 text-slate-600 hover:bg-slate-100"
                : "border-amber-300 bg-amber-50 text-amber-800"
            }`}
            title={t("llmModalTitle")}
          >
            <KeyRound className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={handleRemixCurrent}
            className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 transition cursor-pointer"
          >
            <GitFork className="w-3.5 h-3.5" />
            <span>{t("remix")}</span>
          </button>

          {Object.keys(currentFiles).length > 0 && (
            <button
              onClick={() => downloadProjectAsZip(project.title, currentFiles)}
              className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 transition cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t("exportZip")}</span>
            </button>
          )}

          <button
            onClick={handlePublish}
            disabled={!project.currentVersion || publishing}
            className="inline-flex items-center gap-1.5 bg-[#3B66F5] hover:bg-[#2F56DF] disabled:opacity-40 text-white text-xs font-semibold px-3.5 py-1.5 rounded-full shadow-2xs transition cursor-pointer"
          >
            {publishing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : copiedUrl ? (
              <Check className="w-3.5 h-3.5" />
            ) : (
              <Rocket className="w-3.5 h-3.5" />
            )}
            <span>
              {copiedUrl
                ? t("urlCopied")
                : project.publishedSlug
                ? t("updateLive")
                : t("publish")}
            </span>
          </button>
        </div>
      </header>

      {/* Published Live Toast Banner */}
      {justPublishedSlug && (
        <div className="bg-emerald-600 text-white px-4 py-2 text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Check className="w-4 h-4" />
            <span>
              {t("publishedToastPrefix")}{" "}
              <a
                href={`/app/${justPublishedSlug}`}
                target="_blank"
                rel="noreferrer"
                className="font-mono underline font-semibold"
              >
                /app/{justPublishedSlug}
              </a>{" "}
              {t("publishedToastSuffix")}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <a
              href={`/app/${justPublishedSlug}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 bg-white/20 hover:bg-white/30 px-2.5 py-1 rounded-full font-semibold"
            >
              {t("openLiveApp")} <ExternalLink className="w-3 h-3" />
            </a>
            <button
              onClick={() => setJustPublishedSlug(null)}
              className="opacity-80 hover:opacity-100 cursor-pointer"
            >
              {t("dismiss")}
            </button>
          </div>
        </div>
      )}

      {/* Main Split-Pane Body */}
      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
        {/* LEFT PANE: Multi-Agent Collaboration Stream */}
        <aside className="w-full lg:w-[410px] xl:w-[450px] border-b lg:border-b-0 lg:border-r border-slate-200/90 flex flex-col bg-white shrink-0 h-[46vh] lg:h-full">
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
            {project.messages.length === 0 && !isStreaming && (
              <div className="text-center py-12 px-4">
                <div className="w-11 h-11 rounded-2xl bg-blue-50 text-[#3B66F5] flex items-center justify-center mx-auto mb-3">
                  <Sparkles className="w-5 h-5" />
                </div>
                <h3 className="text-sm font-bold text-slate-900">
                  {t("teamReadyTitle")}
                </h3>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  {t("teamReadySub")}
                </p>
              </div>
            )}

            {project.messages.map((rawMsg: ChatMessage) => {
              const msg = localizeMessageForDisplay(rawMsg, locale);
              if (msg.role === "user") {
                return (
                  <div key={msg.id} className="flex flex-col items-end">
                    {msg.visualPins && msg.visualPins.length > 0 && (
                      <div className="flex flex-wrap justify-end gap-1 mb-1.5">
                        {msg.visualPins.map((p, idx) => (
                          <span
                            key={p.id}
                            className="inline-flex items-center gap-1 text-[10px] font-semibold bg-blue-50 text-[#3B66F5] border border-blue-200 px-2 py-0.5 rounded-full"
                          >
                            <Pin className="w-2.5 h-2.5" /> #{idx + 1} {p.label}
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="max-w-[86%] bg-[#F3F4F6] text-slate-900 text-xs sm:text-[13px] leading-relaxed px-3.5 py-2.5 rounded-2xl rounded-tr-sm">
                      <InlineMarkdown text={msg.content} />
                    </div>
                  </div>
                );
              }

              const agent = AGENTS[msg.agentId || "mike"] || AGENTS.mike;
              const meta = agentMeta(agent.id);
              return (
                <div key={msg.id} className="flex items-start gap-2.5">
                  <div
                    className={`w-7 h-7 rounded-xl border flex items-center justify-center text-sm shrink-0 mt-0.5 ${agent.badgeBg}`}
                  >
                    {agent.avatarEmoji}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 mb-1">
                      <span className="text-xs font-bold text-slate-900">
                        {agent.name}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        | {meta.role}
                      </span>
                    </div>

                    <div className="text-xs sm:text-[13px] text-slate-700 leading-relaxed whitespace-pre-wrap">
                      <InlineMarkdown text={msg.content} />
                    </div>

                    {msg.steps && msg.steps.length > 0 && (
                      <StepsAccordion steps={msg.steps} />
                    )}

                    {msg.artifact && (
                      <ArtifactRenderer
                        artifact={msg.artifact}
                        messageId={msg.id}
                        versionId={msg.versionId}
                        isCurrentVersion={
                          Boolean(msg.versionId) &&
                          msg.versionId === project.currentVersionId
                        }
                        onRevertVersion={handleRevert}
                        onOpenCodeTab={() => setActiveTab("code")}
                        onOpenFusion={(race, messageId) => openFusion(race.candidates, messageId)}
                        onOpenFusionDraft={(artifact, messageId) => {
                          const origin = project.messages.find((message) => message.id === artifact.sourceMessageId)?.artifact;
                          if (messageId && origin?.type === "race_result") setFusionDialog({ source: { messageId: artifact.sourceMessageId, candidates: origin.candidates }, draft: { messageId, artifact } });
                          else setStreamError({ message: locale === "zh" ? "未找到融合来源方案。" : "Fusion source candidates were not found." });
                        }}
                        onOpenRaceComparison={(
                          race: RaceArtifact,
                          msgId?: string
                        ) => {
                          setActiveTab("preview");
                          setCodeSourceSelection(null);
                          setActiveRace({
                            candidates: race.candidates,
                            prompt: race.prompt,
                            messageId: msgId,
                            selectedLaneId: race.selectedLaneId,
                          });
                        }}
                        onResolveError={(errMsg, stack) =>
                          sendTurn({
                            prompt:
                              locale === "zh"
                                ? `修复运行时错误：${errMsg}`
                                : `Resolve runtime error: ${errMsg}`,
                            overrideMode: "engineer",
                            errorContext: { errorMessage: errMsg, stack },
                          })
                        }
                      />
                    )}
                  </div>
                </div>
              );
            })}

            {/* Live Active Agent Working Card */}
            {isStreaming && liveStatus && (
              <div className="flex items-start gap-2.5 animate-in fade-in">
                <div
                  className={`w-7 h-7 rounded-xl border flex items-center justify-center text-sm shrink-0 mt-0.5 ${
                    AGENTS[liveStatus.agentId]?.badgeBg || "bg-blue-50"
                  }`}
                >
                  {AGENTS[liveStatus.agentId]?.avatarEmoji || "⚡"}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-xs font-bold text-slate-900">
                      {AGENTS[liveStatus.agentId]?.name}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      | {agentMeta(liveStatus.agentId).role}
                    </span>
                    <Loader2 className="w-3 h-3 text-[#3B66F5] animate-spin" />
                  </div>
                  <p className="text-xs text-[#3B66F5] font-medium">
                    {liveStatus.statusText}
                  </p>
                  <StepsAccordion steps={liveStatus.steps} defaultOpen />
                </div>
              </div>
            )}

            {streamError && (
              <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900">
                <div className="font-bold mb-1 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                  {t("actionRequired")}
                </div>
                <p className="leading-relaxed">{streamError.message}</p>
                {streamError.missingKey && (
                  <button
                    onClick={() => setSettingsOpen(true)}
                    className="mt-2.5 inline-flex items-center gap-1.5 bg-[#3B66F5] text-white font-semibold px-3.5 py-1.5 rounded-full shadow-2xs cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    {t("configureNow")}
                  </button>
                )}
              </div>
            )}

            <div ref={chatEndRef} />
          </div>

          {/* Runtime Issue Report Self-Healing Card */}
          {runtimeError && !isStreaming && (
            <div className="mx-3 mb-2 rounded-2xl border border-rose-200 bg-rose-50/90 p-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] font-bold text-rose-700 flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  {t("previewErrorDetected")}
                </div>
                <div className="text-[11px] text-rose-900 truncate mt-0.5 font-mono">
                  {runtimeError.errorMessage}
                </div>
              </div>
              <button
                onClick={() =>
                  sendTurn({
                    prompt:
                      locale === "zh"
                        ? `修复预览运行报错：${runtimeError.errorMessage}`
                        : `Fix preview error: ${runtimeError.errorMessage}`,
                    overrideMode: "engineer",
                    errorContext: runtimeError,
                  })
                }
                className="inline-flex items-center gap-1 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold px-3 py-1.5 rounded-xl shrink-0 transition cursor-pointer"
              >
                <Wrench className="w-3 h-3" />
                {t("resolveBtn")}
              </button>
            </div>
          )}

          {isStreaming && (
            <div className="px-3 pb-2 flex justify-center">
              <button
                onClick={() => abortRef.current?.abort()}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 px-3.5 py-1.5 rounded-full transition cursor-pointer"
              >
                <Square className="w-3 h-3 fill-current" />
                {t("stopGeneration")}
              </button>
            </div>
          )}

          <div className="p-3 border-t border-slate-100 bg-white">
            <PromptComposer
              variant="workspace"
              mode={mode}
              onModeChange={handleModeChange}
              intent={intent}
              onIntentChange={setIntent}
              deepResearch={deepResearch}
              onDeepResearchChange={setDeepResearch}
              raceMode={raceMode}
              onRaceModeChange={setRaceMode}
              theme={project.theme}
              onThemeChange={handleThemeChange}
              visualPins={visualPins}
              onRemovePin={(idx) =>
                setVisualPins(visualPins.filter((_, i) => i !== idx))
              }
              disabled={isStreaming}
              onSubmit={(promptText) => {
                if (raceMode && visualPins.length === 0) {
                  sendRaceTurn(promptText);
                } else {
                  sendTurn({
                    prompt: promptText,
                    pins: visualPins.length > 0 ? visualPins : undefined,
                  });
                }
              }}
            />
          </div>
        </aside>

        {/* RIGHT PANE */}
        <main className="flex-1 h-full overflow-hidden relative bg-[#F3F4F6]">
          {activeTab === "preview" && activeRace && (
            <RaceArena
              candidates={activeRace.candidates}
              selectedLaneId={activeRace.selectedLaneId}
              isStreaming={isStreaming}
              selectingLane={selectingWinnerLane}
              canClose={Boolean(project.currentVersion)}
              onClose={() => setActiveRace(null)}
              onPickWinner={handlePickRaceWinner}
              onOpenFusion={activeRace.messageId && activeRace.candidates.filter((candidate) => candidate.status === "ready" && candidate.files).length === 2 && !isStreaming ? () => openFusion(activeRace.candidates, activeRace.messageId) : undefined}
              onRetry={(candidate, error) => {
                const retry = buildRaceRetryRequest(activeRace.prompt, candidate, error, activeRace.messageId);
                sendRaceTurn(retry.prompt, retry.repairContext);
              }}
            />
          )}

          <div
            className={
              activeTab === "preview" && !activeRace
                ? "h-full w-full"
                : "hidden"
            }
          >
            <AppViewer
              files={currentFiles}
              entryFile={entryFile}
              versionNumber={project.currentVersion?.versionNumber}
              publishedSlug={project.publishedSlug}
              theme={project.theme}
              onThemeChange={handleThemeChange}
              visualPins={visualPins}
              onVisualPinsChange={setVisualPins}
              onSubmitVisualEdits={(batchPins) =>
                sendTurn({
                  prompt:
                    locale === "zh"
                      ? `将已暂存的 ${batchPins.length} 处可视化样式与文案修改同步写回源码组件。`
                      : `Apply ${batchPins.length} pinned visual editor change${
                          batchPins.length > 1 ? "s" : ""
                        } cleanly to the source components.`,
                  overrideMode: "engineer",
                  pins: batchPins,
                })
              }
              onRuntimeError={setRuntimeError}
              isAgentBusy={isStreaming}
            />
          </div>

          {activeTab === "code" && (
            <div className="h-full flex flex-col min-h-0">
              {codeRace && (
                <div className="shrink-0 flex items-center gap-2 px-3 py-2 bg-slate-900 border-b border-slate-700 overflow-x-auto">
                  <button type="button" disabled={!codeRaceMessageId || compareCandidates.length < 2 || isStreaming} onClick={() => openFusion(codeRace.candidates, codeRaceMessageId)} className="shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-40 bg-violet-600 text-white">
                    {locale === "zh" ? "方案融合台" : "Fusion Studio"}
                  </button>
                  <button type="button" disabled={compareCandidates.length < 2} onClick={() => setCodeSourceSelection("compare")}
                    className={`shrink-0 rounded-lg px-3 py-1.5 text-xs cursor-pointer disabled:opacity-40 ${showCodeComparison ? "bg-blue-600 text-white" : "bg-slate-800 text-slate-300"}`}>
                    {locale === "zh" ? "并排对比" : "Side-by-side"}
                  </button>
                  {codeRace.candidates.map((candidate) => (
                    <button key={candidate.laneId} type="button"
                      disabled={!candidate.files || Object.keys(candidate.files).length === 0}
                      onClick={() => setCodeSourceSelection(candidate.laneId)}
                      className={`shrink-0 rounded-lg px-3 py-1.5 text-xs cursor-pointer disabled:opacity-40 ${!showCodeComparison && codeView.candidate?.laneId === candidate.laneId ? "bg-blue-600 text-white" : "bg-slate-800 text-slate-300"}`}>
                      {locale === "zh" ? "候选" : "Candidate"} {candidate.laneId} · {candidate.modelLabel}
                    </button>
                  ))}
                  {Object.keys(currentFiles).length > 0 && <button type="button" onClick={() => setCodeSourceSelection("current")}
                    className={`shrink-0 rounded-lg px-3 py-1.5 text-xs cursor-pointer ${!showCodeComparison && !codeView.readOnly ? "bg-blue-600 text-white" : "bg-slate-800 text-slate-300"}`}>
                    {locale === "zh" ? "当前版本" : "Current version"}
                  </button>}
                  <span className="shrink-0 text-xs text-slate-400">
                    {showCodeComparison || codeView.readOnly ? (locale === "zh" ? "候选源码只读，采纳后可编辑" : "Read-only candidate; adopt to edit") : ""}
                  </span>
                </div>
              )}
              {showCodeComparison ? <div className="flex-1 min-h-0 overflow-x-auto bg-slate-950">
                <div className="h-full min-w-[680px] grid grid-cols-2 divide-x divide-slate-700">
                  {compareCandidates.map((candidate) => <section key={candidate.laneId} aria-label={`${locale === "zh" ? "候选源码" : "Candidate source"} ${candidate.laneId}`} className="min-w-0 min-h-0 flex flex-col">
                    <div className="shrink-0 px-4 py-2 text-xs font-semibold text-slate-200 bg-slate-900 border-b border-slate-700">
                      {locale === "zh" ? "候选" : "Candidate"} {candidate.laneId} · {candidate.modelLabel}
                    </div>
                    <div className="flex-1 min-h-0">
                      <CodeWorkspace files={candidate.files!} streamingFile={null} readOnly compact onSaveFiles={handleSaveCodeFiles} />
                    </div>
                  </section>)}
                </div>
              </div> : <div className="flex-1 min-h-0">
                <CodeWorkspace
                  key={codeView.key}
                  files={codeView.files}
                  readOnly={codeView.readOnly}
                  streamingFile={codeView.readOnly ? null : streamingFile}
                  onSaveFiles={handleSaveCodeFiles}
                />
              </div>}
            </div>
          )}

          {activeTab === "overview" && (
            <div className="h-full overflow-y-auto p-6 md:p-8 bg-[#F8FAFC]">
              <div className="max-w-3xl mx-auto space-y-6">
                <div>
                  <h2 className="text-xl font-extrabold text-slate-900">
                    {t("overviewTitle")}
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    {t("overviewSub")}
                  </p>
                </div>

                {/* Live Deployment Status Card */}
                <div className="bg-white rounded-3xl border border-slate-200/90 p-6 shadow-2xs">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#3B66F5] bg-blue-50 px-2.5 py-1 rounded-full">
                        {t("hostedBadge")}
                      </span>
                      <h3 className="text-base font-bold text-slate-900 mt-2">
                        {project.publishedSlug
                          ? `${t("liveAtPrefix")} /app/${project.publishedSlug}`
                          : t("notPublishedYet")}
                      </h3>
                      <p className="text-xs text-slate-500 mt-1">
                        {project.publishedSlug
                          ? t("statsLine", {
                              views: project.viewCount,
                              remixes: project.remixCount,
                            })
                          : t("publishHint")}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {project.publishedSlug && (
                        <a
                          href={`/app/${project.publishedSlug}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700"
                        >
                          {t("visitLiveUrl")}{" "}
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                      <button
                        onClick={handlePublish}
                        disabled={!project.currentVersion || publishing}
                        className="inline-flex items-center gap-1.5 bg-[#3B66F5] hover:bg-[#2F56DF] text-white text-xs font-semibold px-5 py-2 rounded-full cursor-pointer"
                      >
                        <Rocket className="w-3.5 h-3.5" />
                        {project.publishedSlug
                          ? t("updateRelease")
                          : t("publishNow")}
                      </button>
                    </div>
                  </div>
                </div>

                {/* SEO & Social Launch Card */}
                <div className="bg-white rounded-3xl border border-slate-200/90 p-6 shadow-2xs">
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                    <div className="flex items-center gap-2">
                      <Globe className="w-4 h-4 text-amber-500" />
                      <h3 className="text-sm font-bold text-slate-900">
                        {t("seoSectionTitle")}
                      </h3>
                    </div>
                    <button
                      onClick={() => {
                        setActiveTab("preview");
                        sendTurn({
                          prompt:
                            locale === "zh"
                              ? "@sarah 请为当前应用生成高转化的 SEO 标题、Meta 描述与搜索关键词。"
                              : "@sarah Craft high-converting SEO title, meta description, and launch keywords for this app.",
                          overrideMode: "team",
                        });
                      }}
                      disabled={isStreaming}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 px-3 py-1.5 rounded-full transition cursor-pointer"
                    >
                      <span>{t("askSarahSeoBtn")}</span>
                    </button>
                  </div>

                  <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4">
                    <div className="text-sm font-semibold text-[#1a0dab]">
                      {project.seoTitle || project.title}
                    </div>
                    <div className="text-xs font-mono text-emerald-700 mt-0.5">
                      {typeof window !== "undefined"
                        ? window.location.origin
                        : "https://atoms.app"}
                      /app/{project.publishedSlug || "your-live-slug"}
                    </div>
                    <div className="text-xs text-slate-600 mt-1">
                      {project.seoDescription || project.description}
                    </div>
                  </div>
                </div>

                {/* Portable Export Card */}
                <div className="bg-white rounded-3xl border border-slate-200/90 p-6 shadow-2xs flex flex-wrap items-center justify-between gap-4">
                  <div className="max-w-lg">
                    <h3 className="text-sm font-bold text-slate-900">
                      {t("escapeHatchTitle")}
                    </h3>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                      {t("escapeHatchSub")}
                    </p>
                  </div>
                  <button
                    onClick={() =>
                      downloadProjectAsZip(project.title, currentFiles)
                    }
                    disabled={Object.keys(currentFiles).length === 0}
                    className="inline-flex items-center gap-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold px-4 py-2.5 rounded-full cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {t("downloadZipBtn")}
                  </button>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {fusionDialog && <FusionWorkbench key={fusionDialog.draft?.messageId || fusionDialog.source.messageId}
        projectId={project.id} source={fusionDialog.source} initialDraft={fusionDialog.draft}
        onClose={() => setFusionDialog(null)}
        onSaved={(message) => setProject((previous) => previous && !previous.messages.some((item) => item.id === message.id) ? { ...previous, messages: [...previous.messages, message] } : previous)}
        onAdopted={(updated) => { setProject(updated); setActiveRace(null); setRaceMode(false); setCodeSourceSelection("current"); setActiveTab("preview"); }}
      />}
      <ApiSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        serverStatus={serverLlm}
        onConfigUpdated={(cfg) => setCustomLlm(cfg)}
      />
    </div>
  );
}
