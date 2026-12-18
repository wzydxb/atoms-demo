import { NextRequest, NextResponse } from "next/server";
import { remixProject } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json().catch(() => ({}));
    const remixed = await remixProject(
      id,
      body.title,
      body.locale === "en" ? "en" : "zh"
    );
    if (!remixed) {
      return NextResponse.json({ error: "Source project not found" }, { status: 404 });
    }
    return NextResponse.json({ project: remixed });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to remix project" },
      { status: 500 }
    );
  }
}
