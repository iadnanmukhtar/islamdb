import { CanonicalLocation } from "./canonical-location";
import { DialogHeading } from "../../shared/dialog-heading";
import { createSignal, onCleanup, onMount, Show } from "solid-js";
import { useBeforeLeave } from "@solidjs/router";
import { Icon } from "../../shared/icon";
import "./sunnah-reminder.css";

import type { Row } from "../../shared/data";

type Reminder = {
  day: number; id: string; alias: string; num: string; bookName: string; name: string; name_en: string;
  canonicalPath?: Row[]; arabic: string; english: string; more: boolean;
};
const dayLength = 86400000;
const readingTime = () => Date.now() - 5 * 3600000;
const readingDay = () => Math.floor(readingTime() / dayLength);

function stored(key: string) {
  try { return sessionStorage.getItem(key); } catch { return null; }
}
function remember(key: string, value: string) {
  try { sessionStorage.setItem(key, value); } catch { /* Storage is optional. */ }
}

const seenKey = "sunnah-seen-id";
function seenReminder() {
  try { return localStorage.getItem(seenKey); } catch { return stored(seenKey); }
}
function rememberReminder(id: string) {
  try { localStorage.setItem(seenKey, id); } catch { remember(seenKey, id); }
}

function fitText(link: HTMLAnchorElement, text: string) {
  const row = link.parentElement!;
  const maxHeight = 3 * parseFloat(getComputedStyle(row).lineHeight) + 1;
  link.textContent = text;
  if (row.offsetHeight <= maxHeight) return;
  const ends = Array.from(text.matchAll(/\S+/gu), word => word.index! + word[0].length);
  let low = 0, high = ends.length;
  const prefix = (count: number) => text.slice(0, count ? ends[count - 1] : 0) + "…";
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    link.textContent = prefix(mid);
    if (row.offsetHeight <= maxHeight) low = mid;
    else high = mid - 1;
  }
  link.textContent = prefix(low);
}

