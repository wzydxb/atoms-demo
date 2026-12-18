"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Keyboard,
  Monitor,
  Tablet,
  Smartphone,
  RotateCw,
  ExternalLink,
  Terminal,
  MousePointerClick,
  Type,
  Palette,
  Pin,
  Send,
  X,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Sparkles,
  Trash2,
} from "lucide-react";
import { nanoid } from "nanoid";
import { VisualEditPin } from "@/lib/types";
import { THEME_PRESETS } from "@/lib/agents";
import { useI18n, THEME_NAME_I18N } from "@/lib/i18n";

interface SelectedElementInfo {
  selector: string;
  tagName: string;
  label: string;
  isTextLeaf: boolean;
  originalText: string;
  rect: { top: number; left: number; width: number; height: number };
  computedStyles: {
    color: string;
    backgroundColor: string;
    fontSize: number;
    borderRadius: number;
    textAlign: string;
  };
}

interface ConsoleEntry {
  id: string;
  level: "log" | "warn" | "error";
  text: string;
  time: string;
}

interface AppViewerProps {
  files: Record<string, string>;
  entryFile: string;
  versionNumber?: number;
  publishedSlug: string | null;
  theme: string;
  onThemeChange: (themeId: string) => void;
  visualPins: VisualEditPin[];
  onVisualPinsChange: (pins: VisualEditPin[]) => void;
  onSubmitVisualEdits: (pins: VisualEditPin[], extraPrompt?: string) => void;
  onRuntimeError: (err: { errorMessage: string; stack?: string } | null) => void;
  isAgentBusy: boolean;
}

