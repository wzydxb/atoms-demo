"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Combine, Loader2, Plus, X } from "lucide-react";
import type { ChatMessage, FusionArtifact, FusionRecipe, ProjectDetail, RaceCandidate } from "@/lib/types";
import type { FusionStreamEvent } from "@/app/api/projects/[id]/fusion/route";
import { useI18n } from "@/lib/i18n";
import { loadSavedLlmConfig } from "./ApiSettingsModal";
import { CodeWorkspace } from "./CodeWorkspace";

type FusionDraft = { messageId: string; artifact: FusionArtifact };
export interface FusionSource { messageId: string; candidates: RaceCandidate[] }

function FusionPreview({ files, onStatus }: { files: Record<string, string>; onStatus: (ready: boolean, error?: string) => void }) {
  const { locale } = useI18n();
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const [nonce, setNonce] = useState(0);
  const sent = useRef(false);
  const running = useRef(false);
  const failed = useRef(false);
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return;
      if (event.data?.type === "ATOMS_SANDBOX_READY") setReady(true);
      else if (sent.current && event.data?.type === "ATOMS_RUNTIME_OK") { running.current = true; failed.current = false; onStatus(true); }
      else if (sent.current && event.data?.type === "ATOMS_RUNTIME_ERROR") { running.current = false; failed.current = true; onStatus(false, event.data.errorMessage || "Preview failed"); }
    };
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [onStatus]);
  useEffect(() => {
    if (!ready) return;
    sent.current = true;
    onStatus(false);
    frame.current?.contentWindow?.postMessage({ type: "ATOMS_RENDER_FILES", files, entryFile: "src/App.tsx", forceRemount: true }, window.location.origin);
  }, [ready, files, onStatus]);
  useEffect(() => {
    const timer = setTimeout(() => { if (!running.current && !failed.current) onStatus(false, "预览未就绪，请重新加载 / Preview not ready; reload to retry"); }, 15000);
    return () => clearTimeout(timer);
  }, [nonce, onStatus]);
  return <div className="h-full min-h-0 flex flex-col">
    <div className="shrink-0 flex justify-end px-3 py-1 bg-slate-50 border-b border-slate-200">
      <button type="button" onClick={() => { sent.current = false; running.current = false; failed.current = false; setReady(false); onStatus(false); setNonce((value) => value + 1); }} className="text-xs text-slate-500 hover:text-blue-600 cursor-pointer">↻ {locale === "zh" ? "重新加载预览" : "Reload preview"}</button>
    </div>
    <iframe key={nonce} ref={frame} src="/sandbox-frame" title="Fusion C Preview" onLoad={() => frame.current?.contentWindow?.postMessage({ type: "ATOMS_SANDBOX_PING" }, window.location.origin)} className="flex-1 min-h-0 w-full border-0 bg-white" />
  </div>;
}

