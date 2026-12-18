import * as Babel from "@babel/standalone";

type AstNode = Record<string, unknown> & { type: string };
const node = (value: unknown): AstNode | null => value && typeof value === "object" && typeof (value as AstNode).type === "string" ? value as AstNode : null;
const isFunction = (value: AstNode) => ["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"].includes(value.type);
function walk(value: unknown, visit: (value: AstNode) => void, skipFunctions = false) {
  if (Array.isArray(value)) { value.forEach((item) => walk(item, visit, skipFunctions)); return; }
  const current = node(value); if (!current) return;
  visit(current); if (skipFunctions && isFunction(current)) return;
  for (const [key, child] of Object.entries(current)) if (!["loc", "leadingComments", "trailingComments", "innerComments"].includes(key)) walk(child, visit, skipFunctions);
}
function bindings(pattern: unknown): string[] {
  const value = node(pattern); if (!value) return [];
  if (value.type === "Identifier" && typeof value.name === "string") return [value.name];
  if (value.type === "ArrayPattern" && Array.isArray(value.elements)) return value.elements.flatMap(bindings);
  if (value.type === "ObjectPattern" && Array.isArray(value.properties)) return value.properties.flatMap((property) => { const item = node(property); return bindings(item?.type === "RestElement" ? item.argument : item?.value); });
  if (value.type === "AssignmentPattern") return bindings(value.left);
  if (value.type === "RestElement") return bindings(value.argument);
  return [];
}
function rootName(value: unknown): string | undefined {
  const current = node(value); if (!current) return;
  if (current.type === "Identifier") return typeof current.name === "string" ? current.name : undefined;
  if (current.type === "MemberExpression" || current.type === "OptionalMemberExpression") return rootName(current.object);
}

/** Catch dependencies evaluated before const/let initialization, which Babel's var lowering can otherwise hide. */
export function findHookDeclarationOrderIssues(source: string, filePath: string): string[] {
  if (!/use(?:Effect|LayoutEffect|Callback|Memo)\b/.test(source)) return [];
  try {
    const parsed = Babel.transform(source, { filename: filePath.endsWith("x") ? filePath : `${filePath}.tsx`, ast: true, code: false, presets: [["react", { runtime: "classic" }], "typescript"] });
    const issues = new Set<string>();
    walk(parsed?.ast, (fn) => {
      if (!isFunction(fn)) return;
      const body = node(fn.body); if (body?.type !== "BlockStatement" || !Array.isArray(body.body)) return;
      const declarations = new Map<string, number>();
      for (const statement of body.body) {
        const declaration = node(statement);
        if (declaration?.type !== "VariableDeclaration" || declaration.kind === "var" || !Array.isArray(declaration.declarations)) continue;
        for (const item of declaration.declarations) { const variable = node(item); if (typeof variable?.end === "number") for (const name of bindings(variable.id)) declarations.set(name, variable.end); }
      }
      for (const statement of body.body) walk(statement, (call) => {
        if (call.type !== "CallExpression" || !Array.isArray(call.arguments) || typeof call.start !== "number") return;
        const callee = node(call.callee);
        const name = callee?.type === "Identifier" ? callee.name : node(callee?.property)?.name;
        if (typeof name !== "string" || !["useEffect", "useLayoutEffect", "useCallback", "useMemo"].includes(name)) return;
        const dependencies = node(call.arguments[1]); if (dependencies?.type !== "ArrayExpression" || !Array.isArray(dependencies.elements)) return;
        for (const dependency of dependencies.elements) {
          const symbol = rootName(dependency);
          if (symbol && declarations.has(symbol) && declarations.get(symbol)! > call.start) issues.add(`In ${filePath}: ${name} dependency "${symbol}" is read before its const/let declaration. Define the callback/state before the hook that reads it; keyboard listeners must not capture stale state.`);
        }
      }, true);
    });
    return [...issues];
  } catch { return []; } // Syntax errors are reported by the existing compiler validator.
}
