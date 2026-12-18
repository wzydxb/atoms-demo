"use client";

import React, { useRef, useState } from "react";
import {
  Plus,
  ArrowUp,
  ArrowRight,
  Users,
  Zap,
  Telescope,
  Palette,
  AtSign,
  ChevronDown,
  Pin,
  X,
  Trophy,
} from "lucide-react";
import { AGENT_LIST, THEME_PRESETS } from "@/lib/agents";
import { BuildIntent, VisualEditPin, WorkspaceMode } from "@/lib/types";
import { useI18n, THEME_NAME_I18N } from "@/lib/i18n";

interface PromptComposerProps {
  variant?: "hero" | "workspace";
  mode: WorkspaceMode;
  onModeChange: (mode: WorkspaceMode) => void;
  intent: BuildIntent;
  onIntentChange: (intent: BuildIntent) => void;
  deepResearch: boolean;
  onDeepResearchChange: (val: boolean) => void;
  raceMode?: boolean;
  onRaceModeChange?: (val: boolean) => void;
  theme: string;
  onThemeChange: (theme: string) => void;
  visualPins?: VisualEditPin[];
  onRemovePin?: (index: number) => void;
  disabled?: boolean;
  placeholder?: string;
  onSubmit: (prompt: string) => void;
}

export function PromptComposer({
  variant = "workspace",
  mode,
  onModeChange,
  intent,
  onIntentChange,
  deepResearch,
  onDeepResearchChange,
  raceMode = false,
  onRaceModeChange,
  theme,
  onThemeChange,
  visualPins = [],
  onRemovePin,
  disabled = false,
  placeholder,
  onSubmit,
}: PromptComposerProps) {
  const { locale, t, agentMeta } = useI18n();
  const [text, setText] = useState("");
  const [showPlusMenu, setShowPlusMenu] = useState(false);
  const [showAgentMenu, setShowAgentMenu] = useState(false);
  const [showIntentMenu, setShowIntentMenu] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const handleTextChange = (val: string) => {
    setText(val);
    if (val.endsWith("@")) {
      setShowAgentMenu(true);
    } else if (!val.includes("@")) {
      setShowAgentMenu(false);
    }
  };

  const insertMention = (agentId: string) => {
    if (mode !== "team") {
      onModeChange("team");
    }
    const cleaned = text.endsWith("@") ? text.slice(0, -1) : text;
    const next = `${cleaned}@${agentId} `;
    setText(next);
    setShowAgentMenu(false);
    textareaRef.current?.focus();
  };

  const triggerSubmit = () => {
    if (disabled) return;
    if (!text.trim() && visualPins.length === 0) return;
    onSubmit(text.trim());
    setText("");
    setShowPlusMenu(false);
    setShowAgentMenu(false);
  };

  const activeTheme =
    THEME_PRESETS.find((tItem) => tItem.id === theme) || THEME_PRESETS[0];

  return (
    <div
      className={`relative bg-white border border-slate-200/90 transition-all ${
        variant === "hero"
          ? "rounded-3xl shadow-[0_12px_40px_rgba(15,23,42,0.08)] p-4 focus-within:border-[#3B66F5]/60 focus-within:shadow-[0_14px_44px_rgba(59,102,245,0.14)]"
          : "rounded-2xl shadow-xs p-3 focus-within:border-[#3B66F5]"
      }`}
    >
      {/* Attached Visual Edit Pins Strip */}
      {visualPins.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-2.5 pb-2 border-b border-slate-100">
          {visualPins.map((pin, idx) => (
            <span
              key={pin.id}
              className="inline-flex items-center gap-1.5 text-[11px] font-medium bg-blue-50 text-[#3B66F5] border border-blue-200 px-2.5 py-1 rounded-full"
            >
              <Pin className="w-3 h-3" />
              <span>
                #{idx + 1} {pin.label}
              </span>
              {onRemovePin && (
                <button
                  type="button"
                  onClick={() => onRemovePin(idx)}
                  className="hover:text-rose-600 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </span>
          ))}
        </div>
      )}

      {/* @Agent Mention Picker Popup */}
      {showAgentMenu && (
        <div className="absolute bottom-full left-3 mb-2 z-40 w-72 bg-white border border-slate-200 rounded-2xl shadow-xl p-2">
          <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            {t("mentionSpecialist")}
          </div>
          {AGENT_LIST.map((ag) => {
            const meta = agentMeta(ag.id);
            return (
              <button
                key={ag.id}
                type="button"
                onClick={() => insertMention(ag.id)}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-slate-50 text-left transition cursor-pointer"
              >
                <span className="text-base">{ag.avatarEmoji}</span>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-slate-900">
                    {ag.name}{" "}
                    <span className="font-normal text-slate-400">
                      | {meta.role}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">
                    {meta.tagline}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* + Menu Popover */}
      {showPlusMenu && (
        <div className="absolute bottom-14 left-3 z-40 w-72 bg-white border border-slate-200 rounded-2xl shadow-2xl p-2.5 space-y-1.5">
          {/* Team Mode Switch */}
          <div className="flex items-center justify-between px-2.5 py-2 rounded-xl hover:bg-slate-50">
            <div className="flex items-center gap-2.5">
              <Users className="w-4 h-4 text-[#3B66F5]" />
              <div>
                <div className="text-xs font-bold text-slate-900">
                  {t("teamMode")}
                </div>
                <div className="text-[10px] text-slate-500">
                  {mode === "team" ? t("teamModeDescOn") : t("teamModeDescOff")}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                onModeChange(mode === "team" ? "engineer" : "team")
              }
              className={`w-10 h-5.5 rounded-full transition p-0.5 cursor-pointer ${
                mode === "team" ? "bg-[#3B66F5]" : "bg-slate-300"
              }`}
            >
              <div
                className={`w-4.5 h-4.5 rounded-full bg-white shadow-xs transition-transform ${
                  mode === "team" ? "translate-x-4.5" : "translate-x-0"
                }`}
              />
            </button>
          </div>

          {/* Race Mode Switch (Multi-Model Parallel Generation) */}
          {onRaceModeChange && (
            <div className="flex items-center justify-between px-2.5 py-2 rounded-xl hover:bg-slate-50">
              <div className="flex items-center gap-2.5">
                <Trophy className="w-4 h-4 text-violet-600" />
                <div>
                  <div className="text-xs font-bold text-slate-900">
                    {t("raceMode")}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {t("raceModeDesc")}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onRaceModeChange(!raceMode)}
                className={`w-10 h-5.5 rounded-full transition p-0.5 cursor-pointer ${
                  raceMode ? "bg-violet-600" : "bg-slate-300"
                }`}
              >
                <div
                  className={`w-4.5 h-4.5 rounded-full bg-white shadow-xs transition-transform ${
                    raceMode ? "translate-x-4.5" : "translate-x-0"
                  }`}
                />
              </button>
            </div>
          )}

          {/* Deep Research Switch */}
          <div className="flex items-center justify-between px-2.5 py-2 rounded-xl hover:bg-slate-50">
            <div className="flex items-center gap-2.5">
              <Telescope className="w-4 h-4 text-indigo-600" />
              <div>
                <div className="text-xs font-bold text-slate-900">
                  {t("deepResearch")}
                </div>
                <div className="text-[10px] text-slate-500">
                  {t("deepResearchDesc")}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                const next = !deepResearch;
                onDeepResearchChange(next);
                if (next && mode !== "team") onModeChange("team");
              }}
              className={`w-10 h-5.5 rounded-full transition p-0.5 cursor-pointer ${
                deepResearch ? "bg-indigo-600" : "bg-slate-300"
              }`}
            >
              <div
                className={`w-4.5 h-4.5 rounded-full bg-white shadow-xs transition-transform ${
                  deepResearch ? "translate-x-4.5" : "translate-x-0"
                }`}
              />
            </button>
          </div>

          {/* Theme Library Sub-section */}
          <div className="pt-1.5 border-t border-slate-100">
            <div className="px-2.5 py-1 text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
              <Palette className="w-3 h-3" /> {t("themePreset")}
            </div>
            <div className="grid grid-cols-2 gap-1 px-1">
              {THEME_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    onThemeChange(preset.id);
                    setShowPlusMenu(false);
                  }}
                  className={`flex items-center justify-between px-2.5 py-1.5 rounded-xl text-[11px] font-medium border transition cursor-pointer ${
                    theme === preset.id
                      ? "border-[#3B66F5] bg-blue-50/70 text-[#3B66F5]"
                      : "border-slate-200/70 hover:bg-slate-50 text-slate-700"
                  }`}
                >
                  <span className="truncate">
                    {THEME_NAME_I18N[locale][preset.id] || preset.name}
                  </span>
                  <span
                    className="w-3 h-3 rounded-full shrink-0"
                    style={{ backgroundColor: preset.primary }}
                  />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Textarea */}
      <textarea
        ref={textareaRef}
        rows={variant === "hero" ? 3 : 2}
        value={text}
        disabled={disabled}
        onChange={(e) => handleTextChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            triggerSubmit();
          }
        }}
        placeholder={
          placeholder ||
          (mode === "team" ? t("teamPlaceholder") : t("engineerPlaceholder"))
        }
        className="w-full resize-none bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none leading-relaxed"
      />

      {/* Bottom Controls Row */}
      <div className="flex items-center justify-between gap-2 pt-2">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => {
              setShowPlusMenu(!showPlusMenu);
              setShowAgentMenu(false);
            }}
            className={`w-8 h-8 rounded-full border flex items-center justify-center transition cursor-pointer ${
              showPlusMenu
                ? "bg-slate-900 text-white border-slate-900"
                : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
            }`}
          >
            <Plus className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() =>
              onModeChange(mode === "team" ? "engineer" : "team")
            }
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border transition cursor-pointer ${
              mode === "team"
                ? "bg-blue-50/90 text-[#3B66F5] border-blue-200"
                : "bg-emerald-50 text-emerald-700 border-emerald-200"
            }`}
          >
            {mode === "team" ? (
              <>
                <Users className="w-3.5 h-3.5" />
                <span>{t("teamMode")}</span>
              </>
            ) : (
              <>
                <Zap className="w-3.5 h-3.5" />
                <span>{t("engineerMode")}</span>
              </>
            )}
          </button>

          {/* Quick Race Mode Toggle Pill */}
          {onRaceModeChange && (
            <button
              type="button"
              onClick={() => onRaceModeChange(!raceMode)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border transition cursor-pointer ${
                raceMode
                  ? "bg-violet-600 text-white border-violet-600 shadow-2xs"
                  : "bg-slate-50 hover:bg-violet-50 text-slate-600 hover:text-violet-700 border-slate-200"
              }`}
              title={t("raceModeDesc")}
            >
              <Trophy className="w-3.5 h-3.5" />
              <span>{t("raceMode")}</span>
            </button>
          )}

          {deepResearch && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
              <Telescope className="w-3 h-3" />
              {t("irisResearchBadge")}
            </span>
          )}

          <button
            type="button"
            onClick={() => setShowAgentMenu(!showAgentMenu)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition cursor-pointer"
          >
            <AtSign className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t("agentBtn")}</span>
          </button>

          {variant === "hero" && (
            <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] text-slate-500 bg-slate-50 border border-slate-200/80">
              <span
                className="w-2 h-2 rounded-full"
                style={{ backgroundColor: activeTheme.primary }}
              />
              {THEME_NAME_I18N[locale][activeTheme.id] || activeTheme.name}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {/* Build / Plan Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowIntentMenu(!showIntentMenu)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-semibold text-slate-600 hover:bg-slate-100 border border-slate-200/80 transition cursor-pointer"
            >
              <span>
                {intent === "build" ? t("buildMode") : t("planMode")}
              </span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
            {showIntentMenu && (
              <div className="absolute bottom-full right-0 mb-1.5 w-48 bg-white border border-slate-200 rounded-xl shadow-lg p-1 z-40">
                <button
                  type="button"
                  onClick={() => {
                    onIntentChange("build");
                    setShowIntentMenu(false);
                  }}
                  className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs cursor-pointer ${
                    intent === "build"
                      ? "bg-blue-50 text-[#3B66F5] font-semibold"
                      : "text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <div>{t("buildMode")}</div>
                  <div className="text-[10px] text-slate-400 font-normal">
                    {t("buildModeDesc")}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onIntentChange("plan");
                    if (mode !== "team") onModeChange("team");
                    setShowIntentMenu(false);
                  }}
                  className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs cursor-pointer ${
                    intent === "plan"
                      ? "bg-blue-50 text-[#3B66F5] font-semibold"
                      : "text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <div>{t("planMode")}</div>
                  <div className="text-[10px] text-slate-400 font-normal">
                    {t("planModeDesc")}
                  </div>
                </button>
              </div>
            )}
          </div>

          {variant === "hero" ? (
            <button
              type="button"
              onClick={triggerSubmit}
              disabled={disabled || (!text.trim() && visualPins.length === 0)}
              className="inline-flex items-center gap-1.5 bg-[#3B66F5] hover:bg-[#2F56DF] disabled:bg-slate-200 disabled:text-slate-400 text-white text-sm font-semibold px-5 py-2 rounded-full shadow-sm transition cursor-pointer"
            >
              <span>{t("startBtn")}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={triggerSubmit}
              disabled={disabled || (!text.trim() && visualPins.length === 0)}
              className="w-8 h-8 rounded-full bg-[#3B66F5] hover:bg-[#2F56DF] disabled:bg-slate-200 disabled:text-slate-400 text-white flex items-center justify-center transition cursor-pointer"
              title={t("sendBtn")}
            >
              <ArrowUp className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
