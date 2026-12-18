import { NextRequest, NextResponse } from "next/server";
import {
  createProjectVersion,
  getProjectDetail,
  updateVersionFilesInPlace,
} from "@/lib/db";

export const dynamic = "force-dynamic";

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const detail = await getProjectDetail(id);
    if (!detail) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    const files = body.files as Record<string, string>;
    if (!files || typeof files !== "object") {
      return NextResponse.json({ error: "Invalid files payload" }, { status: 400 });
    }

    if (body.createSnapshot || !detail.currentVersion) {
      const nextNum = (detail.versions[0]?.versionNumber ?? 0) + 1;
      const ver = await createProjectVersion({
        projectId: id,
        title: body.title || `Version ${nextNum}: Manual code edit`,
        summary: "Updated source code in integrated Code Editor.",
        files,
        entryFile: detail.currentVersion?.entryFile || "src/App.tsx",
      });
      return NextResponse.json({ version: ver });
    } else {
      await updateVersionFilesInPlace(detail.currentVersion.id, id, files);
      return NextResponse.json({
        version: {
          ...detail.currentVersion,
          files,
        },
      });
    }
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save files" },
      { status: 500 }
    );
  }
}
