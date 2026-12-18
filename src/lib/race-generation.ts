import { LlmMessage, parseXmlFileBlocks, ResolvedLlmConfig, streamChat } from "./llm";
import { validateGeneratedProject } from "./code-validator";

/** Two bounded attempts within one shared lane deadline; never publish invalid code. */
export async function generateRaceCandidate(
  messages: LlmMessage[],
  config: ResolvedLlmConfig,
  options: { signal: AbortSignal; temperature: number; onProgress: (chars: number) => void }
) {
  let failure = "";
  let actualModel = config.model;
  for (let attempt = 0; attempt < 2; attempt++) {
    options.signal.throwIfAborted();
    const requestMessages: LlmMessage[] = attempt === 0 ? messages : [
      ...messages,
      { role: "user", content: `Previous attempt failed: ${failure.slice(0, 1800)}. Generate a fresh, COMPLETE src/App.tsx. Keep the implementation compact (under 180 lines) and fit all code inside the token budget. Do not omit closing tags or logic.` },
    ];
    try {
      const raw = await streamChat(requestMessages, { ...config, model: actualModel },
        (_chunk, full) => options.onProgress(full.length), {
          temperature: options.temperature,
          maxTokens: 4095,
          signal: options.signal,
          onModelResolved: (model) => { actualModel = model; },
        });
      const parsed = parseXmlFileBlocks(raw);
      if (!parsed.files["src/App.tsx"]?.trim()) throw new Error("Missing complete src/App.tsx code block");
      if (!/export\s+default\b/.test(parsed.files["src/App.tsx"])) {
        throw new Error("src/App.tsx must export a default React component");
      }
      const diagnostics = validateGeneratedProject(parsed.files);
      if (diagnostics.length) throw new Error(diagnostics.join("\n"));
      return { ...parsed, actualModel, chars: raw.length };
    } catch (error) {
      options.signal.throwIfAborted();
      failure = error instanceof Error ? error.message : "Candidate generation failed";
      // Authentication and permissions cannot be repaired by generating again.
      if (/\((401|403)\)/.test(failure)) throw error;
    }
  }
  throw new Error(failure);
}
