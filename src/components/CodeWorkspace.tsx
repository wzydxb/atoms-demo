"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  FileCode2,
  Save,
  Plus,
  Check,
  Copy,
  FolderTree,
  Sparkles,
} from "lucide-react";
import { useI18n } from "@/lib/i18n";

interface CodeWorkspaceProps {
  files: Record<string, string>;
  streamingFile: string | null;
  readOnly?: boolean;
  compact?: boolean;
  onSaveFiles: (
    nextFiles: Record<string, string>,
    createSnapshot: boolean
  ) => Promise<void>;
}

export function CodeWorkspace({
  files,
  streamingFile,
  readOnly = false,
  compact = false,
  onSaveFiles,
}: CodeWorkspaceProps) {
  const { t, locale } = useI18n();
  const filePaths = Object.keys(files).sort((a, b) => {
    if (a === "src/App.tsx") return -1;
    if (b === "src/App.tsx") return 1;
    return a.localeCompare(b);
  });

  const [activeFile, setActiveFile] = useState<string>(
    filePaths[0] || "src/App.tsx"
  );
  const [localFiles, setLocalFiles] = useState<Record<string, string>>(files);
  const [isDirty, setIsDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [addingFile, setAddingFile] = useState(false);
  const [newFileName, setNewFileName] = useState("");
  const lineNumbersRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setLocalFiles(files);
    setIsDirty(false);
  }, [files]);

  useEffect(() => {
    if (!Object.prototype.hasOwnProperty.call(localFiles, activeFile) && Object.keys(localFiles).length > 0) {
      setActiveFile(Object.prototype.hasOwnProperty.call(localFiles, "src/App.tsx") ? "src/App.tsx" : Object.keys(localFiles)[0]);
    }
  }, [localFiles, activeFile]);

  useEffect(() => {
    if (streamingFile && localFiles[streamingFile]) {
      setActiveFile(streamingFile);
    }
  }, [streamingFile, localFiles]);

  const currentCode = localFiles[activeFile] ?? "";
  const lineCount = currentCode.split("\n").length;

  const handleCodeChange = (val: string) => {
    if (readOnly) return;
    setLocalFiles((prev) => ({ ...prev, [activeFile]: val }));
    setIsDirty(true);
  };

  const handleSave = async (snapshot: boolean) => {
    if (readOnly) return;
    setSaving(true);
    try {
      await onSaveFiles(localFiles, snapshot);
      setIsDirty(false);
    } finally {
      setSaving(false);
    }
  };

  const handleCreateFile = (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    let cleaned = newFileName.trim().replace(/^\/+/, "");
    if (!cleaned) return;
    if (!cleaned.startsWith("src/")) cleaned = `src/${cleaned}`;
    if (!/\.(tsx|ts|css|json)$/.test(cleaned)) cleaned += ".tsx";

    const next = {
      ...localFiles,
      [cleaned]: `import React from "react";\n\nexport function Component() {\n  return <div>New Component</div>;\n}\n`,
    };
    setLocalFiles(next);
    setActiveFile(cleaned);
    setNewFileName("");
    setAddingFile(false);
    setIsDirty(true);
  };

  const copyCode = () => {
    navigator.clipboard.writeText(currentCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="h-full flex bg-[#0F172A] text-slate-200 overflow-hidden">
      {/* Left File Explorer */}
      {!compact && <div className="w-60 border-r border-slate-800 bg-[#0B1120] flex flex-col shrink-0">
        <div className="h-11 px-3.5 border-b border-slate-800 flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
            <FolderTree className="w-3.5 h-3.5 text-blue-400" />
            {t("filesHeader")} ({Object.keys(localFiles).length})
          </span>
          <button
            aria-label={locale === "zh" ? "新建文件" : "New file"}
            disabled={readOnly}
            onClick={() => setAddingFile(!addingFile)}
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        {addingFile && (
          <form
            onSubmit={handleCreateFile}
            className="p-2 border-b border-slate-800"
          >
            <input
              autoFocus
              value={newFileName}
              onChange={(e) => setNewFileName(e.target.value)}
              placeholder="components/Card.tsx"
              className="w-full text-xs bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white focus:outline-none focus:border-blue-500"
            />
          </form>
        )}

        <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
          {Object.keys(localFiles)
            .sort((a, b) => (a === "src/App.tsx" ? -1 : a.localeCompare(b)))
            .map((path) => {
              const isStreamingThis = streamingFile === path;
              return (
                <button
                  key={path}
                  title={path}
                  onClick={() => setActiveFile(path)}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-mono transition cursor-pointer ${
                    activeFile === path
                      ? "bg-blue-600/20 text-blue-300 border border-blue-500/30"
                      : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/60"
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <FileCode2 className="w-3.5 h-3.5 shrink-0 text-blue-400" />
                    <span className="truncate">{path.replace(/^src\//, "")}</span>
                  </span>
                  {isStreamingThis && (
                    <Sparkles className="w-3 h-3 text-emerald-400 animate-spin shrink-0" />
                  )}
                </button>
              );
            })}
        </div>
      </div>}

      {/* Right Code Editor Pane */}
      <div className="flex-1 flex flex-col min-w-0">
        <div className="h-11 px-4 border-b border-slate-800 bg-[#0F172A] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            {compact ? <select aria-label={locale === "zh" ? "选择源码文件" : "Select source file"} value={activeFile}
              onChange={(event) => setActiveFile(event.target.value)} className="min-w-0 max-w-full text-xs font-mono bg-slate-900 text-slate-300 rounded px-1 py-1">
              {Object.keys(localFiles).map((path) => <option key={path} value={path}>{path}</option>)}
            </select> : <span className="text-xs font-mono text-slate-300 truncate">{activeFile}</span>}
            <span className="text-[11px] text-slate-500 whitespace-nowrap shrink-0">
              · {lineCount} {t("linesSuffix")}
            </span>
            {isDirty && (
              <span className="text-[10px] font-semibold bg-amber-500/20 text-amber-300 px-2 py-0.5 rounded-full whitespace-nowrap shrink-0">
                {t("unsavedBadge")}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0 whitespace-nowrap">
            <button
              onClick={copyCode}
              className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white px-2.5 py-1 rounded-lg hover:bg-slate-800 transition cursor-pointer"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copied ? t("copiedBtn") : t("copyBtn")}
            </button>

            {!readOnly && <><button
              onClick={() => handleSave(false)}
              disabled={readOnly || !isDirty || saving}
              className="inline-flex items-center gap-1.5 text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-white px-3 py-1.5 rounded-lg disabled:opacity-40 transition cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {t("applyLiveBtn")}
            </button>

            <button
              onClick={() => handleSave(true)}
              disabled={readOnly || !isDirty || saving}
              className="inline-flex items-center gap-1.5 text-xs font-semibold bg-[#3B66F5] hover:bg-[#2F56DF] text-white px-3 py-1.5 rounded-lg disabled:opacity-40 transition cursor-pointer"
            >
              {t("saveNewVersionBtn")}
            </button></>}
          </div>
        </div>

        {Object.keys(localFiles).length === 0 ? (
          <div className="flex-1 flex items-center justify-center p-6 text-sm text-slate-400">
            {locale === "zh" ? "暂无可展示的源码，请先生成应用或新建文件。" : "No source files yet. Generate an app or create a file."}
          </div>
        ) : <div className="flex-1 min-h-0 flex overflow-hidden relative">
          <div ref={lineNumbersRef} className="w-12 shrink-0 py-4 bg-[#0B1120] border-r border-slate-800/80 text-right pr-3 select-none font-mono text-xs text-slate-600 leading-6 overflow-hidden">
            {Array.from({ length: lineCount }, (_, idx) => (
              <div key={idx}>{idx + 1}</div>
            ))}
          </div>
          <textarea
            aria-label={activeFile}
            readOnly={readOnly}
            value={currentCode}
            onChange={(e) => handleCodeChange(e.target.value)}
            onScroll={(event) => { if (lineNumbersRef.current) lineNumbersRef.current.scrollTop = event.currentTarget.scrollTop; }}
            spellCheck={false}
            wrap="off"
            className="flex-1 min-w-0 p-4 bg-[#0F172A] text-slate-100 font-mono text-xs leading-6 resize-none focus:outline-none overflow-auto"
          />
        </div>}
      </div>
    </div>
  );
}
