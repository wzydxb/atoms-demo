"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Combine,
  Trophy,
  Loader2,
  Columns2,
  Maximize2,
  Sparkles,
  AlertTriangle,
  Check,
  X,
  Zap,
} from "lucide-react";
import { RaceCandidate } from "@/lib/types";
import { useI18n } from "@/lib/i18n";

interface LaneFrameProps {
  candidate: RaceCandidate;
  isPicked: boolean;
  selectingLane: "A" | "B" | null;
  onPickWinner: (candidate: RaceCandidate) => void;
  onRetry?: (candidate: RaceCandidate, error?: string) => void;
  isStreaming?: boolean;
}

function RaceSandboxLane({
  candidate,
  isPicked,
  selectingLane,
  onPickWinner,
  onRetry,
  isStreaming,
}: LaneFrameProps) {
  const { locale, t } = useI18n();
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [frameReady, setFrameReady] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewRunning, setPreviewRunning] = useState(false);
  const [frameNonce, setFrameNonce] = useState(0);
  const renderSent = useRef(false);
  const [elapsedSec, setElapsedSec] = useState(0);

  // Live stopwatch while streaming
  useEffect(() => {
    if (candidate.status !== "streaming") return;
    const started = Date.now();
    const timer = setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - started) / 100) / 10);
    }, 200);
    return () => clearInterval(timer);
  }, [candidate.status]);

  // Listen ONLY to this specific iframe's ATOMS_SANDBOX_READY event!
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source !== iframeRef.current?.contentWindow) return;
      if (e.data?.type === "ATOMS_SANDBOX_READY") {
        setFrameReady(true);
      } else if (renderSent.current && e.data?.type === "ATOMS_RUNTIME_ERROR") {
        setPreviewError(e.data.errorMessage || "Preview failed");
        setPreviewRunning(false);
      } else if (renderSent.current && e.data?.type === "ATOMS_RUNTIME_OK") {
        setPreviewError(null);
        setPreviewRunning(true);
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  // Push candidate files into this lane's sandbox iframe once ready
  useEffect(() => {
    if (!frameReady || candidate.status !== "ready" || !candidate.files) return;
    renderSent.current = true;
    setPreviewError(null);
    setPreviewRunning(false);
    iframeRef.current?.contentWindow?.postMessage(
      {
        type: "ATOMS_RENDER_FILES",
        files: candidate.files,
        entryFile: "src/App.tsx",
        forceRemount: true,
      },
      "*"
    );
  }, [frameReady, candidate.status, candidate.files]);

  useEffect(() => {
    if (candidate.status !== "ready" || previewError) return;
    const timer = setTimeout(() => {
      if (!previewRunning) setPreviewError(locale === "zh" ? "预览加载超时，请重新加载。" : "Preview timed out. Reload to try again.");
    }, 15000);
    return () => clearTimeout(timer);
  }, [candidate.status, frameNonce, locale, previewRunning, previewError]);

  const reloadPreview = () => {
    renderSent.current = false;
    setFrameReady(false);
    setPreviewRunning(false);
    setPreviewError(null);
    setFrameNonce((value) => value + 1);
  };

  const isLaneA = candidate.laneId === "A";
  const styleLabel =
    locale === "zh" ? candidate.styleLabelZh : candidate.styleLabelEn;
  const totalLines = candidate.files
    ? Object.values(candidate.files).reduce(
        (acc, c) => acc + c.split("\n").length,
        0
      )
    : 0;
  const finalSec = candidate.durationMs
    ? (candidate.durationMs / 1000).toFixed(1)
    : elapsedSec.toFixed(1);

  return (
    <div
      className={`flex flex-col h-full min-h-0 bg-white rounded-2xl border overflow-hidden shadow-sm transition ${
        isPicked
          ? "border-emerald-400 ring-2 ring-emerald-400/25"
          : isLaneA
          ? "border-blue-200/90"
          : "border-violet-200/90"
      }`}
    >
      {/* Candidate Lane Header */}
      <div className="px-3.5 py-2.5 border-b border-slate-200/80 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`w-6 h-6 rounded-lg text-xs font-extrabold text-white flex items-center justify-center shrink-0 ${
              isLaneA ? "bg-[#3B66F5]" : "bg-violet-600"
            }`}
          >
            {candidate.laneId}
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-slate-900 truncate">
                {candidate.modelLabel}
              </span>
              <span
                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border whitespace-nowrap ${
                  isLaneA
                    ? "bg-blue-50 text-[#3B66F5] border-blue-200"
                    : "bg-violet-50 text-violet-700 border-violet-200"
                }`}
              >
                {styleLabel}
              </span>
            </div>
            <div className="text-[10px] text-slate-400 font-mono flex items-center gap-2 mt-0.5">
              <span>⚡ {finalSec}s</span>
              {totalLines > 0 && <span>· {totalLines} lines</span>}
              {candidate.status === "streaming" &&
                (candidate.charsStreamed ?? 0) > 0 && (
                  <span>· {candidate.charsStreamed} chars</span>
                )}
            </div>
          </div>
        </div>

        {/* Pick Winner CTA */}
        <div>
          {isPicked ? (
            <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-full">
              <Check className="w-3.5 h-3.5" />
              {t("racePickedBadge")}
            </span>
          ) : (
            <button
              type="button"
              disabled={
                candidate.status !== "ready" || !previewRunning || !!previewError || selectingLane !== null
              }
              onClick={() => onPickWinner(candidate)}
              className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-1.5 rounded-full shadow-2xs transition cursor-pointer disabled:opacity-40 ${
                isLaneA
                  ? "bg-[#3B66F5] hover:bg-[#2F56DF] text-white"
                  : "bg-violet-600 hover:bg-violet-700 text-white"
              }`}
            >
              {selectingLane === candidate.laneId ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Trophy className="w-3.5 h-3.5" />
              )}
              <span>{t("racePickWinner")}</span>
            </button>
          )}
        </div>
      </div>

      {/* Candidate Sandbox Stage */}
      <div className="flex-1 min-h-0 relative bg-white overflow-hidden">
        {candidate.status === "ready" && !previewRunning && !previewError && (
          <div className="absolute inset-0 z-10 bg-white flex items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin" />
            {locale === "zh" ? "正在加载预览…" : "Loading preview…"}
          </div>
        )}
        {candidate.status === "ready" && previewError && (
          <div className="absolute inset-0 z-20 bg-rose-50 flex flex-col items-center justify-center p-5 gap-3 text-center">
            <AlertTriangle className="w-6 h-6 text-rose-500" />
            <p className="text-xs text-rose-800 break-words max-w-full">{previewError}</p>
            <button type="button" onClick={reloadPreview} className="rounded-lg bg-white border px-3 py-2 text-xs cursor-pointer">
              {locale === "zh" ? "重新加载预览" : "Reload preview"}
            </button>
            {onRetry && <button type="button" disabled={isStreaming} onClick={() => onRetry(candidate, previewError)} className="rounded-lg bg-violet-600 text-white px-3 py-2 text-xs cursor-pointer disabled:opacity-40">
              {locale === "zh" ? "修复并重新赛马" : "Fix and rerun race"}
            </button>}
          </div>
        )}
        {candidate.status === "streaming" && (
          <div className="absolute inset-0 z-10 bg-gradient-to-b from-slate-50 to-white flex flex-col items-center justify-center p-6 text-center">
            <div
              className={`w-12 h-12 rounded-2xl flex items-center justify-center mb-3 shadow-sm ${
                isLaneA
                  ? "bg-blue-50 text-[#3B66F5]"
                  : "bg-violet-50 text-violet-600"
              }`}
            >
              <Loader2 className="w-6 h-6 animate-spin" />
            </div>
            <div className="text-sm font-bold text-slate-900">
              {candidate.modelLabel}
            </div>
            <p className="text-xs text-slate-500 mt-1">{t("raceGenerating")}</p>
            <div className="w-48 h-1.5 bg-slate-100 rounded-full overflow-hidden mt-4">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  isLaneA ? "bg-[#3B66F5]" : "bg-violet-600"
                }`}
                style={{
                  width: `${Math.min(
                    95,
                    12 + Math.round(((candidate.charsStreamed || 0) / 6500) * 85)
                  )}%`,
                }}
              />
            </div>
          </div>
        )}

        {candidate.status === "error" && (
          <div className="absolute inset-0 z-10 bg-rose-50/50 flex flex-col items-center justify-center p-6 text-center">
            <AlertTriangle className="w-7 h-7 text-rose-500 mb-2" />
            <p className="text-xs font-semibold text-rose-800 max-w-xs">
              {candidate.errorMessage}
            </p>
            {onRetry && <button type="button" disabled={isStreaming} onClick={() => onRetry(candidate)} className="mt-3 rounded-lg bg-violet-600 text-white px-3 py-2 text-xs cursor-pointer disabled:opacity-40">
              {locale === "zh" ? "重新赛马" : "Retry race"}
            </button>}
          </div>
        )}

        <iframe
          key={frameNonce}
          ref={iframeRef}
          onLoad={() => iframeRef.current?.contentWindow?.postMessage({ type: "ATOMS_SANDBOX_PING" }, window.location.origin)}
          src="/sandbox-frame"
          title={`Race Lane ${candidate.laneId}`}
          className="w-full h-full border-0 bg-white"
        />
      </div>
    </div>
  );
}

