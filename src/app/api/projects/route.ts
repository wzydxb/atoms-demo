import { NextRequest, NextResponse } from "next/server";
import { createProject, listProjects } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const projects = await listProjects();
    return NextResponse.json({ projects });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to list projects" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const project = await createProject({
      title: body.title || "Untitled App",
      description: body.description || "",
      category: body.category || "Website",
      mode: body.mode || "team",
      theme: body.theme || "atoms-blue",
    });
    return NextResponse.json({ project });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create project" },
      { status: 500 }
    );
  }
}
