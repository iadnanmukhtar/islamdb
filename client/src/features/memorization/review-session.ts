import reviewCore from "@hadithdb/quran-review-core";
import { createSignal } from "solid-js";
import { json, type Row } from "../../shared/data";

export const stages: Record<string, string> = {
  learning: "Learning",
  weak: "Hard",
  review: "Good",
  core: "Easy",
  suspended: "Paused",
  later: "Later",
};
export function memory(path: string, method = "GET", body?: Row) {
  return json("/memorization" + path, method, body);
}
export const sessionPath = (id: string) =>
  "/review/sessions/" + encodeURIComponent(id);
export function reviewAction() {
  const [busy, setBusy] = createSignal(false),
    [message, setMessage] = createSignal("");
  async function run(action: () => Promise<void>) {
    if (busy()) return;
    setBusy(true);
    setMessage("");
    try {
      await action();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Unable to load review.");
    } finally {
      setBusy(false);
    }
  }
  return { busy, message, clearMessage: () => setMessage(""), run };
}
export async function openNext(id: string, supplied?: Row) {
  const data =
    supplied ||
    (await memory(
      sessionPath(id) +
        "/next?day_start=" +
        encodeURIComponent(reviewCore.localDayStart()),
    ));
  const target = reviewCore.nextItemTarget(data);
  if (target.complete) {
    location.replace("/quran/review?complete");
    return;
  }
  const end = Math.max(
    0,
    ...(data.passage?.ayahs || []).map((a: Row) => Number(a.page_number)),
  );
  location.assign(
    "/quran/page/" +
      target.pageNumber +
      "?review=" +
      target.ref +
      (end > target.pageNumber! ? "&reviewPassageEndPage=" + end : "") +
      (target.retry ? "&reviewRetry=1" : ""),
  );
}
export async function startReview(options: Row) {
  const { session } = await memory(
    "/review/sessions",
    "POST",
    reviewCore.sessionRequestBody(options),
  );
  await openNext(session.session_id);
}
