import { Title } from "@solidjs/meta";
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
      <Title>{content().title}</Title>
      <Show when={p.path !== "/about"}>
        <h1>{content().title}</h1>
      </Show>
      <div innerHTML={content().html} />
    </main>
  );
}
