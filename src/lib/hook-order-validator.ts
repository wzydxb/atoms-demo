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

function unwrapCallbackFunction(initNode: AstNode | null): AstNode | null {
  if (!initNode) return null;
  if (isFunction(initNode)) return initNode;
  if (initNode.type === "CallExpression" && Array.isArray(initNode.arguments)) {
    const callee = node(initNode.callee);
    const calleeName =
      callee?.type === "Identifier"
        ? callee.name
        : node(callee?.property)?.name;
    if (calleeName === "useCallback" && initNode.arguments.length > 0) {
      const inner = node(initNode.arguments[0]);
      if (inner && isFunction(inner)) return inner;
    }
  }
  return null;
}

/**
 * Catches a frequent LLM React bug where a custom wrapper like:
 *   `const setScore = useCallback((newScore: number) => setGameState(p => ({ ...p, score: newScore })), [])`
 * only accepts a plain value, yet is invoked directly or via a helper with an updater function
 * `setScore(prev => prev + delta)` — storing a Function object into `gameState.score` (rendering blank in JSX and breaking `score > bestScore`)!
 */
export function findCustomSetterUpdaterIssues(
  source: string,
  filePath: string
): string[] {
  try {
    const parsed = Babel.transform(source, {
      filename: filePath.endsWith("x") ? filePath : `${filePath}.tsx`,
      ast: true,
      code: false,
      presets: [["react", { runtime: "classic" }], "typescript"],
    });
    const namedFunctions = new Map<string, AstNode>();

    walk(parsed?.ast, (n) => {
      if (
        n.type === "FunctionDeclaration" &&
        node(n.id)?.type === "Identifier" &&
        typeof node(n.id)?.name === "string"
      ) {
        namedFunctions.set(String(node(n.id)!.name), n);
      } else if (
        n.type === "VariableDeclarator" &&
        node(n.id)?.type === "Identifier" &&
        typeof node(n.id)?.name === "string"
      ) {
        const fnNode = unwrapCallbackFunction(node(n.init));
        if (fnNode) {
          namedFunctions.set(String(node(n.id)!.name), fnNode);
        }
      }
    });

    if (namedFunctions.size === 0) return [];

    const valueOnlySetters = new Set<string>();
    const helperUpdaterParams = new Map<string, Set<number>>();

    for (const [fnName, fnNode] of namedFunctions.entries()) {
      const params = Array.isArray(fnNode.params) ? fnNode.params : [];

      if (/^set[A-Z_]/.test(fnName) && params.length >= 1) {
        const p0 = node(params[0]);
        if (p0?.type === "Identifier" && typeof p0.name === "string") {
          const paramName = p0.name;
          let handlesUpdaterFn = false;
          walk(fnNode.body, (inner) => {
            if (
              inner.type === "CallExpression" &&
              node(inner.callee)?.type === "Identifier" &&
              node(inner.callee)?.name === paramName
            ) {
              handlesUpdaterFn = true;
            }
            if (
              inner.type === "UnaryExpression" &&
              inner.operator === "typeof" &&
              node(inner.argument)?.type === "Identifier" &&
              node(inner.argument)?.name === paramName
            ) {
              handlesUpdaterFn = true;
            }
          });
          if (!handlesUpdaterFn) {
            valueOnlySetters.add(fnName);
          }
        }
      }

      params.forEach((rawParam, idx) => {
        const p = node(rawParam);
        if (p?.type !== "Identifier" || typeof p.name !== "string") return;
        const pName = p.name;
        let callsParamWithFn = false;
        walk(fnNode.body, (inner) => {
          if (
            inner.type === "CallExpression" &&
            node(inner.callee)?.type === "Identifier" &&
            node(inner.callee)?.name === pName &&
            Array.isArray(inner.arguments) &&
            inner.arguments.length > 0
          ) {
            const arg0 = node(inner.arguments[0]);
            if (arg0 && isFunction(arg0)) {
              callsParamWithFn = true;
            }
          }
        });
        if (callsParamWithFn) {
          if (!helperUpdaterParams.has(fnName)) {
            helperUpdaterParams.set(fnName, new Set());
          }
          helperUpdaterParams.get(fnName)!.add(idx);
        }
      });
    }

    if (valueOnlySetters.size === 0) return [];

    const issues = new Set<string>();
    walk(parsed?.ast, (call) => {
      if (call.type !== "CallExpression" || !Array.isArray(call.arguments)) {
        return;
      }
      const callee = node(call.callee);
      if (callee?.type !== "Identifier" || typeof callee.name !== "string") {
        return;
      }
      const calleeName = callee.name;

      if (valueOnlySetters.has(calleeName) && call.arguments.length > 0) {
        const arg0 = node(call.arguments[0]);
        if (arg0 && isFunction(arg0)) {
          issues.add(
            `In ${filePath}: Custom setter "${calleeName}" only accepts a plain value, but is called with an updater function (${calleeName}(prev => ...)), storing a function into state instead of a number/value! Return { board, scoreDelta, moved } from pure helpers or resolve typeof next === "function" ? next(prev.score) : next.`
          );
        }
      }

      const updaterIdxs = helperUpdaterParams.get(calleeName);
      if (updaterIdxs) {
        for (const idx of updaterIdxs) {
          const passed = node(call.arguments[idx]);
          if (
            passed?.type === "Identifier" &&
            typeof passed.name === "string" &&
            valueOnlySetters.has(passed.name)
          ) {
            issues.add(
              `In ${filePath}: Custom setter "${passed.name}" only accepts a plain value, but is passed into "${calleeName}" which invokes it with an updater function (prev => ...), storing a function into state and breaking score rendering! Return { board, scoreDelta, moved } from "${calleeName}" and update state atomically in one setState call.`
            );
          }
        }
      }
    });

    return [...issues];
  } catch {
    return [];
  }
}