export function FusionWorkbench({ projectId, source, initialDraft, onSaved, onAdopted, onClose }: {
  projectId: string;
  source: FusionSource;
  initialDraft?: FusionDraft;
  onSaved: (message: ChatMessage) => void;
  onAdopted: (project: ProjectDetail) => void;
  onClose: () => void;
}) {
  const { locale } = useI18n();
  const zh = locale === "zh";
  const [recipe, setRecipe] = useState<FusionRecipe>(initialDraft?.artifact.recipe || { layout: "A", visual: "B", behavior: "A", regions: [], instruction: "" });
  const [draft, setDraft] = useState<FusionDraft | undefined>(initialDraft);
  const [generating, setGenerating] = useState(false);
  const [chars, setChars] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);
  const [previewReady, setPreviewReady] = useState(false);
  const [adopting, setAdopting] = useState(false);
  const [view, setView] = useState<"preview" | "code">("preview");
  const abortRef = useRef<AbortController | null>(null);
  useEffect(() => () => abortRef.current?.abort(), []);
  const onPreviewStatus = useCallback((ready: boolean, message?: string) => { setPreviewReady(ready); setRuntimeError(message || null); }, []);
  const changed = draft && JSON.stringify(recipe) !== JSON.stringify(draft.artifact.recipe);
  const laneLabel = (lane: "A" | "B") => `${lane} · ${source.candidates.find((candidate) => candidate.laneId === lane)?.modelLabel || lane}`;

  const generate = async () => {
    if (generating || adopting) return;
    setGenerating(true); setChars(0); setError(null);
    const controller = new AbortController(); abortRef.current = controller;
    let saved = false;
    try {
      const response = await fetch(`/api/projects/${projectId}/fusion`, { method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
        body: JSON.stringify({ sourceMessageId: source.messageId, recipe, locale, customLlm: loadSavedLlmConfig(), previousFusionMessageId: draft?.messageId, errorContext: runtimeError }) });
      if (!response.ok || !response.body) { const body = await response.json().catch(() => ({})); throw new Error(body.error || `Fusion request failed (${response.status})`); }
      const consume = (line: string) => {
        if (!line.trim().startsWith("data:")) return;
        const event = JSON.parse(line.trim().slice(5)) as FusionStreamEvent;
        if (event.type === "progress") setChars(event.chars);
        else if (event.type === "error") throw new Error(event.message);
        else if (event.type === "fusion_saved" && event.message.artifact?.type === "fusion_result") {
          saved = true; setPreviewReady(false); setRuntimeError(null); setView("preview");
          setDraft({ messageId: event.message.id, artifact: event.message.artifact }); onSaved(event.message);
        }
      };
      const reader = response.body.getReader(); const decoder = new TextDecoder(); let buffer = "";
      try {
        while (true) {
          const result = await reader.read(); if (result.done) break;
          buffer += decoder.decode(result.value, { stream: true });
          const lines = buffer.split("\n"); buffer = lines.pop() || "";
          for (const line of lines) consume(line);
        }
        consume(buffer + decoder.decode());
        if (!saved) throw new Error(zh ? "融合连接已中断，请重试。" : "Fusion stream ended without a draft. Please retry.");
      } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
    } catch (failure) { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Fusion failed"); }
    finally { setGenerating(false); abortRef.current = null; }
  };

  const adopt = async () => {
    if (!draft || !previewReady || runtimeError || changed || generating || adopting || draft.artifact.selectedVersionId) return;
    setAdopting(true); setError(null);
    try {
      const response = await fetch(`/api/projects/${projectId}/fusion/select`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messageId: draft.messageId, locale }) });
      const body = await response.json(); if (!response.ok) throw new Error(body.error || "Adoption failed");
      onAdopted(body.project); onClose();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Adoption failed"); }
    finally { setAdopting(false); }
  };

  return <div className="fixed inset-0 z-[80] bg-slate-950/60 flex items-center justify-center p-3" role="dialog" aria-modal="true" aria-label={zh ? "方案融合台" : "Solution Fusion Studio"}>
    <div className="w-full max-w-[1500px] h-[92vh] flex flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
      <header className="shrink-0 flex items-center justify-between gap-3 px-5 py-3 border-b border-slate-200">
        <div><h2 className="text-base font-bold flex items-center gap-2"><Combine className="w-5 h-5 text-violet-600" />{zh ? "方案融合台" : "Solution Fusion Studio"}</h2>
          <p className="text-xs text-slate-500 mt-1">{zh ? "挑选 A/B 的优点，生成独立方案 C；确认采纳前，不覆盖任何现有方案。" : "Combine strengths of A/B into an independent C. Existing versions stay unchanged until adoption."}</p></div>
        <button type="button" disabled={adopting} aria-label={zh ? "关闭融合台" : "Close fusion studio"} onClick={() => { abortRef.current?.abort(); onClose(); }} className="p-2 rounded-lg hover:bg-slate-100 cursor-pointer disabled:opacity-40"><X className="w-5 h-5" /></button>
      </header>
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
        <aside className="w-full lg:w-80 shrink-0 max-h-[35vh] lg:max-h-none overflow-y-auto border-b lg:border-b-0 lg:border-r border-slate-200 p-4 space-y-4 bg-slate-50">
          <div className="text-xs text-slate-500 space-y-1">{source.candidates.map((candidate) => <div key={candidate.laneId} className="truncate" title={candidate.modelLabel}>{laneLabel(candidate.laneId)}</div>)}</div>
          {([['layout', zh ? '页面布局来自' : 'Layout from'], ['visual', zh ? '配色与视觉来自' : 'Visual style from'], ['behavior', zh ? '交互逻辑来自' : 'Behavior from']] as const).map(([field, label]) => <label key={field} className="block text-xs font-semibold text-slate-700">{label}
            <select disabled={generating || adopting} value={recipe[field]} onChange={(event) => setRecipe((previous) => ({ ...previous, [field]: event.target.value as "A" | "B" }))} className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white p-2 text-xs font-normal">
              <option value="A">{laneLabel("A")}</option><option value="B">{laneLabel("B")}</option>
            </select>
          </label>)}
          <div>
            <div className="text-xs font-semibold text-slate-700">{zh ? "组件 / 页面区域规则（可选）" : "Component / region rules (optional)"}</div>
            <p className="text-[11px] text-slate-500 mt-1">{zh ? "例如保留 A 的导航栏、B 的统计卡片。区域规则优先于上方整体选择。" : "For example: A's navigation or B's stat cards. Region rules override general choices."}</p>
            {recipe.regions.map((region, index) => <div key={index} className="mt-2 flex items-start gap-1">
              <select aria-label={`${zh ? "区域来源" : "Region source"} ${index + 1}`} disabled={generating || adopting} value={region.source} onChange={(event) => setRecipe((previous) => ({ ...previous, regions: previous.regions.map((item, i) => i === index ? { ...item, source: event.target.value as "A" | "B" } : item) }))} className="rounded-lg border p-2 bg-white text-xs"><option>A</option><option>B</option></select>
              <input aria-label={`${zh ? "区域描述" : "Region description"} ${index + 1}`} disabled={generating || adopting} value={region.description} maxLength={300} placeholder={zh ? "导航栏 / 内容卡片 / 计分区…" : "Navigation / cards / score panel…"} onChange={(event) => setRecipe((previous) => ({ ...previous, regions: previous.regions.map((item, i) => i === index ? { ...item, description: event.target.value } : item) }))} className="min-w-0 flex-1 rounded-lg border p-2 text-xs" />
              <button type="button" disabled={generating || adopting} aria-label={`${zh ? "移除区域" : "Remove region"} ${index + 1}`} onClick={() => setRecipe((previous) => ({ ...previous, regions: previous.regions.filter((_, i) => i !== index) }))} className="p-2 cursor-pointer"><X className="w-3 h-3" /></button>
            </div>)}
            <button type="button" disabled={generating || adopting || recipe.regions.length >= 4} onClick={() => setRecipe((previous) => ({ ...previous, regions: [...previous.regions, { source: "A", description: "" }] }))} className="mt-2 text-xs text-violet-700 inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"><Plus className="w-3 h-3" />{zh ? "添加区域规则" : "Add region rule"}</button>
          </div>
          <label className="block text-xs font-semibold text-slate-700">{zh ? "补充要求（可选）" : "Additional requirements (optional)"}
            <textarea value={recipe.instruction} maxLength={1200} disabled={generating || adopting} onChange={(event) => setRecipe((previous) => ({ ...previous, instruction: event.target.value }))} placeholder={zh ? "例如保持中文，保留计分功能，移动端也能操作。" : "For example: keep scoring and mobile controls."} className="mt-1.5 w-full rounded-lg border p-2 text-xs font-normal min-h-20" />
          </label>
          <button type="button" disabled={generating || adopting} onClick={generate} className="w-full rounded-xl px-3 py-2.5 bg-violet-600 hover:bg-violet-700 text-white font-semibold text-sm cursor-pointer disabled:opacity-50 flex justify-center items-center gap-2">{generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Combine className="w-4 h-4" />}{generating ? (zh ? "正在融合…" : "Generating…") : draft ? (zh ? "重新生成方案 C" : "Generate another C") : (zh ? "生成融合方案 C" : "Generate Fusion C")}</button>
          {generating && <div className="text-xs text-slate-500">{chars} {zh ? "字符已生成；完成校验后保存草稿" : "characters generated; draft saved after validation"}<button type="button" onClick={() => abortRef.current?.abort()} className="ml-2 text-rose-600 cursor-pointer">{zh ? "停止" : "Stop"}</button></div>}
        </aside>
        <main className="flex-1 min-w-0 min-h-0 flex flex-col">
          {error && <div role="alert" className="shrink-0 p-3 text-xs text-rose-800 bg-rose-50 border-b border-rose-200 break-words">{error}</div>}
          {!draft ? <div className="flex-1 flex flex-col items-center justify-center gap-3 p-8 text-center text-slate-500"><Combine className="w-10 h-10 text-violet-300" /><h3 className="font-semibold text-slate-700">{zh ? "方案 C 将出现在这里" : "Fusion C will appear here"}</h3><p className="text-sm max-w-md">{zh ? "选择布局、视觉和交互的来源，按需要指定组件或区域，再生成可独立试玩的融合草稿。" : "Choose sources for layout, visual style and behavior, optionally name regions, then generate a playable independent draft."}</p></div> : <>
            <div className="shrink-0 px-4 py-3 border-b border-slate-200 space-y-2">
              <div className="flex flex-wrap gap-2 items-center justify-between"><h3 className="text-sm font-bold">C · {draft.artifact.versionTitle}</h3><span className="text-[11px] text-slate-500">{draft.artifact.model}</span></div>
              <p className="text-xs text-slate-600">{draft.artifact.summary}</p>
              <div className="text-[11px] text-violet-700">{zh ? "已保存配方" : "Saved recipe"}: {zh ? "布局" : "layout"} {draft.artifact.recipe.layout} · {zh ? "视觉" : "visual"} {draft.artifact.recipe.visual} · {zh ? "交互" : "behavior"} {draft.artifact.recipe.behavior}{draft.artifact.recipe.regions.map((region, index) => <span key={index}> · {region.source}: {region.description}</span>)}</div>
              {changed && <p className="text-xs text-amber-700">{zh ? "选择已改变；重新生成后才会应用新规则。" : "Selections changed; regenerate to apply the new recipe."}</p>}
              {runtimeError && <p role="alert" className="text-xs text-rose-700 break-words">{runtimeError}</p>}
              <div className="flex flex-wrap gap-2 items-center">
                <button type="button" onClick={() => setView("preview")} className={`rounded-lg px-3 py-1 text-xs cursor-pointer ${view === "preview" ? "bg-blue-600 text-white" : "bg-slate-100"}`}>{zh ? "预览 C" : "Preview C"}</button>
                <button type="button" onClick={() => setView("code")} className={`rounded-lg px-3 py-1 text-xs cursor-pointer ${view === "code" ? "bg-blue-600 text-white" : "bg-slate-100"}`}>{zh ? "源码 C" : "Source C"}</button>
                <span className="text-[11px] text-slate-500">{runtimeError ? (zh ? "预览报错，不能采纳" : "Preview error; cannot adopt") : previewReady ? (zh ? "代码校验通过 · 预览已加载，请先试玩" : "Code validated · Preview loaded; test before adopting") : (zh ? "代码校验通过 · 加载预览中" : "Code validated · Loading preview")}</span>
                <button type="button" onClick={adopt} disabled={adopting || generating || !previewReady || !!runtimeError || !!changed || !!draft.artifact.selectedVersionId} className="ml-auto rounded-lg px-3 py-1.5 bg-emerald-600 text-white text-xs font-semibold cursor-pointer disabled:opacity-40">{adopting ? (zh ? "正在采纳…" : "Adopting…") : draft.artifact.selectedVersionId ? (zh ? "已采纳 C" : "C adopted") : (zh ? "采纳 C 为新版本" : "Adopt C as a new version")}</button>
              </div>
            </div>
            <div className={view === "preview" ? "flex-1 min-h-0" : "hidden"}><FusionPreview key={draft.messageId} files={draft.artifact.files} onStatus={onPreviewStatus} /></div>
            {view === "code" && <div className="flex-1 min-h-0"><CodeWorkspace files={draft.artifact.files} streamingFile={null} readOnly compact onSaveFiles={async () => {}} /></div>}
          </>}
        </main>
      </div>
    </div>
  </div>;
}
