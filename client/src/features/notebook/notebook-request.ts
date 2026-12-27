import { fetchApi } from "../../shared/data";

export async function notebookResponse(path: string, method = "GET", body?: unknown) {
  let response: Response;
  try {
    response = await fetchApi(path, method, body, {
      cache: "no-store",
      headers: { "X-Requested-With": "XmlHttpRequest" },
    });
  } catch (error) {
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
    throw new Error("The notebook server returned an unreadable response. Please try again.");
  }
}
