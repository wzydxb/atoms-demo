import { NextRequest } from "next/server";
import {
  RaceStreamEvent,
  runParallelRaceTurn,
} from "@/lib/race-orchestrator";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const body = await req.json();
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const emit = (event: RaceStreamEvent) => {
        try {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(event)}\n\n`)
          );
        } catch {}
      };

      try {
        await runParallelRaceTurn(
          {
            projectId: id,
            prompt: body.prompt || "",
            customLlm: body.customLlm,
            locale: body.locale === "en" ? "en" : "zh",
            repairContext: typeof body.repairContext?.errorMessage === "string" && typeof body.repairContext?.source === "string"
              ? { errorMessage: body.repairContext.errorMessage.slice(0, 1500), source: body.repairContext.source.slice(0, 18000), sourceMessageId: typeof body.repairContext.sourceMessageId === "string" ? body.repairContext.sourceMessageId.slice(0, 200) : undefined, failedLaneId: body.repairContext.failedLaneId === "A" || body.repairContext.failedLaneId === "B" ? body.repairContext.failedLaneId : undefined }
              : undefined,
            signal: req.signal,
          },
          emit
        );
      } catch (err) {
        emit({
          type: "error",
          message:
            err instanceof Error
              ? err.message
              : "Parallel Race execution encountered an error.",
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
