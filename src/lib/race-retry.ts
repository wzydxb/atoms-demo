import type { RaceCandidate } from "./types";

export function buildRaceRetryRequest(prompt: string, candidate: RaceCandidate, error?: string) {
  return {
    prompt: `${prompt.slice(0, 4000)}\n请修复上一轮方案的问题，重新生成两套可用方案。`,
    repairContext: {
      errorMessage: (error || candidate.errorMessage || "生成失败").slice(0, 1500),
      source: (candidate.files?.["src/App.tsx"] || "").slice(0, 18000),
    },
  };
}
