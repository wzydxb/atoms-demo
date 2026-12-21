import { NextRequest } from "next/server";
import { runMultiAgentTurn, StreamEvent } from "@/lib/agent-orchestrator";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const body = await req.json();

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const emit = (event: StreamEvent) => {
        try {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(event)}\n\n`)
          );
        } catch {
          // Stream may already be closed
        }
      };

      try {
        await runMultiAgentTurn(
          {
            projectId: id,
            prompt: body.prompt || "",
            mode: body.mode || "team",
            intent: body.intent || "build",
            deepResearch: Boolean(body.deepResearch),
            visualPins: body.visualPins,
            errorContext: body.errorContext,
            customLlm: body.customLlm,
            skipUserMessage: Boolean(body.skipUserMessage),
            locale: body.locale === "en" ? "en" : "zh",
            signal: req.signal,
          },
          emit
        );
      } catch (err) {
        emit({
          type: "error",
          message:
            err instanceof Error ? err.message : "Agent execution encountered an error.",
        });
      } finally {
        try {
          controller.close();
        } catch {}
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
