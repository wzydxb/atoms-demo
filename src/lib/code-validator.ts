import * as Babel from "@babel/standalone";
import {
  findCustomSetterUpdaterIssues,
  findHookDeclarationOrderIssues,
} from "./hook-order-validator";

export function normalizeVirtualPath(pathStr: string): string {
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

export function resolveVirtualFile(
  specifier: string,
  fromFile: string,
  files: Record<string, string>
): string | null {
  let candidateBase = specifier;
  if (specifier.startsWith(".")) {
    const dir = fromFile.includes("/")
      ? fromFile.slice(0, fromFile.lastIndexOf("/"))
      : "";
    candidateBase = normalizeVirtualPath(
      dir ? `${dir}/${specifier}` : specifier
    );
  } else if (specifier.startsWith("@/")) {
    candidateBase = normalizeVirtualPath(`src/${specifier.slice(2)}`);
  } else if (specifier.startsWith("src/")) {
    candidateBase = normalizeVirtualPath(specifier);
  } else {
    return null;
  }

  const extensions = [
    "",
    ".tsx",
    ".ts",
    ".jsx",
    ".js",
    ".css",
    "/index.tsx",
    "/index.ts",
  ];

  const basesToTry = [candidateBase];
  if (!candidateBase.startsWith("src/")) {
    basesToTry.push(`src/${candidateBase}`);
  }

  for (const base of basesToTry) {
    for (const ext of extensions) {
      const full = base + ext;
      if (Object.prototype.hasOwnProperty.call(files, full)) {
        return full;
      }
    }
  }

  // Last-resort unambiguous suffix match inside src/ (e.g. "../components/Tile" -> "src/components/Tile.tsx")
  const cleanTail = candidateBase.replace(/^(?:\.\.\/)+/, "");
  if (cleanTail) {
    for (const ext of extensions) {
      const full = `src/${cleanTail}${ext}`;
      if (Object.prototype.hasOwnProperty.call(files, full)) {
        return full;
      }
    }
  }

  return null;
}

export function isIgnoredEntryBoilerplate(filePath: string): boolean {
  const normalized = normalizeVirtualPath(filePath);
  return (
    normalized === "src/index.tsx" ||
    normalized === "src/index.ts" ||
    normalized === "src/main.tsx" ||
    normalized === "src/main.ts"
  );
}

/**
 * Automatically converts value-imported TypeScript types into `type` imports
 * whenever the same identifier is also declared locally as a component/variable/function
 * (e.g., `import { Tile } from '../data'` + `const Tile: React.FC<Tile> = ...`),
 * preventing Babel's `Duplicate declaration "Tile"` compile failure!
 */
export function sanitizeTypeScriptSource(source: string): string {
  const declared = new Set<string>();
  const declRegex =
    /(?:^|\n)\s*(?:export\s+(?:default\s+)?)?(?:const|let|var|function|class)\s+([A-Za-z_$][\w$]*)\b/g;
  let m: RegExpExecArray | null;
  while ((m = declRegex.exec(source)) !== null) {
    declared.add(m[1]);
  }
  if (declared.size === 0) return source;

  // 1) Named imports: import { Tile, Foo as Bar } from "..."
  let out = source.replace(
    /import\s*\{([^}]+)\}\s*from\s*(["'][^"']+["'])/g,
    (_full, inner: string, fromPart: string) => {
      const specs = inner.split(",").map((raw) => {
        const s = raw.trim();
        if (!s || s.startsWith("type ")) return raw;
        const asMatch = s.match(
          /^([A-Za-z_$][\w$]*)\s+as\s+([A-Za-z_$][\w$]*)$/
        );
        const localName = asMatch ? asMatch[2] : s;
        if (declared.has(localName)) {
          return ` type ${s}`;
        }
        return raw;
      });
      const nonEmpty = specs.map((x) => x.trim()).filter(Boolean);
      if (
        nonEmpty.length > 0 &&
        nonEmpty.every((x) => x.startsWith("type "))
      ) {
        const stripped = nonEmpty.map((x) => x.replace(/^type\s+/, ""));
        return `import type { ${stripped.join(", ")} } from ${fromPart}`;
      }
      return `import {${specs.join(",")}} from ${fromPart}`;
    }
  );

  // 2) Default import collision: import Tile from "..." when const Tile is declared locally
  out = out.replace(
    /import\s+([A-Za-z_$][\w$]*)\s+from\s*(["'][^"']+["'])/g,
    (full, defName: string, fromPart: string) => {
      if (defName === "type" || defName === "React") return full;
      if (declared.has(defName)) {
        return `import type ${defName} from ${fromPart}`;
      }
      return full;
    }
  );

  return out;
}

