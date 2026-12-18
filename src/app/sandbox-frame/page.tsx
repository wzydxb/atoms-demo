"use client";

import { attachSandboxErrorReporting } from "@/lib/sandbox-errors";
import React, { useEffect, useMemo, useRef, useState } from "react";
import Script from "next/script";
import {
  compileVirtualProject,
  SandboxErrorBoundary,
} from "@/lib/runtime-compiler";
import { useI18n } from "@/lib/i18n";

type VisualMode = "off" | "select" | "edit-text";

interface RectBox {
  top: number;
  left: number;
  width: number;
  height: number;
}

function buildUniqueSelector(el: HTMLElement, root: HTMLElement): string {
  const path: string[] = [];
  let current: HTMLElement | null = el;
  while (current && current !== root && path.length < 6) {
    const tag = current.tagName.toLowerCase();
    const parentEl: HTMLElement | null = current.parentElement;
    if (!parentEl) {
      path.unshift(tag);
      break;
    }
    const sameTagSiblings = Array.from(parentEl.children).filter(
      (c) => c.tagName === current!.tagName
    );
    if (sameTagSiblings.length > 1) {
      const idx = sameTagSiblings.indexOf(current) + 1;
      path.unshift(`${tag}:nth-of-type(${idx})`);
    } else {
      path.unshift(tag);
    }
    current = parentEl;
  }
  return path.join(" > ") || el.tagName.toLowerCase();
}

function cssColorToHex(colorStr: string, fallback = "#111827"): string {
  if (
    !colorStr ||
    colorStr === "transparent" ||
    colorStr === "rgba(0, 0, 0, 0)"
  ) {
    return "#ffffff";
  }
  if (/^#[0-9a-fA-F]{6}$/.test(colorStr)) return colorStr;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext("2d");
    if (!ctx) return fallback;
    ctx.fillStyle = fallback;
    ctx.fillStyle = colorStr;
    const normalized = ctx.fillStyle;
    if (normalized.startsWith("#")) return normalized.slice(0, 7);
    const nums = normalized.match(/\d+/g);
    if (nums && nums.length >= 3) {
      return (
        "#" +
        nums
          .slice(0, 3)
          .map((n) => Number(n).toString(16).padStart(2, "0"))
          .join("")
      );
    }
    return fallback;
  } catch {
    return fallback;
  }
}

function SandboxReadySignal() {
  useEffect(() => {
    window.parent?.postMessage({ type: "ATOMS_RUNTIME_OK" }, "*");
  }, []);
  return null;
}

