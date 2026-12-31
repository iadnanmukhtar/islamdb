import type { Response } from "express";
import { logFailure } from "../../logFailure.js";

// JSON permits leading whitespace. Send it before the proxy's idle deadline,
// leaving fast responses free to use their normal HTTP status.
export async function revisionResponse(
  res: Response,
  run: () => Promise<{ code?: unknown }>,
  intervalMs = 20_000,
) {
  const timer = setInterval(() => {
    if (!res.headersSent) {
      res.type("json").set("Cache-Control", "no-store").set("X-Accel-Buffering", "no");
    }
    res.write("\n");
  }, intervalMs);
  const stop = () => clearInterval(timer);
  res.once("close", stop);
  try {
    const result = await run();
    if (res.destroyed) return;
    if (!res.headersSent) return res.status(Number(result.code) || 500).json(result);
    res.end(JSON.stringify(result));
  } catch (error) {
    if (!res.headersSent) throw error;
    // Once streaming, both editors check the JSON code for late failures.
    logFailure("Reader revision failed", error);
    const status = Number((error as { status?: number })?.status);
    const code = Number.isInteger(status) && status >= 400 && status <= 599 ? status : 503;
    if (!res.destroyed) res.end(JSON.stringify({
      code, error: code < 500 && error instanceof Error ? error.message : "Service unavailable",
    }));
  } finally {
    stop();
    res.off("close", stop);
  }
}
