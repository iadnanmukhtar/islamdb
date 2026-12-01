import { For, Show, createSignal, onMount, onCleanup } from "solid-js";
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
  onMount(() => {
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
  return (
    <nav
      class="site-section-nav collection-nav"
      aria-label="Community sections"
    >
      <label class="collection-mobile">
        Community
        <select
          aria-label="Community section"
          onChange={(e) => go(e.currentTarget.value)}
        >
          <Show when={!sections.some(([, url]) => current(url))}>
            <option selected disabled>
              Choose section
            </option>
          </Show>
          <For each={sections}>
            {([label, url]) => (
              <option value={url} selected={current(url)}>
                {label}
                {badge(url) && " (" + badge(url) + ")"}
              </option>
            )}
          </For>
          <Show when={moderator()}>
            <option
              value="/community/moderation"
              selected={current("/community/moderation")}
            >
              Moderation
            </option>
          </Show>
        </select>
      </label>
      <For each={sections}>
        {([label, url]) => (
          <a
            classList={{ current: current(url) }}
            aria-current={current(url) ? "page" : undefined}
            href={url}
          >
            {label}{" "}
            <Show when={badge(url)}>
              <span class="ux-pill" aria-label={count() + " unread alerts"}>
                {badge(url)}
              </span>
            </Show>
          </a>
        )}
      </For>
      <Show when={moderator()}>
        <a href="/community/moderation">Moderation</a>
      </Show>
    </nav>
  );
}
