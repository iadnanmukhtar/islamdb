import { PageMetadata } from "../../shared/page-metadata";

import { Show } from "solid-js";
import about from "./about.html?raw";
import privacy from "./privacy.html?raw";
import terms from "./terms.html?raw";

export function PublicPage(p: { path: string }) {
  const content = () =>
    p.path === "/about"
      ? { title: "About Hadith Unlocked", html: about }
      : p.path === "/html/privacy.html"
        ? { title: "Privacy Policy", html: privacy }
        : { title: "Terms of Service", html: terms };
  return (
    <main class="ui-narrow-page public-info" classList={{ "about-page ux-system": p.path === "/about" }}>
      <PageMetadata title={content().title} path={p.path === "/html/terms.html" ? "/terms" : p.path}
        description={p.path === "/about" ? "Discover Hadith Unlocked, Quran Unlocked, and Mudhakkir: tools for reading, researching, and remembering Islamic sources." : content().title + " for Hadith Unlocked."} />
      <Show when={p.path !== "/about"}>
        <h1>{content().title}</h1>
      </Show>
      <div innerHTML={content().html} />
    </main>
  );
}
