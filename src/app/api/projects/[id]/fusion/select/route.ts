import { NextRequest, NextResponse } from "next/server";
import { appendChatMessage, createProjectVersion, getProjectDetail, updateMessageArtifact } from "@/lib/db";
import { validateGeneratedProject } from "@/lib/code-validator";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const project = await getProjectDetail(id);
    if (!project) return NextResponse.json({ error: "Project not found" }, { status: 404 });
    const draft = project.messages.find((message) => message.id === body.messageId);
    if (draft?.artifact?.type !== "fusion_result") return NextResponse.json({ error: "Fusion draft not found in this project" }, { status: 404 });
    const artifact = draft.artifact;
    if (artifact.selectedVersionId) return NextResponse.json({ project, alreadyAdopted: true });
    const diagnostics = validateGeneratedProject(artifact.files);
    if (diagnostics.length) return NextResponse.json({ error: diagnostics.join("\n") }, { status: 400 });
    const cleanTitle = artifact.versionTitle.replace(/^(?:Fusion\s*C|融合(?:方案)?\s*C)\s*[:：·-]?\s*/i, "");
    const version = await createProjectVersion({ projectId: id, title: `Fusion C: ${cleanTitle}`, summary: artifact.summary, files: artifact.files, entryFile: "src/App.tsx" });
    await updateMessageArtifact(draft.id, { ...artifact, selectedVersionId: version.id });
    await appendChatMessage({ projectId: id, role: "agent", agentId: "alex", content: body.locale === "en"
      ? `🧬 Adopted **Fusion C** as **Version ${version.versionNumber}**. Original A/B remain available; use version history to roll back.`
      : `🧬 已将**融合方案 C**采纳为 **Version ${version.versionNumber}**。原始 A/B 均保留；可在版本历史中回滚。`,
      versionId: version.id, versionNumber: version.versionNumber,
      artifact: { type: "code_diff", versionNumber: version.versionNumber, versionTitle: version.title, changedFiles: Object.entries(artifact.files).map(([path, code]) => ({ path, action: "created" as const, lines: code.split("\n").length })), highlights: artifact.highlights } });
    return NextResponse.json({ project: await getProjectDetail(id), version });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Failed to adopt fusion" }, { status: 500 }); }
}
