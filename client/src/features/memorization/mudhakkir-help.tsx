import { For } from "solid-js";
import { MemorizationGuide } from "./memorization-guide";

const topics = [
  ["steps", "Daily routine"],
  ["fsrs", "Review timing"],
  ["limits", "Session limits"],
  ["surah-review", "Custom reviews"],
  ["states", "Memorization states"],
  ["grades", "Recall grades"],
  ["settings", "Settings"],
];

export function MudhakkirHelp(props: { signed: boolean }) {
  return (
    <>
      <header class="ux-page-heading mudhakkir-help-heading">
        <img class="ux-app-icon" src="/static/img/quran/mudhakkir.svg" width="64" height="64" alt="" />
        <div>
          <h1 class="ux-page-title">Mudhakkir Help</h1>
          <p>Use Practice to learn a passage and Mudhakkir to decide when to review it again.</p>
          <div class="d-flex flex-wrap gap-2">
            <a class="btn btn-sm btn-primary" href="/quran/page/1?memorize">Open Practice</a>
            <a class="btn btn-sm btn-outline-secondary" href="/quran/review">
              {props.signed ? "Open my memorization progress" : "Sign in to track progress"}
            </a>
          </div>
        </div>
      </header>
      <div class="mudhakkir-help-layout">
        <nav class="mudhakkir-help-topics ux-menu-list" aria-label="Guide topics">
          <h2 class="ux-rail-title">In this guide</h2>
          <For each={topics}>{([id, label]) =>
            <a href={"#quran-memorization-help-article-" + id}>{label}</a>
          }</For>
        </nav>
        <MemorizationGuide />
      </div>
    </>
  );
}
