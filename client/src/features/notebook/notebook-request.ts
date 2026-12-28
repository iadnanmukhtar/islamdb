import { fetchApi } from "../../shared/data";

export async function notebookResponse(path: string, method = "GET", body?: unknown) {
  let response: Response;
  try {
    response = await fetchApi(path, method, body, {
      cache: "no-store",
      // Bound requests holding the cross-window upload lock, including the
      // read after a version mismatch. Downloads have their own lifecycle.
      signal: /^\/study\/notes(?:\?|$)/.test(path) ? AbortSignal.timeout(45000) : undefined,
      headers: { "X-Requested-With": "XmlHttpRequest" },
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "TimeoutError")
      throw Object.assign(Error("The note request timed out."), {status:504});
    if (!(error instanceof TypeError)) throw error;
    throw new TypeError(navigator.onLine
      ? "Couldn’t reach the notebook server. Try again in a moment."
      : "You’re offline. Reconnect to access your notebook.");
  }
  if (response.ok) return response;

  const data = await response.json().catch(() => null);
  const status = response.status;
  // A revoked token is discovered by a Drive operation, sometimes long after
  // the editor first checked connection status. Confirm it before prompting.
  if (status === 428 && !path.startsWith("/notebook/drive"))
    document.dispatchEvent(new CustomEvent("notebookDriveDisconnected"));
  let message = typeof data?.error === "string" ? data.error : data?.message;
  // The Drive store also uses 409 when its server-side lock wait expires.
  const busy = status === 409 && message === "Another notebook operation is in progress. Please retry.";
  if (busy || status === 408 || status === 504) {
    message = "The notebook server didn’t respond in time. Try again in a moment.";
  } else if (status === 502 || (status === 503 && (!message || /^service unavailable$/i.test(message)))) {
    message = "This notebook request didn’t complete. Try again in a moment.";
  } else if (!message || status === 500) {
    message = "The notebook server couldn’t complete the request. Please try again.";
  }
  throw Object.assign(new Error(message), { status, busy });
}

export async function notebookJson(path: string, method = "GET", body?: unknown) {
  const response = await notebookResponse(path, method, body);
  try {
    return await response.json();
  } catch {
    throw Object.assign(Error("The notebook server returned an unreadable response. Please try again."), {status:502});
  }
}
