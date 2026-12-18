"use client";

import React, { useEffect, useState } from "react";
import { KeyRound, X, CheckCircle2, AlertCircle, Sparkles } from "lucide-react";
import { CustomLlmConfig } from "@/lib/types";
import { useI18n } from "@/lib/i18n";

const STORAGE_KEY = "atoms_custom_llm_v1";

export function loadSavedLlmConfig(): CustomLlmConfig {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveLlmConfig(cfg: CustomLlmConfig) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
  } catch {}
}

const PROVIDER_PRESETS = [
  {
    name: "Zhipu GLM-4-Flash (Free)",
    baseUrl: "https://open.bigmodel.cn/api/paas/v4",
    model: "glm-4-flash-250414",
  },
  {
    name: "DeepSeek",
    baseUrl: "https://api.deepseek.com/v1",
    model: "deepseek-chat",
  },
  {
    name: "OpenRouter (Claude/Gemini)",
    baseUrl: "https://openrouter.ai/api/v1",
    model: "anthropic/claude-3.7-sonnet",
  },
  {
    name: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o",
  },
  {
    name: "SiliconFlow (Qwen)",
    baseUrl: "https://api.siliconflow.cn/v1",
    model: "Qwen/Qwen2.5-Coder-32B-Instruct",
  },
];

interface Props {
  open: boolean;
  onClose: () => void;
  serverStatus: { configured: boolean; baseUrl: string; model: string } | null;
  onConfigUpdated: (cfg: CustomLlmConfig) => void;
}

export function ApiSettingsModal({
  open,
  onClose,
  serverStatus,
  onConfigUpdated,
}: Props) {
  const { t } = useI18n();
  const [baseUrl, setBaseUrl] = useState("https://api.deepseek.com/v1");
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState("deepseek-chat");

  useEffect(() => {
    if (!open) return;
    const saved = loadSavedLlmConfig();
    setBaseUrl(
      saved.baseUrl || serverStatus?.baseUrl || "https://api.deepseek.com/v1"
    );
    setApiKey(saved.apiKey || "");
    setModel(saved.model || serverStatus?.model || "deepseek-chat");
  }, [open, serverStatus]);

  if (!open) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const next: CustomLlmConfig = {
      apiKey: apiKey.trim() || undefined,
      baseUrl: baseUrl.trim() || undefined,
      model: model.trim() || undefined,
    };
    saveLlmConfig(next);
    onConfigUpdated(next);
    onClose();
  };

  const handleClear = () => {
    saveLlmConfig({});
    setApiKey("");
    onConfigUpdated({});
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-2xl p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#3B66F5] flex items-center justify-center">
              <KeyRound className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {t("llmModalTitle")}
              </h3>
              <p className="text-xs text-slate-500">{t("llmModalSub")}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Server Env Status Banner */}
        <div
          className={`rounded-2xl p-3 mb-4 text-xs flex items-start gap-2.5 border ${
            serverStatus?.configured
              ? "bg-emerald-50/70 border-emerald-200 text-emerald-800"
              : "bg-amber-50/80 border-amber-200 text-amber-800"
          }`}
        >
          {serverStatus?.configured ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          )}
          <div>
            {serverStatus?.configured ? (
              <>
                <strong>{t("serverKeyActive")}</strong> ({serverStatus.model}).{" "}
                {t("serverKeyActiveSub")}
              </>
            ) : (
              <>
                <strong>{t("noServerKey")}</strong> {t("noServerKeySub")}
              </>
            )}
          </div>
        </div>

        {/* Quick Provider Presets */}
        <div className="mb-4">
          <div className="text-[11px] font-semibold text-slate-500 mb-1.5 flex items-center gap-1">
            <Sparkles className="w-3 h-3 text-[#3B66F5]" />
            {t("quickPresets")}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {PROVIDER_PRESETS.map((p) => (
              <button
                key={p.name}
                type="button"
                onClick={() => {
                  setBaseUrl(p.baseUrl);
                  setModel(p.model);
                }}
                className="text-[11px] font-medium px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-blue-50 hover:text-[#3B66F5] text-slate-700 transition cursor-pointer"
              >
                {p.name}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleSave} className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t("baseUrlLabel")}
            </label>
            <input
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://api.deepseek.com/v1"
              className="w-full text-xs px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:outline-none focus:border-[#3B66F5]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t("apiKeyLabel")}{" "}
              {serverStatus?.configured && t("optionalOverride")}
            </label>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="sk-..."
              className="w-full text-xs px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:outline-none focus:border-[#3B66F5]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t("modelNameLabel")}
            </label>
            <input
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder="deepseek-chat"
              className="w-full text-xs px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:outline-none focus:border-[#3B66F5]"
            />
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={handleClear}
              className="text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              {t("resetServerDefault")}
            </button>
            <button
              type="submit"
              className="bg-[#3B66F5] hover:bg-[#2F56DF] text-white text-xs font-semibold px-5 py-2.5 rounded-full shadow-sm transition cursor-pointer"
            >
              {t("saveEngineBtn")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
