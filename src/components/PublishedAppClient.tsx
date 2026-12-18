"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Script from "next/script";
import { useRouter } from "next/navigation";
import { GitFork, X, Loader2 } from "lucide-react";
import {
  compileVirtualProject,
  SandboxErrorBoundary,
} from "@/lib/runtime-compiler";
import { useI18n } from "@/lib/i18n";

interface Props {
  projectId: string;
  projectTitle: string;
  files: Record<string, string>;
  entryFile: string;
}

export function PublishedAppClient({
  projectId,
  projectTitle,
  files,
  entryFile,
}: Props) {
  const { t } = useI18n();
  const router = useRouter();
  const [showBadge, setShowBadge] = useState(true);
  const [remixing, setRemixing] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const compiled = useMemo(
    () => (mounted ? compileVirtualProject(files, entryFile) : null),
    [files, entryFile, mounted]
  );

  const handleRemix = async () => {
    if (remixing) return;
    setRemixing(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/remix`, {
        method: "POST",
      });
      const data = await res.json();
      if (data.project?.id) {
        router.push(`/project/${data.project.id}`);
      }
    } finally {
      setRemixing(false);
    }
  };

  const Comp = compiled?.Component || null;

  return (
    <div className="min-h-screen bg-white relative">
      <Script
        src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"
        strategy="afterInteractive"
      />

      {compiled?.cssContents.map((css, i) => (
        <style key={i} dangerouslySetInnerHTML={{ __html: css }} />
      ))}

      {!mounted ? (
        <div className="min-h-screen bg-white" />
      ) : compiled?.error ? (
        <div className="min-h-screen flex items-center justify-center p-6 text-rose-600 text-sm font-mono">
          {compiled.error.message}
        </div>
      ) : Comp ? (
        <SandboxErrorBoundary resetKey={projectId}>
          <Comp />
        </SandboxErrorBoundary>
      ) : (
        <div className="min-h-screen flex items-center justify-center text-slate-400 text-sm">
          Empty published version
        </div>
      )}

      {showBadge && (
        <div className="fixed bottom-4 right-4 z-50 flex items-center gap-2 bg-slate-950/90 backdrop-blur-md text-white pl-3 pr-2 py-1.5 rounded-full shadow-xl border border-white/15 text-xs">
          <Link
            href="/"
            className="flex items-center gap-1.5 font-semibold hover:text-blue-300 transition"
          >
            <span className="w-4 h-4 rounded-md bg-[#3B66F5] text-[10px] font-extrabold inline-flex items-center justify-center">
              A
            </span>
            <span>{t("builtWithAtoms")}</span>
          </Link>
          <span className="text-slate-600">|</span>
          <button
            onClick={handleRemix}
            disabled={remixing}
            className="inline-flex items-center gap-1 font-semibold text-blue-400 hover:text-blue-300 transition cursor-pointer"
            title={`${t("remix")} ${projectTitle}`}
          >
            {remixing ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <GitFork className="w-3 h-3" />
            )}
            <span>{t("remix")}</span>
          </button>
          <button
            onClick={() => setShowBadge(false)}
            className="p-0.5 rounded-full text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}
    </div>
  );
}
