import { onSessionReady } from "../account/google-sign-in";
import { SectionNavigation } from "../../shared/section-navigation";
import { createSignal, Show, onCleanup } from "solid-js";
import { useLocation, useNavigate } from "@solidjs/router";
import { auth, json } from "../../shared/data";

const sections = [
  ["My Notebook", "/notebook"],
  ["My Profile", "/community/mine"],
  ["Following", "/community/following"],
  ["Everyone", "/community"],
  ["Blog", "/blog"],
];

export function CommunityNav() {
  const loc = useLocation(),
    go = useNavigate();
  const [count, setCount] = createSignal(0),
    [moderator, setModerator] = createSignal(false);
  onSessionReady(() => {
    if (!auth()) return;
    let active = true,
      generation = 0;
    const clear = () => {
      generation++;
      setCount(0);
    };
    async function refresh() {
      if (document.hidden) return;
      const request = ++generation;
      try {
        const data = await json("/community/alerts");
        if (active && request === generation) setCount(Number(data.count) || 0);
      } catch {}
    }
    void json("/community/me")
      .then((data) => {
        if (active) setModerator(!!data.moderator);
      })
      .catch(() => {});
    void refresh();
    const timer = setInterval(refresh, 60000);
    window.addEventListener("community-alerts-read", clear);
    window.addEventListener("focus", refresh);
    onCleanup(() => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("community-alerts-read", clear);
      window.removeEventListener("focus", refresh);
    });
  });
  const current = (url: string) => loc.pathname.replace(/\/$/, "") === url || (url === "/blog" && loc.pathname.startsWith("/blog/"));
  const badge = (url: string) =>
    url === "/community/following" && count() > 0
      ? String(Math.min(99, count())) + (count() > 99 ? "+" : "")
      : "";
  const destinations = [...sections, ["Moderation", "/community/moderation"]].map(([label, url]) => ({
    label, value: url, href: url, get current() { return current(url); },
    get badge() { return badge(url); }, get badgeLabel() { return count() + " unread alerts"; },
  }));
  return <SectionNavigation label="Community sections" caption="Community" pickerLabel="Community section"
    mobileAction={<Show when={/^\/(?:quran\/)?notebook$/.test(loc.pathname)}><span id="notebook-filter-trigger" /></Show>}
    placeholder="Choose section" items={moderator() ? destinations : destinations.slice(0, -1)} onSelect={url => go(url)} />;
}
