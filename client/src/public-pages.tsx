import { Title } from "@solidjs/meta";
import { Show } from "solid-js";
import about from "./public-pages/about.html?raw";
import privacy from "./public-pages/privacy.html?raw";
import terms from "./public-pages/terms.html?raw";

export function PublicPage(p: { path: string }) {
  const content = () =>
    p.path === "/about"
      ? { title: "About Hadith Unlocked", html: about }
      : p.path === "/html/privacy.html"
        ? { title: "Privacy Policy", html: privacy }
        : { title: "Terms of Service", html: terms };
  return (
    <main class="narrow public-info">
      <Title>{content().title}</Title>
      <Show when={p.path !== "/about"}>
        <h1>{content().title}</h1>
      </Show>
      <div innerHTML={content().html} />
    </main>
  );
}