export function AppViewer({
  files,
  entryFile,
  versionNumber,
  publishedSlug,
  theme,
  onThemeChange,
  visualPins,
  onVisualPinsChange,
  onSubmitVisualEdits,
  onRuntimeError,
  isAgentBusy,
}: AppViewerProps) {
  const { locale, t } = useI18n();
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [sandboxReady, setSandboxReady] = useState(false);
  const [device, setDevice] = useState<"desktop" | "tablet" | "mobile">("desktop");
  const [visualMode, setVisualMode] = useState<"off" | "select" | "edit-text">("off");
  const [showThemeMenu, setShowThemeMenu] = useState(false);
  const [showConsole, setShowConsole] = useState(false);
  const [consoleLogs, setConsoleLogs] = useState<ConsoleEntry[]>([]);

  const [selectedEl, setSelectedEl] = useState<SelectedElementInfo | null>(null);
  const [draftText, setDraftText] = useState("");
  const [draftInstruction, setDraftInstruction] = useState("");
  const [draftStyles, setDraftStyles] = useState<Record<string, string>>({});
  const [fontSizeVal, setFontSizeVal] = useState(14);
  const [textColorVal, setTextColorVal] = useState("#111827");
  const [bgColorVal, setBgColorVal] = useState("#ffffff");
  const [radiusVal, setRadiusVal] = useState(12);
  const [textAlignVal, setTextAlignVal] = useState("left");

  const postToSandbox = useCallback((payload: Record<string, unknown>) => {
    iframeRef.current?.contentWindow?.postMessage(payload, "*");
  }, []);

  useEffect(() => {
    if (!sandboxReady) return;
    postToSandbox({
      type: "ATOMS_RENDER_FILES",
      files,
      entryFile,
    });
  }, [files, entryFile, sandboxReady, postToSandbox]);

  useEffect(() => {
    if (!sandboxReady) return;
    postToSandbox({
      type: "ATOMS_SET_VISUAL_MODE",
      mode: visualMode,
    });
    if (visualMode === "off") {
      setSelectedEl(null);
    }
  }, [visualMode, sandboxReady, postToSandbox]);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source !== iframeRef.current?.contentWindow) return;
      const data = e.data;
      if (!data || typeof data !== "object") return;

      if (data.type === "ATOMS_SANDBOX_READY") {
        setSandboxReady(true);
      } else if (data.type === "ATOMS_ELEMENT_SELECTED") {
        const el = data.element as SelectedElementInfo;
        setSelectedEl(el);
        setDraftText(el.originalText || "");
        setDraftInstruction("");
        setDraftStyles({});
        setFontSizeVal(el.computedStyles.fontSize || 14);
        setTextColorVal(el.computedStyles.color || "#111827");
        setBgColorVal(el.computedStyles.backgroundColor || "#ffffff");
        setRadiusVal(el.computedStyles.borderRadius || 0);
        setTextAlignVal(el.computedStyles.textAlign || "left");
      } else if (data.type === "ATOMS_INLINE_TEXT_CHANGED") {
        setDraftText(String(data.newText || ""));
      } else if (data.type === "ATOMS_RUNTIME_ERROR") {
        onRuntimeError({
          errorMessage: String(data.errorMessage || "Runtime error"),
          stack: data.stack ? String(data.stack) : undefined,
        });
      } else if (data.type === "ATOMS_RUNTIME_OK") {
        onRuntimeError(null);
      } else if (data.type === "ATOMS_CONSOLE_LOG") {
        setConsoleLogs((prev) => [
          ...prev.slice(-49),
          {
            id: nanoid(6),
            level: data.level || "log",
            text: String(data.text || ""),
            time: new Date().toLocaleTimeString(),
          },
        ]);
      }
    };

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [onRuntimeError]);

  const applyLiveStyleChange = (key: string, value: string) => {
    if (!selectedEl) return;
    const nextStyles = { ...draftStyles, [key]: value };
    setDraftStyles(nextStyles);
    postToSandbox({
      type: "ATOMS_PREVIEW_PATCH",
      selector: selectedEl.selector,
      styles: { [key]: value },
    });
  };

  const applyLiveTextChange = (nextText: string) => {
    setDraftText(nextText);
    if (!selectedEl) return;
    postToSandbox({
      type: "ATOMS_PREVIEW_PATCH",
      selector: selectedEl.selector,
      newText: nextText,
    });
  };

  const buildCurrentPin = (): VisualEditPin | null => {
    if (!selectedEl) return null;
    const hasTextDiff =
      selectedEl.isTextLeaf && draftText.trim() !== selectedEl.originalText.trim();
    const hasStyleDiff = Object.keys(draftStyles).length > 0;
    const hasInstruction = draftInstruction.trim().length > 0;

    if (!hasTextDiff && !hasStyleDiff && !hasInstruction) {
      return {
        id: nanoid(6),
        selector: selectedEl.selector,
        tagName: selectedEl.tagName,
        label: selectedEl.label,
        originalText: selectedEl.originalText,
        styleChanges: {},
        instruction: "Refine styling and visual polish of this element",
      };
    }

    return {
      id: nanoid(6),
      selector: selectedEl.selector,
      tagName: selectedEl.tagName,
      label: selectedEl.label,
      originalText: selectedEl.originalText,
      newText: hasTextDiff ? draftText : undefined,
      styleChanges: draftStyles,
      instruction: draftInstruction.trim(),
    };
  };

  const handlePinCurrent = () => {
    if (visualPins.length >= 5) return;
    const pin = buildCurrentPin();
    if (!pin) return;
    onVisualPinsChange([...visualPins, pin]);
    setSelectedEl(null);
    postToSandbox({ type: "ATOMS_CLEAR_SELECTION" });
  };

  const handleSendCurrentImmediately = () => {
    const pin = buildCurrentPin();
    const batch = pin ? [...visualPins, pin] : [...visualPins];
    if (batch.length === 0) return;
    setSelectedEl(null);
    setVisualMode("off");
    postToSandbox({ type: "ATOMS_CLEAR_SELECTION" });
    onSubmitVisualEdits(batch);
  };

  const handleRefresh = () => {
    postToSandbox({
      type: "ATOMS_RENDER_FILES",
      files,
      entryFile,
      forceRemount: true,
    });
  };

  const frameWidthClass =
    device === "mobile"
      ? "w-[390px] h-[94%] rounded-[28px] border-[6px] border-slate-800 shadow-2xl"
      : device === "tablet"
      ? "w-[768px] h-[96%] rounded-2xl border border-slate-300 shadow-lg"
      : "w-full h-full";

  return (
    <div className="h-full flex flex-col bg-[#F3F4F6] relative overflow-hidden">
      {/* Top App Viewer Toolbar */}
      <div className="h-11 bg-white border-b border-slate-200/90 px-3 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1">
          <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-lg">
            <button
              onClick={() => setDevice("desktop")}
              className={`p-1.5 rounded-md transition cursor-pointer ${
                device === "desktop"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
              title="Desktop"
            >
              <Monitor className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setDevice("tablet")}
              className={`p-1.5 rounded-md transition cursor-pointer ${
                device === "tablet"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
              title="Tablet (768px)"
            >
              <Tablet className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setDevice("mobile")}
              className={`p-1.5 rounded-md transition cursor-pointer ${
                device === "mobile"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
              title="Mobile (390px)"
            >
              <Smartphone className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            onClick={handleRefresh}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition cursor-pointer"
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Center Live App URL Pill */}
        <div className="hidden sm:flex items-center gap-2 bg-slate-100/90 border border-slate-200/80 rounded-full px-3.5 py-1 text-xs text-slate-600 max-w-md truncate">
          <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
          <span className="font-mono text-[11px] truncate">
            {publishedSlug
              ? `/app/${publishedSlug}`
              : `preview.atoms.local/${versionNumber ? `v${versionNumber}` : "draft"}`}
          </span>
        </div>

        {/* Right Controls: Console & Open Standalone */}
        <div className="flex items-center gap-1.5">
          <button type="button" disabled={!sandboxReady || visualMode !== "off"} onClick={() => {
            iframeRef.current?.focus();
            iframeRef.current?.contentWindow?.focus();
            postToSandbox({ type: "ATOMS_FOCUS_PREVIEW" });
          }} aria-label={locale === "zh" ? "键盘操作" : "Keyboard controls"} title={locale === "zh" ? "将键盘焦点移入预览，点击输入框即可继续编辑" : "Focus the preview for keyboard controls; click an input to resume editing"}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer disabled:opacity-40">
            <Keyboard className="w-3.5 h-3.5" /><span className="hidden md:inline">{locale === "zh" ? "键盘操作" : "Keyboard"}</span>
          </button>
          <button
            onClick={() => setShowConsole(!showConsole)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
              showConsole
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Terminal className="w-3.5 h-3.5" />
            <span className="hidden md:inline">{t("consoleBtn")}</span>
            {consoleLogs.length > 0 && (
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-slate-200 text-slate-700">
                {consoleLogs.length}
              </span>
            )}
          </button>

          {publishedSlug && (
            <a
              href={`/app/${publishedSlug}`}
              target="_blank"
              rel="noreferrer"
              className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      </div>

      {/* Main Preview Stage */}
      <div className="flex-1 flex items-center justify-center overflow-auto relative p-0">
        <div className={`bg-white overflow-hidden transition-all duration-300 ${frameWidthClass}`}>
          <iframe
            ref={iframeRef}
            src="/sandbox-frame"
            title="Atoms Live App Preview"
            className="w-full h-full border-0 bg-white"
          />
        </div>

        {/* Visual Mode Active Banner Hint */}
        {visualMode !== "off" && !selectedEl && (
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 bg-[#3B66F5] text-white text-xs font-medium px-3.5 py-1.5 rounded-full shadow-lg flex items-center gap-2 pointer-events-none whitespace-nowrap">
            <Sparkles className="w-3.5 h-3.5" />
            {visualMode === "select"
              ? t("visualHintSelect")
              : t("visualHintText")}
          </div>
        )}

        {/* Floating Visual Editor Context Toolbar */}
        {visualMode !== "off" && selectedEl && (
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-30 w-[94%] max-w-[520px] bg-white/98 backdrop-blur-md border border-slate-200 rounded-2xl shadow-2xl p-3.5 animate-in fade-in slide-in-from-bottom-2">
            <div className="flex items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-slate-100">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-md bg-blue-50 text-[#3B66F5] border border-blue-200">
                  &lt;{selectedEl.tagName}&gt;
                </span>
                <span className="text-xs font-medium text-slate-700 truncate">
                  {selectedEl.label}
                </span>
              </div>
              <button
                onClick={() => {
                  setSelectedEl(null);
                  postToSandbox({ type: "ATOMS_CLEAR_SELECTION" });
                }}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Structured Live Visual Controls */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-2.5">
              <div className="bg-slate-50 border border-slate-200/80 rounded-xl px-2.5 py-1.5 flex items-center justify-between">
                <span className="text-[10px] font-semibold text-slate-400 uppercase">
                  {t("sizeLabel")}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      const next = Math.max(10, fontSizeVal - 2);
                      setFontSizeVal(next);
                      applyLiveStyleChange("fontSize", `${next}px`);
                    }}
                    className="w-5 h-5 rounded bg-white border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    -
                  </button>
                  <span className="text-xs font-mono font-semibold text-slate-800 w-7 text-center">
                    {fontSizeVal}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const next = Math.min(64, fontSizeVal + 2);
                      setFontSizeVal(next);
                      applyLiveStyleChange("fontSize", `${next}px`);
                    }}
                    className="w-5 h-5 rounded bg-white border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>

              <label className="bg-slate-50 border border-slate-200/80 rounded-xl px-2.5 py-1.5 flex items-center justify-between cursor-pointer">
                <span className="text-[10px] font-semibold text-slate-400 uppercase">
                  {t("textLabel")}
                </span>
                <input
                  type="color"
                  value={textColorVal}
                  onChange={(e) => {
                    setTextColorVal(e.target.value);
                    applyLiveStyleChange("color", e.target.value);
                  }}
                  className="w-5 h-5 rounded border-0 p-0 bg-transparent cursor-pointer"
                />
              </label>

              <label className="bg-slate-50 border border-slate-200/80 rounded-xl px-2.5 py-1.5 flex items-center justify-between cursor-pointer">
                <span className="text-[10px] font-semibold text-slate-400 uppercase">
                  {t("fillLabel")}
                </span>
                <input
                  type="color"
                  value={bgColorVal}
                  onChange={(e) => {
                    setBgColorVal(e.target.value);
                    applyLiveStyleChange("backgroundColor", e.target.value);
                  }}
                  className="w-5 h-5 rounded border-0 p-0 bg-transparent cursor-pointer"
                />
              </label>

              <div className="bg-slate-50 border border-slate-200/80 rounded-xl px-2 py-1.5 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => {
                    const presets = [0, 8, 16, 28];
                    const next =
                      presets[(presets.indexOf(radiusVal) + 1) % presets.length] ?? 12;
                    setRadiusVal(next);
                    applyLiveStyleChange("borderRadius", `${next}px`);
                  }}
                  className="text-[10px] font-semibold text-slate-600 hover:text-blue-600 cursor-pointer"
                >
                  R:{radiusVal}px
                </button>
                <div className="flex items-center gap-0.5">
                  {(
                    [
                      ["left", AlignLeft],
                      ["center", AlignCenter],
                      ["right", AlignRight],
                    ] as const
                  ).map(([al, Icon]) => (
                    <button
                      key={al}
                      type="button"
                      onClick={() => {
                        setTextAlignVal(al);
                        applyLiveStyleChange("textAlign", al);
                      }}
                      className={`p-1 rounded ${
                        textAlignVal === al
                          ? "bg-white text-blue-600 shadow-2xs"
                          : "text-slate-400 hover:text-slate-700"
                      } cursor-pointer`}
                    >
                      <Icon className="w-3 h-3" />
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {selectedEl.isTextLeaf && (
              <div className="mb-2.5">
                <input
                  value={draftText}
                  onChange={(e) => applyLiveTextChange(e.target.value)}
                  placeholder={t("editTextPlaceholder")}
                  className="w-full text-xs px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 focus:outline-none focus:border-[#3B66F5]"
                />
              </div>
            )}

            <div className="flex items-center gap-2">
              <input
                value={draftInstruction}
                onChange={(e) => setDraftInstruction(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSendCurrentImmediately();
                  }
                }}
                placeholder={
                  Object.keys(draftStyles).length > 0 ||
                  draftText !== selectedEl.originalText
                    ? t("askMorePlaceholder")
                    : t("askElementPlaceholder")
                }
                className="flex-1 text-xs px-3 py-2 rounded-xl bg-slate-100/90 border border-slate-200 focus:bg-white focus:outline-none focus:border-[#3B66F5]"
              />
              <button
                type="button"
                onClick={handlePinCurrent}
                disabled={visualPins.length >= 5}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 disabled:opacity-40 transition cursor-pointer whitespace-nowrap"
              >
                <Pin className="w-3.5 h-3.5" />
                {t("pinBtn")}
              </button>
              <button
                type="button"
                onClick={handleSendCurrentImmediately}
                disabled={isAgentBusy}
                className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#3B66F5] hover:bg-[#2F56DF] text-white disabled:opacity-50 transition cursor-pointer whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                {t("sendBtn")}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Collapsible Console Drawer */}
      {showConsole && (
        <div className="h-36 bg-slate-950 text-slate-200 border-t border-slate-800 flex flex-col shrink-0">
          <div className="px-3 py-1.5 border-b border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
            <span className="font-semibold">{t("consoleTitle")}</span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setConsoleLogs([])}
                className="hover:text-white cursor-pointer"
              >
                {t("clearBtn")}
              </button>
              <button
                onClick={() => setShowConsole(false)}
                className="hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          <div className="flex-1 overflow-y-auto p-2.5 font-mono text-[11px] space-y-1">
            {consoleLogs.length === 0 ? (
              <div className="text-slate-600">{t("noConsoleLogs")}</div>
            ) : (
              consoleLogs.map((entry) => (
                <div
                  key={entry.id}
                  className={
                    entry.level === "error"
                      ? "text-rose-400"
                      : entry.level === "warn"
                      ? "text-amber-300"
                      : "text-slate-300"
                  }
                >
                  <span className="text-slate-600 mr-2">[{entry.time}]</span>
                  {entry.text}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Bottom Visual Editor Design Toolbar */}
      <div className="h-12 bg-white border-t border-slate-200/90 px-3 flex items-center justify-between gap-2 shrink-0 relative">
        <div className="flex items-center gap-1.5">
          <button
            onClick={() =>
              setVisualMode(visualMode === "select" ? "off" : "select")
            }
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
              visualMode === "select"
                ? "bg-[#3B66F5] text-white shadow-xs"
                : "bg-slate-100 hover:bg-slate-200/80 text-slate-700"
            }`}
          >
            <MousePointerClick className="w-3.5 h-3.5" />
            <span>{t("selectElementBtn")}</span>
          </button>

          <button
            onClick={() =>
              setVisualMode(visualMode === "edit-text" ? "off" : "edit-text")
            }
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
              visualMode === "edit-text"
                ? "bg-[#3B66F5] text-white shadow-xs"
                : "bg-slate-100 hover:bg-slate-200/80 text-slate-700"
            }`}
          >
            <Type className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t("editTextBtn")}</span>
          </button>

          <div className="relative">
            <button
              onClick={() => setShowThemeMenu(!showThemeMenu)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200/80 text-slate-700 transition cursor-pointer"
            >
              <Palette className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t("themeBtn")}</span>
            </button>

            {showThemeMenu && (
              <div className="absolute bottom-11 left-0 z-40 w-56 bg-white border border-slate-200 rounded-2xl shadow-xl p-2 space-y-1">
                <div className="px-2 py-1 text-[11px] font-bold text-slate-400 uppercase">
                  {t("designThemeToken")}
                </div>
                {THEME_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    onClick={() => {
                      onThemeChange(preset.id);
                      setShowThemeMenu(false);
                    }}
                    className={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-medium transition cursor-pointer ${
                      theme === preset.id
                        ? "bg-blue-50 text-[#3B66F5]"
                        : "hover:bg-slate-50 text-slate-700"
                    }`}
                  >
                    <span>
                      {THEME_NAME_I18N[locale][preset.id] || preset.name}
                    </span>
                    <div className="flex items-center gap-1">
                      {preset.preview.map((hex, idx) => (
                        <span
                          key={idx}
                          className="w-3 h-3 rounded-full border border-slate-200"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* 5 Numbered Draft Slots */}
        <div className="flex items-center gap-1.5">
          <span className="hidden lg:inline text-[11px] text-slate-400 mr-1">
            {t("pinnedDraftsLabel")}
          </span>
          {[0, 1, 2, 3, 4].map((slotIdx) => {
            const pin = visualPins[slotIdx];
            return pin ? (
              <button
                key={slotIdx}
                onClick={() =>
                  onVisualPinsChange(visualPins.filter((_, i) => i !== slotIdx))
                }
                title={`#${slotIdx + 1}: ${pin.label}`}
                className="w-6 h-6 rounded-full bg-[#3B66F5] text-white text-[11px] font-bold flex items-center justify-center shadow-2xs hover:bg-rose-500 transition cursor-pointer group"
              >
                <span className="group-hover:hidden">{slotIdx + 1}</span>
                <Trash2 className="w-3 h-3 hidden group-hover:block" />
              </button>
            ) : (
              <div
                key={slotIdx}
                className="w-6 h-6 rounded-full border border-dashed border-slate-300 text-slate-300 text-[10px] font-semibold flex items-center justify-center select-none"
              >
                {slotIdx + 1}
              </div>
            );
          })}

          {visualPins.length > 0 && (
            <button
              onClick={() => {
                setVisualMode("off");
                onSubmitVisualEdits(visualPins);
              }}
              disabled={isAgentBusy}
              className="ml-1 inline-flex items-center gap-1 bg-[#3B66F5] hover:bg-[#2F56DF] text-white text-xs font-semibold px-3 py-1.5 rounded-xl shadow-xs disabled:opacity-50 transition cursor-pointer whitespace-nowrap"
            >
              <Send className="w-3 h-3" />
              {t("applyPinsBtn")} ({visualPins.length})
            </button>
          )}

          {visualMode !== "off" && (
            <button
              onClick={() => setVisualMode("off")}
              className="ml-1 text-xs font-medium text-slate-500 hover:text-slate-800 px-2 py-1 rounded-lg hover:bg-slate-100 cursor-pointer"
            >
              {t("exitBtn")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
