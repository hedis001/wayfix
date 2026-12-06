import { notFound } from "@/lib/api";
import { getAudit } from "@/lib/audit-data";

export const dynamic = "force-dynamic";

/** Longest a client stays connected; EventSource reconnects by itself if the audit still runs. */
const MAX_STREAM_MS = 10 * 60 * 1000;
const POLL_MS = 1000;
const HEARTBEAT_MS = 15_000;

/**
 * Live progress as Server-Sent Events (plan section 9, "Progress events"):
 * `progress` whenever the stage or page counts change, then one `done` when the audit finishes.
 * The worker writes progress to the audit row; this reads it once a second, so it works with any
 * number of web instances and needs no extra Redis connection per client.
 */
export async function GET(request: Request, ctx: RouteContext<"/api/v1/audits/[id]/events">) {
  const { id } = await ctx.params;
  if (!(await getAudit(id))) return notFound();

  const encoder = new TextEncoder();
  const signal = request.signal;
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const write = (text: string) => {
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          // The client went away; the loop below ends on the abort signal.
        }
      };
      const send = (event: string, data: unknown) =>
        write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

      write("retry: 3000\n\n");
      const started = Date.now();
      let last = "";
      let lastWrite = Date.now();
      while (!signal.aborted && Date.now() - started < MAX_STREAM_MS) {
        const audit = await getAudit(id).catch(() => null);
        if (!audit) break;
        const payload = { status: audit.status, progress: audit.progress };
        const json = JSON.stringify(payload);
        if (json !== last) {
          send("progress", payload);
          last = json;
          lastWrite = Date.now();
        }
        if (audit.status === "done" || audit.status === "failed") {
          send("done", { status: audit.status });
          break;
        }
        if (Date.now() - lastWrite > HEARTBEAT_MS) {
          write(": keep-alive\n\n");
          lastWrite = Date.now();
        }
        await new Promise((resolve) => {
          const timer = setTimeout(resolve, POLL_MS);
          signal.addEventListener("abort", () => {
            clearTimeout(timer);
            resolve(undefined);
          });
        });
      }
      try {
        controller.close();
      } catch {
        // Already closed by the client.
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