/**
 * Server-side pre-flight static validator:
 * Verifies Babel compilation, relative file resolution, allowed external packages,
 * and rejects unimplemented stub comments before a version is saved!
 */
export function validateGeneratedProject(
  files: Record<string, string>,
  entryFile = "src/App.tsx"
): string[] {
  const diagnostics: string[] = [];
  const activeKeys = Object.keys(files).filter(
    (k) => !isIgnoredEntryBoilerplate(k)
  );

  if (!files[entryFile] && !activeKeys.some((k) => k.endsWith("App.tsx"))) {
    diagnostics.push(
      `Missing entry file "${entryFile}". You MUST output <file path="src/App.tsx"> with export default function App().`
    );
  }

  for (const filePath of activeKeys) {
    const rawSource = files[filePath];
    if (filePath.endsWith(".css") || filePath.endsWith(".json")) continue;

    // 1. Check for lazy unimplemented logic stubs in event handlers / effects
    const stubMatch = rawSource.match(
      /\/\/\s*(?:TODO|FIXME|实现.*逻辑|初始化.*逻辑|此处省略|省略其余代码|rest of code)/i
    );
    if (stubMatch) {
      diagnostics.push(
        `In ${filePath}: Found unimplemented placeholder comment "${stubMatch[0].trim()}". You MUST implement complete, working logic instead of placeholder comments!`
      );
    }

    // 2. Check imports (missing relative files or unsupported npm libraries)
    const sanitized = sanitizeTypeScriptSource(rawSource);
    diagnostics.push(...findHookDeclarationOrderIssues(sanitized, filePath));
    diagnostics.push(...findCustomSetterUpdaterIssues(sanitized, filePath));
    const importRegex =
      /import\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?["']([^"']+)["']/g;
    let im: RegExpExecArray | null;
    while ((im = importRegex.exec(sanitized)) !== null) {
      const fullStmt = im[0];
      const spec = im[1].trim();
      if (/^import\s+type\b/.test(fullStmt.trim())) continue;
      if (
        spec === "react" ||
        spec === "lucide-react" ||
        spec === "react-dom" ||
        spec === "react-dom/client"
      ) {
        continue;
      }
      if (
        spec.startsWith(".") ||
        spec.startsWith("@/") ||
        spec.startsWith("src/")
      ) {
        const resolved = resolveVirtualFile(spec, filePath, files);
        if (!resolved) {
          diagnostics.push(
            `In ${filePath}: Imported module "${spec}" does not exist in project files! Either create that file or inline the component/type into ${filePath}.`
          );
        }
      } else {
        diagnostics.push(
          `In ${filePath}: External package "${spec}" is not installed in the sandbox. Only "react", "lucide-react", and relative src/ files are allowed.`
        );
      }
    }

    // 3. Test actual Babel TSX compilation
    try {
      const virtualName =
        filePath.endsWith(".tsx") || filePath.endsWith(".jsx")
          ? filePath
          : `${filePath}.tsx`;
      Babel.transform(sanitized, {
        filename: `/${virtualName}`,
        presets: [
          ["env", { modules: "commonjs" }],
          ["react", { runtime: "classic" }],
          "typescript",
        ],
      });
    } catch (err) {
      diagnostics.push(
        `Compile error in ${filePath}: ${
          err instanceof Error ? err.message : String(err)
        }`
      );
    }
  }

  return diagnostics;
}
