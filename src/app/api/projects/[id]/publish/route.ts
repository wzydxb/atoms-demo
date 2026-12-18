import { NextRequest, NextResponse } from "next/server";
import { publishProject } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const result = await publishProject(id);
    if (!result) {
      return NextResponse.json(
        { error: "Cannot publish project before Version 1 is built." },
        { status: 400 }
      );
    }
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to publish project" },
      { status: 500 }
    );
  }
}
