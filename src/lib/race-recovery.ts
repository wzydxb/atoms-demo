import type { ChatMessage, RaceArtifact } from "./types";

/** Restore an unadopted race after reload instead of showing an empty app preview. */
export function recoverPendingRace(messages: ChatMessage[]) {
  for (let index = messages.length - 1; index >= 0; index--) {
    const message = messages[index];
    if (message.versionId) return null;
    if (message.artifact?.type !== "race_result") continue;
    const race: RaceArtifact = message.artifact;
    if (race.selectedLaneId || race.selectedVersionId || !race.candidates.length) return null;
    return { candidates: race.candidates, messageId: message.id, prompt: race.prompt };
  }
  return null;
}
