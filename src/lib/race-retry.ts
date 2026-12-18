import type { RaceCandidate } from "./types";

export function buildRaceRetryRequest(prompt: string, candidate: RaceCandidate, error?: string, messageId?: string) {
  return {
    prompt: `${prompt.slice(0, 4000)}\n请修复上一轮出错方案，保留可用方案继续对比。`,
    repairContext: {
      sourceMessageId: messageId,
      failedLaneId: candidate.laneId,
      errorMessage: (error || candidate.errorMessage || "生成失败").slice(0, 1500),
      source: (candidate.files?.["src/App.tsx"] || "").slice(0, 18000),
    },
  };
}