export default function SandboxFramePage() {
  const { t } = useI18n();
  const [files, setFiles] = useState<Record<string, string>>({});
  const [entryFile, setEntryFile] = useState("src/App.tsx");
  const [renderNonce, setRenderNonce] = useState(0);
  const [visualMode, setVisualMode] = useState<VisualMode>("off");

  const [hoverBox, setHoverBox] = useState<(RectBox & { label: string }) | null>(
    null
  );
  const [selectedBox, setSelectedBox] = useState<(RectBox & { label: string }) | null>(
    null
  );

  const rootRef = useRef<HTMLDivElement>(null);
  const selectedElRef = useRef<HTMLElement | null>(null);
  const lastReportedErrorRef = useRef<string>("");

  // Compile virtual project whenever files or renderNonce change
  const compiled = useMemo(() => {
    void renderNonce;
    return compileVirtualProject(files, entryFile);
  }, [files, entryFile, renderNonce]);

  // Report compile errors up to workspace
  useEffect(() => {
    if (compiled.error) {
      const sig = compiled.error.message;
      if (lastReportedErrorRef.current !== sig) {
        lastReportedErrorRef.current = sig;
        window.parent?.postMessage(
          {
            type: "ATOMS_RUNTIME_ERROR",
            errorMessage: compiled.error.message,
            stack: compiled.error.stack,
          },
          "*"
        );
      }
    } else {
      lastReportedErrorRef.current = "";
    }
  }, [compiled]);

  useEffect(() => attachSandboxErrorReporting(window, (errorMessage, stack) => {
    window.parent?.postMessage({ type: "ATOMS_RUNTIME_ERROR", errorMessage, stack }, "*");
  }), []);

  // Console log forwarder
  useEffect(() => {
    const origLog = console.log;
    const origWarn = console.warn;
    const origError = console.error;

    const sendLog = (level: "log" | "warn" | "error", args: unknown[]) => {
      try {
        const text = args
          .map((a) =>
            typeof a === "string"
              ? a
              : a instanceof Error
              ? a.message
              : JSON.stringify(a)
          )
          .join(" ");
        window.parent?.postMessage(
          { type: "ATOMS_CONSOLE_LOG", level, text: text.slice(0, 500) },
          "*"
        );
      } catch {}
    };

    console.log = (...args) => {
      origLog(...args);
      sendLog("log", args);
    };
    console.warn = (...args) => {
      origWarn(...args);
      sendLog("warn", args);
    };
    console.error = (...args) => {
      origError(...args);
      sendLog("error", args);
    };

    return () => {
      console.log = origLog;
      console.warn = origWarn;
      console.error = origError;
    };
  }, []);

  // Listen for parent commands
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      const data = e.data;
      if (!data || typeof data !== "object") return;

      if (data.type === "ATOMS_SANDBOX_PING") {
        if (e.source === window.parent) {
          window.parent.postMessage({ type: "ATOMS_SANDBOX_READY" }, "*");
        }
      } else if (data.type === "ATOMS_FOCUS_PREVIEW" && e.source === window.parent) {
        window.focus();
        rootRef.current?.focus({ preventScroll: true });
      } else if (data.type === "ATOMS_RENDER_FILES") {
        setFiles(data.files || {});
        setEntryFile(data.entryFile || "src/App.tsx");
        if (data.forceRemount) {
          setRenderNonce((n) => n + 1);
        }
        setSelectedBox(null);
        setHoverBox(null);
        selectedElRef.current = null;
      } else if (data.type === "ATOMS_SET_VISUAL_MODE") {
        const nextMode = (data.mode as VisualMode) || "off";
        setVisualMode(nextMode);
        if (nextMode === "off") {
          setHoverBox(null);
          setSelectedBox(null);
          if (selectedElRef.current) {
            selectedElRef.current.removeAttribute("contenteditable");
          }
          selectedElRef.current = null;
        }
      } else if (data.type === "ATOMS_CLEAR_SELECTION") {
        setSelectedBox(null);
        if (selectedElRef.current) {
          selectedElRef.current.removeAttribute("contenteditable");
        }
        selectedElRef.current = null;
      } else if (data.type === "ATOMS_PREVIEW_PATCH") {
        const root = rootRef.current;
        if (!root) return;
        let target: HTMLElement | null = selectedElRef.current;
        if (data.selector) {
          try {
            target = (root.querySelector(data.selector) as HTMLElement) || target;
          } catch {}
        }
        if (!target) return;

        if (data.styles && typeof data.styles === "object") {
          for (const [k, v] of Object.entries(data.styles)) {
            if (typeof v === "string") {
              (target.style as unknown as Record<string, string>)[k] = v;
            }
          }
        }
        if (
          typeof data.newText === "string" &&
          target.children.length === 0
        ) {
          target.textContent = data.newText;
        }
        const rect = target.getBoundingClientRect();
        setSelectedBox({
          top: rect.top,
          left: rect.left,
          width: rect.width,
          height: rect.height,
          label: `<${target.tagName.toLowerCase()}>`,
        });
      }
    };

    window.addEventListener("message", onMessage);
    window.parent?.postMessage({ type: "ATOMS_SANDBOX_READY" }, "*");
    return () => window.removeEventListener("message", onMessage);
  }, []);

  // Visual Editor pointer handlers
  useEffect(() => {
    if (visualMode === "off") return;
    const root = rootRef.current;
    if (!root) return;

    const handleMove = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target || !root.contains(target) || target === root) {
        setHoverBox(null);
        return;
      }
      const rect = target.getBoundingClientRect();
      setHoverBox({
        top: rect.top,
        left: rect.left,
        width: rect.width,
        height: rect.height,
        label: `<${target.tagName.toLowerCase()}> · ${Math.round(rect.width)}×${Math.round(rect.height)}`,
      });
    };

    const handleClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target || !root.contains(target) || target === root) return;

      e.preventDefault();
      e.stopPropagation();

      if (selectedElRef.current && selectedElRef.current !== target) {
        selectedElRef.current.removeAttribute("contenteditable");
      }
      selectedElRef.current = target;

      const rect = target.getBoundingClientRect();
      const selector = buildUniqueSelector(target, root);
      const computed = window.getComputedStyle(target);
      const isTextLeaf =
        target.children.length === 0 &&
        (target.textContent || "").trim().length > 0;
      const directText = isTextLeaf ? (target.textContent || "").trim() : "";

      setSelectedBox({
        top: rect.top,
        left: rect.left,
        width: rect.width,
        height: rect.height,
        label: `<${target.tagName.toLowerCase()}>`,
      });

      if (visualMode === "edit-text" && isTextLeaf) {
        target.setAttribute("contenteditable", "true");
        target.focus();
        const onInput = () => {
          window.parent?.postMessage(
            {
              type: "ATOMS_INLINE_TEXT_CHANGED",
              selector,
              newText: target.textContent || "",
            },
            "*"
          );
        };
        target.addEventListener("input", onInput, { once: false });
      }

      window.parent?.postMessage(
        {
          type: "ATOMS_ELEMENT_SELECTED",
          element: {
            selector,
            tagName: target.tagName.toLowerCase(),
            label: directText
              ? `${target.tagName.toLowerCase()} "${directText.slice(0, 24)}"`
              : `<${target.tagName.toLowerCase()}>`,
            isTextLeaf,
            originalText: directText,
            rect: {
              top: rect.top,
              left: rect.left,
              width: rect.width,
              height: rect.height,
            },
            computedStyles: {
              color: cssColorToHex(computed.color, "#111827"),
              backgroundColor: cssColorToHex(computed.backgroundColor, "#ffffff"),
              fontSize: parseInt(computed.fontSize, 10) || 14,
              borderRadius: parseInt(computed.borderRadius, 10) || 0,
              textAlign: computed.textAlign || "left",
            },
          },
        },
        "*"
      );
    };

    root.addEventListener("mousemove", handleMove, true);
    root.addEventListener("click", handleClick, true);
    return () => {
      root.removeEventListener("mousemove", handleMove, true);
      root.removeEventListener("click", handleClick, true);
    };
  }, [visualMode]);

  const GeneratedComponent = compiled.Component;
  const resetKey = useMemo(
    () => `${entryFile}-${Object.keys(files).length}-${renderNonce}`,
    [entryFile, files, renderNonce]
  );

  return (
    <div className="min-h-screen bg-white relative">
      {/* Runtime Tailwind CSS engine for arbitrary AI-generated utility classes */}
      <Script
        src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"
        strategy="afterInteractive"
      />

      {compiled.cssContents.map((css, i) => (
        <style key={i} dangerouslySetInnerHTML={{ __html: css }} />
      ))}

      <div
        ref={rootRef}
        id="atoms-app-root"
        tabIndex={-1}
        className={visualMode !== "off" ? "cursor-crosshair select-none" : ""}
      >
        {compiled.error ? (
          <div className="min-h-screen bg-rose-50/60 flex items-center justify-center p-6 font-sans">
            <div className="max-w-lg w-full bg-white border border-rose-200 rounded-2xl p-6 shadow-sm">
              <span className="inline-block text-[11px] font-bold uppercase tracking-wider text-rose-600 bg-rose-50 px-2.5 py-1 rounded-full mb-2">
                {t("compileErrorBadge")}
              </span>
              <h3 className="text-base font-bold text-slate-900 mb-2">
                {t("compileErrorTitle")}
              </h3>
              <pre className="text-xs bg-slate-900 text-rose-300 p-3.5 rounded-xl overflow-x-auto whitespace-pre-wrap leading-relaxed">
                {compiled.error.message}
              </pre>
            </div>
          </div>
        ) : GeneratedComponent ? (
          <SandboxErrorBoundary
            resetKey={resetKey}
            onError={(err) => {
              window.parent?.postMessage(
                {
                  type: "ATOMS_RUNTIME_ERROR",
                  errorMessage: err.message,
                  stack: err.stack,
                },
                "*"
              );
            }}
          >
            <GeneratedComponent />
            <SandboxReadySignal key={resetKey} />
          </SandboxErrorBoundary>
        ) : (
          <div className="min-h-screen flex flex-col items-center justify-center text-slate-400 p-8 font-sans">
            <div className="w-12 h-12 rounded-2xl bg-blue-50 border border-blue-100 flex items-center justify-center mb-3 animate-pulse">
              <div className="w-5 h-5 rounded-full bg-blue-500/30" />
            </div>
            <p className="text-sm font-medium text-slate-600">
              {t("waitingForBuildTitle")}
            </p>
            <p className="text-xs text-slate-400 mt-1">
              {t("waitingForBuildSub")}
            </p>
          </div>
        )}
      </div>

      {/* Hover highlight overlay */}
      {visualMode !== "off" && hoverBox && (
        <div
          className="fixed pointer-events-none z-50 border-2 border-dashed border-[#3B66F5] bg-[#3B66F5]/5 transition-all duration-75"
          style={{
            top: hoverBox.top,
            left: hoverBox.left,
            width: hoverBox.width,
            height: hoverBox.height,
          }}
        >
          <span className="absolute -top-5 left-0 bg-[#3B66F5] text-white text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded shadow-xs whitespace-nowrap">
            {hoverBox.label}
          </span>
        </div>
      )}

      {/* Selected element highlight overlay */}
      {visualMode !== "off" && selectedBox && (
        <div
          className="fixed pointer-events-none z-50 border-2 border-[#3B66F5] ring-4 ring-[#3B66F5]/15"
          style={{
            top: selectedBox.top,
            left: selectedBox.left,
            width: selectedBox.width,
            height: selectedBox.height,
          }}
        >
          <span className="absolute -top-5 right-0 bg-slate-900 text-white text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded shadow-xs whitespace-nowrap">
            Selected {selectedBox.label}
          </span>
        </div>
      )}
    </div>
  );
}
