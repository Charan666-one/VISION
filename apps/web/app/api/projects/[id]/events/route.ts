import { currentUser } from "@/lib/server/db";
import { eventsAfter, lastEventId, projectOwner } from "@/lib/server/views";

export const dynamic = "force-dynamic";

/**
 * Live progress (Architecture 4.7: Server-Sent Events). Sends each new workflow event of the
 * project as it is written: job starts, real progress steps, stage changes, checkpoint waits.
 * The page reloads its data when an event arrives; nothing here is simulated.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await currentUser();
  if ((await projectOwner(id)) !== user.id) return new Response("Not found", { status: 404 });
  const from = Number(request.headers.get("last-event-id") ?? new URL(request.url).searchParams.get("after") ?? NaN);
  let after = Number.isFinite(from) ? from : await lastEventId(id);
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (s: string) => controller.enqueue(encoder.encode(s));
      send(`retry: 3000\n: connected\n\n`);
      let idle = 0;
      while (!request.signal.aborted) {
        try {
          const events = await eventsAfter(id, after);
          for (const e of events) {
            after = e.id;
            send(`id: ${e.id}\nevent: workflow\ndata: ${JSON.stringify({ type: e.type, data: e.data, at: e.at })}\n\n`);
          }
          // A comment every ~15 s keeps proxies from closing an idle stream.
          if (events.length) idle = 0;
          else if (++idle % 15 === 0) send(`: keep-alive\n\n`);
        } catch {
          break;
        }
        await new Promise((r) => setTimeout(r, 1000));
      }
      try {
        controller.close();
      } catch {
        // already closed by the client
      }
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" },
  });
}
