"use client";

import React from "react";
import * as Babel from "@babel/standalone";
import * as LucideIcons from "lucide-react";

// Safe Proxy around lucide-react so hallucinated icon names never crash React!
const FallbackIcon: React.FC<{ className?: string; size?: number | string }> = ({
  className = "w-4 h-4",
  size,
}) => (
  <svg
    className={className}
    width={size || 16}
    height={size || 16}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <circle cx="12" cy="12" r="9" />
    <path d="M12 8v4l2.5 2.5" />
  </svg>
);

const SafeLucideProxy = new Proxy(LucideIcons as Record<string, unknown>, {
  get(target, prop: string) {
    if (prop === "__esModule") return true;
    if (prop in target) return target[prop];
    return FallbackIcon;
  },
});

function normalizePath(pathStr: string): string {
  const parts = pathStr.replace(/^\/+/, "").split("/");
  const stack: string[] = [];
  for (const part of parts) {
    if (!part || part === ".") continue;
    if (part === "..") {
      stack.pop();
    } else {
      stack.push(part);
    }
  }
  return stack.join("/");
}

function resolveVirtualFile(
  specifier: string,
  fromFile: string,
  files: Record<string, string>
): string | null {
  let candidateBase = specifier;
  if (specifier.startsWith(".")) {
    const dir = fromFile.includes("/")
      ? fromFile.slice(0, fromFile.lastIndexOf("/"))
      : "";
    candidateBase = normalizePath(dir ? `${dir}/${specifier}` : specifier);
  } else if (specifier.startsWith("@/")) {
    candidateBase = normalizePath(`src/${specifier.slice(2)}`);
  } else if (specifier.startsWith("src/")) {
    candidateBase = normalizePath(specifier);
  } else {
    return null;
  }

  const extensions = ["", ".tsx", ".ts", ".jsx", ".js", ".css", "/index.tsx", "/index.ts"];
  for (const ext of extensions) {
    const full = candidateBase + ext;
    if (Object.prototype.hasOwnProperty.call(files, full)) {
      return full;
    }
  }
  return null;
}

export interface CompileResult {
  Component: React.ComponentType | null;
  cssContents: string[];
  error: { message: string; stack?: string } | null;
}

export function compileVirtualProject(
  files: Record<string, string>,
  entryFile = "src/App.tsx"
): CompileResult {
  const fileKeys = Object.keys(files);
  if (fileKeys.length === 0) {
    return { Component: null, cssContents: [], error: null };
  }

  const actualEntry = files[entryFile]
    ? entryFile
    : fileKeys.find((k) => k.endsWith("App.tsx") || k.endsWith("App.jsx")) ||
      fileKeys[0];

  const cssContents: string[] = [];
  for (const [k, v] of Object.entries(files)) {
    if (k.endsWith(".css")) {
      cssContents.push(v);
    }
  }

  const transpiledCache: Record<string, string> = {};
  try {
    for (const [filePath, source] of Object.entries(files)) {
      if (filePath.endsWith(".css")) continue;
      if (filePath.endsWith(".json")) {
        transpiledCache[filePath] = `module.exports = ${source};`;
        continue;
      }
      // Force .tsx virtual filename so JSX inside .ts/.js never fails to parse
      const virtualName =
        filePath.endsWith(".tsx") || filePath.endsWith(".jsx")
          ? filePath
          : `${filePath}.tsx`;

      const result = Babel.transform(source, {
        filename: `/${virtualName}`,
        presets: [
          ["env", { modules: "commonjs" }],
          ["react", { runtime: "classic" }],
          "typescript",
        ],
      });
      transpiledCache[filePath] = result?.code || "";
    }

    const moduleExportsCache: Record<string, { exports: Record<string, unknown> }> = {};

    const evaluateModule = (targetPath: string): Record<string, unknown> => {
      if (moduleExportsCache[targetPath]) {
        return moduleExportsCache[targetPath].exports;
      }
      if (targetPath.endsWith(".css")) {
        return {};
      }
      const compiledCode = transpiledCache[targetPath];
      if (compiledCode === undefined) {
        throw new Error(`Module not found in project files: ${targetPath}`);
      }

      const mod = { exports: {} as Record<string, unknown> };
      moduleExportsCache[targetPath] = mod;

      const customRequire = (specifier: string) => {
        if (specifier === "react") return React;
        if (specifier === "lucide-react") return SafeLucideProxy;

        const resolved = resolveVirtualFile(specifier, targetPath, files);
        if (resolved) {
          return evaluateModule(resolved);
        }
        throw new Error(
          `Unsupported import "${specifier}" in ${targetPath}. Use relative files, "react", or "lucide-react".`
        );
      };

      const fn = new Function(
        "require",
        "module",
        "exports",
        "React",
        compiledCode
      );
      fn(customRequire, mod, mod.exports, React);
      return mod.exports;
    };

    const rootExports = evaluateModule(actualEntry);
    const RootComp =
      (rootExports.default as React.ComponentType) ||
      (Object.values(rootExports).find(
        (v) => typeof v === "function"
      ) as React.ComponentType) ||
      null;

    if (!RootComp) {
      return {
        Component: null,
        cssContents,
        error: {
          message: `Entry file ${actualEntry} did not export a React component (expected 'export default function App()').`,
        },
      };
    }

    return { Component: RootComp, cssContents, error: null };
  } catch (err) {
    return {
      Component: null,
      cssContents,
      error: {
        message: err instanceof Error ? err.message : String(err),
        stack: err instanceof Error ? err.stack : undefined,
      },
    };
  }
}

interface BoundaryProps {
  onError?: (error: Error) => void;
  resetKey: string;
  children: React.ReactNode;
}

interface BoundaryState {
  error: Error | null;
}

export class SandboxErrorBoundary extends React.Component<
  BoundaryProps,
  BoundaryState
> {
  constructor(props: BoundaryProps) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error };
  }

  componentDidCatch(error: Error) {
    this.props.onError?.(error);
  }

  componentDidUpdate(prevProps: BoundaryProps) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null });
    }
  }

  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen bg-rose-50/70 flex items-center justify-center p-6 font-sans">
          <div className="max-w-lg w-full bg-white border border-rose-200 rounded-2xl p-6 shadow-sm">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-rose-600 bg-rose-50 px-2.5 py-1 rounded-full mb-3">
              Runtime Exception Caught
            </div>
            <h3 className="text-base font-bold text-slate-900 mb-2">
              The generated component encountered an error
            </h3>
            <pre className="text-xs bg-slate-900 text-rose-300 p-3.5 rounded-xl overflow-x-auto whitespace-pre-wrap leading-relaxed">
              {this.state.error.message}
            </pre>
            <p className="text-xs text-slate-500 mt-3">
              Click <strong>Resolve with Alex</strong> in the left Project Chat to automatically fix this issue.
            </p>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