export function createSunnahReminder() {
  const [item, setItem] = createSignal<Reminder>();
  const [status, setStatus] = createSignal("");
  let trigger!: HTMLButtonElement, dialog!: HTMLDialogElement;
  let arabic!: HTMLAnchorElement, english!: HTMLAnchorElement;
  let timer: ReturnType<typeof setTimeout>;
  let animation: Animation | undefined;
  let request: AbortController | undefined;
  let pendingDay: number | undefined;
  let dailyReminder = false;
  let openAfterLoad = false;
  let disposed = false;
  const book = () => "/" + encodeURIComponent(item()!.alias);
  const href = () => book() + ":" + encodeURIComponent(item()!.num);
  function fit() {
    const current = item();
    if (current && dialog?.open) {
      fitText(arabic, current.arabic);
      fitText(english, current.english);
    }
  }
  function animate(opening: boolean) {
    animation?.cancel();
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const box = dialog.getBoundingClientRect(), icon = trigger.getBoundingClientRect();
    const dx = icon.left + icon.width / 2 - box.left - box.width / 2;
    const dy = icon.top + icon.height / 2 - box.top - box.height / 2;
    const small = {transform: `translate(${dx}px, ${dy}px) scale(.08)`, opacity: .12};
    const full = {transform: "none", opacity: 1};
    animation = dialog.animate(opening ? [small, full] : [full, small], {duration: 240, easing: "ease-in-out"});
    return animation;
  }
  function schedule() {
    clearTimeout(timer);
    if (dialog.open) timer = setTimeout(refresh, item()?.day === readingDay() ? dayLength - readingTime() % dayLength : 30000);
  }
  function refresh() {
    if (dialog.open && item()?.day !== readingDay()) void load();
    else schedule();
  }
  function open() {
    if (!item() || dialog.open) return;
    if (item()!.day !== readingDay()) {
      openAfterLoad = true;
      void load();
      return;
    }
    dialog.showModal();
    if (dailyReminder) rememberReminder(item()!.id);
    fit();
    animate(true);
    schedule();
  }
  async function minimize() {
    const motion = animate(false);
    if (motion) {
      try { await motion.finished; } catch { return; }
    }
    dialog.close();
  }
  async function load(another = false) {
    const day = readingDay();
    if (pendingDay === day) return;
    request?.abort();
    const controller = request = new AbortController();
    pendingDay = day;
    const saved = new URLSearchParams(stored("sunnah-manual") || "");
    const params = saved.get("day") === String(day) ? saved : new URLSearchParams();
    const manual = another && item()?.day === day;
    if (manual) {
      params.set("id", item()!.id);
      params.set("day", String(day));
      params.set("another", "1");
    }
    try {
      const res = await fetch("/api/v1/sunnah?" + params, {cache: "no-store", signal: controller.signal});
      if (!res.ok) throw new Error();
      const next: Reminder | null = res.status === 204 ? null : await res.json();
      if (controller.signal.aborted || day !== readingDay()) return;
      setItem(next || undefined);
      setStatus(manual && next ? next.bookName + " " + next.num : "");
      if (next && manual) remember("sunnah-manual", new URLSearchParams({id: next.id, day: String(next.day)}).toString());
      if (!next && dialog.open) dialog.close();
      fit();
      if (next?.day === day) {
        dailyReminder = !manual && params.get("id") !== next.id;
        if (dialog.open) {
          if (dailyReminder) rememberReminder(next.id);
        } else if (openAfterLoad) open();
        else if (dailyReminder) {
          if (navigator.locks) await navigator.locks.request("sunnah-first-visit", firstVisit);
          else firstVisit();
        }
      }
      openAfterLoad = false;
    } catch {
      if (controller.signal.aborted) return;
      setStatus("Unable to load the reminder. Please try again.");
      openAfterLoad = false;
    } finally {
      if (request === controller && !disposed) {
        pendingDay = undefined;
        if (day !== readingDay()) await load();
        else schedule();
      }
    }
  }
  function firstVisit() {
    const current = item();
    if (disposed || !current || document.querySelector("dialog[open]")) return;
    const seen = seenReminder();
    if (seen === current.id) return;
    // Carry a pre-upgrade session's already-open reminder into persistent storage.
    if (!seen && (stored("sunnah-seen") || document.cookie.split("; ").includes("sunnah_session_seen=1"))) {
      rememberReminder(current.id);
      return;
    }
    open();
  }
  useBeforeLeave(() => {
    openAfterLoad = false;
    if (dialog.open) dialog.close();
  });
  onMount(() => {
    void load();
    const resumed = (event: PageTransitionEvent) => {
      if (event.persisted) dialog.open ? refresh() : void load();
    };
    const visible = () => { if (!document.hidden) refresh(); };
    window.addEventListener("pageshow", resumed);
    window.addEventListener("resize", fit);
    document.addEventListener("visibilitychange", visible);
    document.fonts.addEventListener("loadingdone", fit);
    void document.fonts.ready.then(fit);
    onCleanup(() => {
      disposed = true;
      request?.abort();
      clearTimeout(timer);
      document.fonts.removeEventListener("loadingdone", fit);
      window.removeEventListener("pageshow", resumed);
      window.removeEventListener("resize", fit);
      document.removeEventListener("visibilitychange", visible);
    });
  });
  return {
    Trigger: () => <button ref={trigger} type="button" hidden={!item()} class="sunnah-trigger"
      aria-label="Open Sunnah of the Day" title="Open Sunnah of the Day" aria-haspopup="dialog" aria-controls="sunnah-dialog"
      onClick={open}><Icon name="sun" /></button>,
    Dialog: () => <dialog ref={dialog} id="sunnah-dialog" class="ui-dialog sunnah-dialog" aria-labelledby="sunnah-title"
      onCancel={event => { event.preventDefault(); void minimize(); }}
      onClose={() => { clearTimeout(timer); animation?.cancel(); trigger.focus({preventScroll:true}); }}>
      <DialogHeading titleId="sunnah-title" autofocus onClose={minimize}>
        <Icon name="sun" /> Sunnah of the Day
      </DialogHeading>
      <Show when={item()}>{current => <section class="sunnah-card">
        <div lang="ar" dir="rtl" class="sunnah-excerpt"><a ref={arabic} href={href()} /></div>
        <div dir="rtl"><CanonicalLocation path={current().canonicalPath} book={current()} arabic /></div>
        <div lang="en" dir="ltr" class="sunnah-excerpt"><a ref={english} href={href()} />{" "}
          <span class="sunnah-reference">— <a href={href()}>{current().bookName} {current().num}</a></span>
        </div>
        <CanonicalLocation path={current().canonicalPath} book={current()} arabic={false} />
        <aside class="sunnah-actions">
          <Show when={current().more}><button type="button" title="Another reminder" aria-label="Another reminder"
            onClick={() => void load(true)}><Icon name="arrow-clockwise" /></button></Show>
          <a href={book()} title={"Browse " + current().bookName} aria-label={"Browse " + current().bookName}><Icon name="book" /></a>
        </aside>
        <span class="visually-hidden" role="status">{status()}</span>
      </section>}</Show>
    </dialog>,
  };
}
