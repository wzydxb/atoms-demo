import type { RaceCandidate } from "./types";

export type CodeSourceSelection = "A" | "B" | "current" | "compare" | null;
const EMPTY_FILES: Record<string, string> = {};

export function resolveCodeSource(
  currentFiles: Record<string, string> | undefined,
  candidates: RaceCandidate[] | undefined,
  selection: CodeSourceSelection
) {
  const available = (candidates || []).filter((candidate) => candidate.files && Object.keys(candidate.files).length > 0);
  const candidate = selection === "current" ? undefined : available.find((item) => item.laneId === selection) || available[0];
  return candidate ? {
    files: candidate.files!, candidate, readOnly: true, key: candidate.laneId,
  } : {
    files: currentFiles || EMPTY_FILES, candidate: undefined, readOnly: false, key: "current",
  };
}

export function shouldCompareCode(candidates: RaceCandidate[] | undefined, selection: CodeSourceSelection, defaultCompare = true) {
  const count = (candidates || []).filter((candidate) => candidate.files && Object.keys(candidate.files).length > 0).length;
  return count > 1 && (selection === "compare" || (selection === null && defaultCompare));
}
