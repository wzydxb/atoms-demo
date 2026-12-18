"use client";

import React, { useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  CheckCircle2,
  Loader2,
  FileCode2,
  Layers,
  Sparkles,
  RotateCcw,
  Globe,
  AlertTriangle,
  Wrench,
  Trophy,
  Columns2,
  Combine,
} from "lucide-react";
import { AgentStep, ArtifactCard, RaceArtifact, FusionArtifact } from "@/lib/types";
import { useI18n } from "@/lib/i18n";

export function StepsAccordion({
  steps,
  defaultOpen = false,
}: {
  steps: AgentStep[];
  defaultOpen?: boolean;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(defaultOpen);
  if (!steps || steps.length === 0) return null;

  const runningCount = steps.filter((s) => s.status === "running").length;

  return (
    <div className="mt-2 rounded-xl border border-slate-200/80 bg-slate-50/80 overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="w-full px-3 py-1.5 flex items-center justify-between text-[11px] font-medium text-slate-600 hover:bg-slate-100/70 transition cursor-pointer"
      >
        <span className="flex items-center gap-1.5">
          {runningCount > 0 ? (
            <Loader2 className="w-3 h-3 text-[#3B66F5] animate-spin" />
          ) : (
            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
          )}
          <span>
            {runningCount > 0
              ? t("processingSteps", { n: steps.length })
              : t("processedSteps", { n: steps.length })}
          </span>
        </span>
        {open ? (
          <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
        ) : (
          <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
        )}
      </button>

      {open && (
        <div className="px-3 pb-2.5 pt-1 border-t border-slate-200/60 space-y-1.5">
          {steps.map((step) => (
            <div
              key={step.id}
              className="flex items-center gap-2 text-[11px] text-slate-600"
            >
              {step.status === "running" ? (
                <Loader2 className="w-3 h-3 text-[#3B66F5] animate-spin shrink-0" />
              ) : (
                <CheckCircle2 className="w-3 h-3 text-emerald-500 shrink-0" />
              )}
              <span className="truncate">{step.label}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function ArtifactRenderer({
  artifact,
  messageId,
  versionId,
  isCurrentVersion,
  onRevertVersion,
  onOpenCodeTab,
  onResolveError,
  onOpenRaceComparison,
  onOpenFusion,
  onOpenFusionDraft,
}: {
  artifact: ArtifactCard;
  messageId?: string;
  versionId?: string;
  isCurrentVersion?: boolean;
  onRevertVersion?: (versionId: string) => void;
  onOpenCodeTab?: () => void;
  onResolveError?: (errMessage: string, stack?: string) => void;
  onOpenRaceComparison?: (race: RaceArtifact, messageId?: string) => void;
  onOpenFusion?: (race: RaceArtifact, messageId?: string) => void;
  onOpenFusionDraft?: (artifact: FusionArtifact, messageId?: string) => void;
}) {
  const { locale, t } = useI18n();

  if (artifact.type === "prd") {
    return (
      <div className="mt-2.5 rounded-2xl border border-pink-200/80 bg-gradient-to-b from-pink-50/50 to-white p-3.5 shadow-2xs">
        <div className="flex items-center justify-between gap-2 mb-2">
          <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-pink-100 text-pink-700">
            {t("prdBadge")}
          </span>
          <span className="flex items-center gap-1.5 text-[11px] text-slate-500">
            <span
              className="w-2.5 h-2.5 rounded-full border border-slate-300"
              style={{ backgroundColor: artifact.designSystem.primaryColor }}
            />
            {artifact.designSystem.vibe}
          </span>
        </div>
        <h4 className="text-xs font-bold text-slate-900">{artifact.appName}</h4>
        <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
          {artifact.positioning}
        </p>
        <ul className="mt-2.5 space-y-1">
          {artifact.coreFeatures.map((feat, idx) => (
            <li
              key={idx}
              className="text-[11px] text-slate-700 flex items-start gap-1.5"
            >
              <Sparkles className="w-3 h-3 text-pink-500 shrink-0 mt-0.5" />
              <span>{feat}</span>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  if (artifact.type === "architecture") {
    return (
      <div className="mt-2.5 rounded-2xl border border-purple-200/80 bg-gradient-to-b from-purple-50/50 to-white p-3.5 shadow-2xs">
        <div className="flex items-center justify-between mb-2">
          <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-purple-100 text-purple-700">
            {t("archBadge")}
          </span>
          <Layers className="w-3.5 h-3.5 text-purple-500" />
        </div>
        <div className="flex flex-wrap gap-1 mb-2.5">
          {artifact.techStack.map((tech, idx) => (
            <span
              key={idx}
              className="text-[10px] font-medium bg-slate-100 text-slate-700 px-2 py-0.5 rounded-md"
            >
              {tech}
            </span>
          ))}
        </div>
        <div className="space-y-1.5">
          {artifact.filePlan.map((fp, idx) => (
            <div
              key={idx}
              className="bg-slate-50 border border-slate-200/70 rounded-xl px-2.5 py-1.5"
            >
              <div className="text-[11px] font-mono font-semibold text-purple-700">
                {fp.path}
              </div>
              <div className="text-[11px] text-slate-500">{fp.purpose}</div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (artifact.type === "research") {
    return (
      <div className="mt-2.5 rounded-2xl border border-indigo-200/80 bg-gradient-to-b from-indigo-50/50 to-white p-3.5 shadow-2xs">
        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700">
          {t("researchBadge")} · {artifact.topic}
        </span>
        <div className="mt-2 space-y-1">
          {artifact.insights.map((ins, i) => (
            <div key={i} className="text-[11px] text-slate-700">
              • {ins}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (artifact.type === "seo") {
    return (
      <div className="mt-2.5 rounded-2xl border border-amber-200 bg-amber-50/40 p-3.5">
        <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-amber-700 mb-2">
          <Globe className="w-3.5 h-3.5" />
          {t("seoBadge")}
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-2.5">
          <div className="text-xs font-semibold text-[#1a0dab] truncate">
            {artifact.seoTitle}
          </div>
          <div className="text-[11px] text-emerald-700 font-mono">
            atoms.dev/app/...
          </div>
          <div className="text-[11px] text-slate-600 mt-0.5 line-clamp-2">
            {artifact.seoDescription}
          </div>
        </div>
      </div>
    );
  }

  if (artifact.type === "issue_report") {
    return (
      <div className="mt-2.5 rounded-2xl border border-rose-200 bg-rose-50/60 p-3.5">
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-700">
            <AlertTriangle className="w-3.5 h-3.5" />
            {t("runtimeIssueBadge")}
          </span>
          {onResolveError && !artifact.resolved && (
            <button
              type="button"
              onClick={() =>
                onResolveError(artifact.errorMessage, artifact.stack)
              }
              className="inline-flex items-center gap-1 bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold px-2.5 py-1 rounded-lg transition cursor-pointer"
            >
              <Wrench className="w-3 h-3" />
              {t("resolveBtn")}
            </button>
          )}
        </div>
        <pre className="text-[11px] font-mono text-rose-900 bg-white/80 p-2 rounded-lg overflow-x-auto whitespace-pre-wrap">
          {artifact.errorMessage}
        </pre>
      </div>
    );
  }

  if (artifact.type === "code_diff") {
    return (
      <div className="mt-2.5 rounded-2xl border border-emerald-200/90 bg-gradient-to-b from-emerald-50/50 to-white p-3.5 shadow-2xs">
        <div className="flex items-center justify-between gap-2 mb-2">
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 bg-emerald-100/90 px-2.5 py-0.5 rounded-full">
            v{artifact.versionNumber} {t("milestoneSuffix")}
          </span>
          <div className="flex items-center gap-1.5">
            {onOpenCodeTab && (
              <button
                type="button"
                onClick={onOpenCodeTab}
                className="text-[11px] font-medium text-slate-500 hover:text-slate-900 px-2 py-0.5 rounded-md hover:bg-slate-100 transition cursor-pointer"
              >
                {t("inspectCode")}
              </button>
            )}
            {versionId && onRevertVersion && !isCurrentVersion && (
              <button
                type="button"
                onClick={() => onRevertVersion(versionId)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#3B66F5] hover:bg-blue-50 px-2 py-0.5 rounded-md transition cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                {t("revertBtn")}
              </button>
            )}
            {isCurrentVersion && (
              <span className="text-[10px] font-semibold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                {t("activeBadge")}
              </span>
            )}
          </div>
        </div>

        <div className="text-xs font-bold text-slate-900 mb-2">
          {artifact.versionTitle}
        </div>

        <div className="space-y-1 mb-2">
          {artifact.changedFiles.map((f, idx) => (
            <div
              key={idx}
              className="flex items-center justify-between text-[11px] font-mono bg-slate-50 border border-slate-200/70 px-2.5 py-1 rounded-lg"
            >
              <span className="flex items-center gap-1.5 text-slate-700 truncate">
                <FileCode2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span className="truncate">{f.path}</span>
              </span>
              <span className="text-[10px] text-slate-400 shrink-0">
                {locale === "zh"
                  ? f.action === "created"
                    ? "新建"
                    : "更新"
                  : f.action}{" "}
                · {f.lines}L
              </span>
            </div>
          ))}
        </div>

        {artifact.highlights.length > 0 && (
          <ul className="space-y-0.5 pt-1 border-t border-slate-100">
            {artifact.highlights.map((h, i) => (
              <li key={i} className="text-[11px] text-slate-600">
                ✓ {h}
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  if (artifact.type === "fusion_result") {
    return <div className="mt-2.5 rounded-2xl border border-fuchsia-200 bg-fuchsia-50/40 p-3.5 shadow-2xs">
      <div className="flex items-center justify-between gap-2"><span className="inline-flex items-center gap-1 text-xs font-bold text-fuchsia-800"><Combine className="w-3.5 h-3.5" />{locale === "zh" ? "融合方案 C" : "Fusion C"}</span>
        {onOpenFusionDraft && <button type="button" onClick={() => onOpenFusionDraft(artifact, messageId)} className="text-xs font-semibold text-fuchsia-700 hover:bg-fuchsia-100 rounded-lg px-2 py-1 cursor-pointer">{locale === "zh" ? "打开方案 C" : "Open C"}</button>}
      </div>
      <p className="mt-2 text-xs font-semibold text-slate-800">{artifact.versionTitle}</p>
      <p className="mt-1 text-xs text-slate-600">{artifact.summary}</p>
      <p className="mt-2 text-[11px] text-fuchsia-700">{locale === "zh" ? "布局" : "Layout"} {artifact.recipe.layout} · {locale === "zh" ? "视觉" : "Visual"} {artifact.recipe.visual} · {locale === "zh" ? "交互" : "Behavior"} {artifact.recipe.behavior}</p>
      <p className="mt-1 text-[11px] text-slate-500">{artifact.selectedVersionId ? (locale === "zh" ? "已采纳为独立版本，A/B 原方案保留" : "Adopted as a version; A/B preserved") : (locale === "zh" ? "独立草稿 · 未覆盖当前版本" : "Independent draft · Current version unchanged")}</p>
    </div>;
  }

  if (artifact.type === "race_result") {
    return (
      <div className="mt-2.5 rounded-2xl border border-violet-200 bg-gradient-to-b from-violet-50/60 to-white p-3.5 shadow-2xs">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-violet-100 text-violet-800">
            <Trophy className="w-3 h-3" />
            {t("raceCardBadge")}
          </span>
          {onOpenRaceComparison && (
            <button
              type="button"
              onClick={() => onOpenRaceComparison(artifact, messageId)}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-violet-700 hover:bg-violet-100/70 px-2.5 py-0.5 rounded-lg transition cursor-pointer"
            >
              <Columns2 className="w-3 h-3" />
              {t("raceReopenBtn")}
            </button>
          )}
        </div>

        {onOpenFusion && messageId && artifact.candidates.filter((candidate) => candidate.status === "ready" && candidate.files).length === 2 && <button type="button" onClick={() => onOpenFusion(artifact, messageId)} className="mb-2.5 inline-flex items-center gap-1.5 rounded-lg bg-violet-600 text-white px-3 py-1.5 text-xs font-semibold cursor-pointer"><Combine className="w-3.5 h-3.5" />{locale === "zh" ? "方案融合台" : "Fusion Studio"}</button>}
        <div className="grid grid-cols-2 gap-2">
          {artifact.candidates.map((cand) => {
            const isWinner = artifact.selectedLaneId === cand.laneId;
            return (
              <div
                key={cand.laneId}
                className={`rounded-xl border p-2.5 text-xs ${
                  isWinner
                    ? "border-emerald-300 bg-emerald-50/60"
                    : "border-slate-200/80 bg-slate-50/70"
                }`}
              >
                <div className="flex items-center justify-between gap-1 mb-1">
                  <span className="font-bold text-slate-900 truncate">
                    {cand.laneId} · {cand.modelLabel}
                  </span>
                  {isWinner && (
                    <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100 px-1.5 py-0.2 rounded">
                      🏆
                    </span>
                  )}
                </div>
                <div className="text-[10px] text-slate-500 truncate">
                  {locale === "zh" ? cand.styleLabelZh : cand.styleLabelEn}
                </div>
                {cand.durationMs && (
                  <div className="text-[10px] font-mono text-slate-400 mt-1">
                    ⚡ {(cand.durationMs / 1000).toFixed(1)}s
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return null;
}
