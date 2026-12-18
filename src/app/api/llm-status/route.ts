import { NextResponse } from "next/server";
import { resolveLlmConfig } from "@/lib/llm";

export const dynamic = "force-dynamic";

export async function GET() {
  const cfg = resolveLlmConfig();
  return NextResponse.json({
    configured: Boolean(cfg.apiKey),
    baseUrl: cfg.baseUrl,
    model: cfg.model,
    source: cfg.source,
  });
}
