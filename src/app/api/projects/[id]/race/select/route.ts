import { NextRequest, NextResponse } from "next/server";
import {
  appendChatMessage,
  createProjectVersion,
  getProjectDetail,
  updateMessageArtifact,
} from "@/lib/db";
import { validateGeneratedProject } from "@/lib/code-validator";
import { RaceArtifact, RaceCandidate } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const locale: "zh" | "en" = body.locale === "en" ? "en" : "zh";
    const isZh = locale === "zh";

    const detail = await getProjectDetail(id);
    if (!detail) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    const candidate = body.candidate as RaceCandidate | undefined;
    if (!candidate || !candidate.files || Object.keys(candidate.files).length === 0) {
      return NextResponse.json(
        { error: "Invalid race candidate files" },
        { status: 400 }
      );
    }

    if (candidate.status !== "ready" || validateGeneratedProject(candidate.files).length > 0) {
      return NextResponse.json({ error: "Candidate is not a valid, ready build" }, { status: 400 });
    }

    const nextVerNum = (detail.versions[0]?.versionNumber ?? 0) + 1;
    const rawTitle = candidate.versionTitle || candidate.modelLabel;
    const cleanTitle = rawTitle.toLowerCase().startsWith("version")
      ? rawTitle
      : `Version ${nextVerNum}: [${candidate.modelLabel}] ${rawTitle}`;

    const newVersion = await createProjectVersion({
      projectId: id,
      title: cleanTitle,
      summary:
        candidate.summary ||
        (isZh
          ? `采纳自赛马模式方案 ${candidate.laneId} (${candidate.modelLabel})`
          : `Selected Winner from Race Mode Lane ${candidate.laneId} (${candidate.modelLabel})`),
      files: candidate.files,
      entryFile: candidate.files["src/App.tsx"]
        ? "src/App.tsx"
        : Object.keys(candidate.files)[0],
    });

    // Update the RaceArtifact message in chat history if messageId was provided
    if (body.messageId) {
      const targetMsg = detail.messages.find((m) => m.id === body.messageId);
      if (targetMsg && targetMsg.artifact?.type === "race_result") {
        const updatedArtifact: RaceArtifact = {
          ...targetMsg.artifact,
          selectedLaneId: candidate.laneId,
          selectedVersionId: newVersion.id,
        };
        await updateMessageArtifact(targetMsg.id, updatedArtifact);
      }
    }

    const changedFiles = Object.entries(candidate.files).map(([path, code]) => ({
      path,
      action: "created" as const,
      lines: code.split("\n").length,
    }));

    await appendChatMessage({
      projectId: id,
      role: "agent",
      agentId: "alex",
      content: isZh
        ? `🏆 已采纳 **赛道 ${candidate.laneId}（${candidate.modelLabel} · ${candidate.styleLabelZh}）** 作为 **Version ${newVersion.versionNumber}** 正式版本！你现在可以使用预览下方的 **点选元素** 或继续对话在胜出版本上深耕。`
        : `🏆 Adopted **Lane ${candidate.laneId} (${candidate.modelLabel} · ${candidate.styleLabelEn})** as **Version ${newVersion.versionNumber}**! You can now refine it further with Visual Select & Edit or follow-up prompts.`,
      artifact: {
        type: "code_diff",
        versionNumber: newVersion.versionNumber,
        versionTitle: cleanTitle,
        changedFiles,
        highlights:
          candidate.highlights && candidate.highlights.length > 0
            ? candidate.highlights
            : [
                isZh
                  ? `胜出模型：${candidate.modelLabel}`
                  : `Winning Model: ${candidate.modelLabel}`,
              ],
      },
      versionId: newVersion.id,
      versionNumber: newVersion.versionNumber,
    });

    const refreshed = await getProjectDetail(id);
    return NextResponse.json({ project: refreshed, version: newVersion });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to select race winner",
      },
      { status: 500 }
    );
  }
}
