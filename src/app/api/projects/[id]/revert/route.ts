import { NextRequest, NextResponse } from "next/server";
import { revertToVersion } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    if (!body.versionId) {
      return NextResponse.json({ error: "versionId is required" }, { status: 400 });
    }
    const updated = await revertToVersion(
      id,
      body.versionId,
      body.locale === "en" ? "en" : "zh"
    );
    if (!updated) {
      return NextResponse.json({ error: "Version not found" }, { status: 404 });
    }
    return NextResponse.json({ project: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to revert version" },
      { status: 500 }
    );
  }
}