interface RaceArenaProps {
  candidates: RaceCandidate[];
  selectedLaneId?: "A" | "B";
  isStreaming: boolean;
  selectingLane: "A" | "B" | null;
  canClose: boolean;
  onClose: () => void;
  onOpenFusion?: () => void;
  onPickWinner: (candidate: RaceCandidate) => void;
  onRetry?: (candidate: RaceCandidate, error?: string) => void;
}

export function RaceArena({
  candidates,
  selectedLaneId,
  isStreaming,
  selectingLane,
  canClose,
  onClose,
  onOpenFusion,
  onPickWinner,
  onRetry,
}: RaceArenaProps) {
  const { t, locale } = useI18n();
  const [viewMode, setViewMode] = useState<"split" | "A" | "B">("split");

  const laneA = candidates.find((c) => c.laneId === "A");
  const laneB = candidates.find((c) => c.laneId === "B");

  return (
    <div className="h-full flex flex-col bg-[#F3F4F6] overflow-hidden">
      {/* Top Race Arena Status & View Switcher Bar */}
      <div className="h-11 bg-white border-b border-slate-200/90 px-3.5 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-full ${
              isStreaming
                ? "bg-violet-50 text-violet-700 border border-violet-200"
                : "bg-emerald-50 text-emerald-700 border border-emerald-200"
            }`}
          >
            {isStreaming ? (
              <Zap className="w-3.5 h-3.5 animate-pulse" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            <span className="truncate">
              {isStreaming ? t("raceInProgress") : t("raceFinishedPick")}
            </span>
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {onOpenFusion && <button type="button" onClick={onOpenFusion} disabled={isStreaming} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 bg-violet-600 text-white text-xs font-semibold cursor-pointer disabled:opacity-40"><Combine className="w-3.5 h-3.5" />{locale === "zh" ? "方案融合台" : "Fusion Studio"}</button>}
          <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-xl text-xs font-semibold">
            <button
              type="button"
              onClick={() => setViewMode("split")}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg transition cursor-pointer ${
                viewMode === "split"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t("raceSplitView")}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("A")}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg transition cursor-pointer ${
                viewMode === "A"
                  ? "bg-white text-[#3B66F5] shadow-2xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <Maximize2 className="w-3 h-3" />
              <span>A</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("B")}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg transition cursor-pointer ${
                viewMode === "B"
                  ? "bg-white text-violet-700 shadow-2xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <Maximize2 className="w-3 h-3" />
              <span>B</span>
            </button>
          </div>

          {canClose && !isStreaming && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
              title={t("exitBtn")}
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Side-by-Side (or Focused) Dual Live Sandbox Grid */}
      <div className="flex-1 p-3 overflow-hidden">
        <div
          className={`h-full grid gap-3 ${
            viewMode === "split"
              ? "grid-cols-1 grid-rows-2 xl:grid-cols-2 xl:grid-rows-1"
              : "grid-cols-1"
          }`}
        >
          {laneA && (viewMode === "split" || viewMode === "A") && (
            <RaceSandboxLane
              key="A"
              candidate={laneA}
              isPicked={selectedLaneId === "A"}
              selectingLane={selectingLane}
              onPickWinner={onPickWinner}
              onRetry={onRetry}
              isStreaming={isStreaming}
            />
          )}
          {laneB && (viewMode === "split" || viewMode === "B") && (
            <RaceSandboxLane
              key="B"
              candidate={laneB}
              isPicked={selectedLaneId === "B"}
              selectingLane={selectingLane}
              onPickWinner={onPickWinner}
              onRetry={onRetry}
              isStreaming={isStreaming}
            />
          )}
        </div>
      </div>
    </div>
  );
}
