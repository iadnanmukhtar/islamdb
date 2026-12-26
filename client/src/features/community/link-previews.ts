import { onMount } from "solid-js";
import { json } from "../../shared/data";

// Enhance only the sanitized standalone links. Keep the original anchor usable
// while metadata loads, and on any failure.
export function linkPreviews(root: HTMLElement) {
  onMount(() => {
    const links = new Map<string, HTMLAnchorElement>();
    for (const link of root.querySelectorAll<HTMLAnchorElement>(".community-link-preview > a[href]:only-child")) {
      if (!/^https?:$/.test(link.protocol) || link.children.length) continue;
      const previous = links.get(link.href);
      if (previous && previous.parentElement?.nextElementSibling === link.parentElement) {
        if (previous.textContent === previous.href) previous.textContent = link.textContent;
        if (link.textContent === link.href || link.textContent === previous.textContent) {
          link.parentElement?.remove();
          continue;
        }
      }
      links.set(link.href, link);
      void enhance(link).catch(() => {}); // Preserve the plain link on network errors.
    }
  });
}

async function enhance(link: HTMLAnchorElement) {
  const preview = await json("/community/link-preview?url=" + encodeURIComponent(link.href));
  if (!preview?.title || preview.video || !link.isConnected) return;
  const copy = document.createElement("span");
  for (const [tag, text] of [
    ["strong", preview.title],
    ["span", preview.description],
    ["b", (link.textContent === link.href ? link.hostname : link.textContent) + " ↗"],
  ]) {
    if (!text) continue;
    const part = document.createElement(tag);
    part.dir = "auto";
    part.textContent = text;
    copy.append(part);
  }
  link.replaceChildren(copy);
  link.classList.add("community-preview-card");
  if (/^https:\/\//i.test(preview.image)) {
    const image = new Image();
    image.alt = "";
    image.loading = "lazy";
    image.referrerPolicy = "no-referrer";
    image.onerror = () => image.remove();
    image.src = preview.image;
    link.prepend(image);
  }
}
