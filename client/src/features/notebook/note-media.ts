import { imageDimensions, mediaId, mediaLimit } from "../../../../shared/notebook-media";
import { notebookResponse, notebookJson } from "./notebook-request";

export async function uploadNoteFile(file: File): Promise<{url: string; image: boolean}> {
  if (file.size > mediaLimit) throw Error("The attachment limit is 20 MiB per file.");
  const params = new URLSearchParams({name: file.name, type: file.type});
  return notebookJson("/notebook/media?" + params, "POST", file);
}

export async function discardNoteUpload(url: string) {
  const id = mediaId(url);
  if (id) await notebookResponse("/notebook/media/" + id, "DELETE");
}

export function attachmentNode(image: boolean, label: string, href: string) {
  if (!image) {
    const link = document.createElement("a");
    link.href = href;
    link.textContent = label;
    return link;
  }
  const img = document.createElement("img");
  img.alt = label;
  const id = mediaId(href);
  if (id) img.dataset.noteImage = id;
  else {
    const url = URL.parse(href, document.baseURI);
    if (url && ["https:", "http:"].includes(url.protocol)) img.src = url.href;
  }
  return img;
}

export function hydrateNoteMedia(root: HTMLElement) {
  const images = new Map<HTMLImageElement, {url?: string}>();
  async function render(img: HTMLImageElement) {
    const entry: {url?: string} = {};
    images.set(img, entry);
    const size = imageDimensions(img.alt);
    if (size.width) {
      img.alt = size.alt;
      img.style.width = size.width;
      if (size.height) img.style.height = size.height.replace(/%$/, "vh");
      img.style.objectFit = "contain";
    }
    const id = img.dataset.noteImage;
    if (!id) return;
    const response = await notebookResponse("/notebook/media/" + encodeURIComponent(id));
    const blob = await response.blob();
    if (images.get(img) !== entry) return;
    entry.url = URL.createObjectURL(blob);
    img.src = entry.url;
  }
  function release(img: HTMLImageElement) {
    const url = images.get(img)?.url;
    if (url) URL.revokeObjectURL(url);
    images.delete(img);
  }
  function refresh() {
    for (const img of images.keys()) if (!root.contains(img)) release(img);
    return Promise.all(Array.from(root.querySelectorAll<HTMLImageElement>("img[data-note-image], img[alt*='|']")).filter(img => !images.has(img)).map(render));
  }
  const observer = new MutationObserver(() => void refresh().catch(() => {}));
  observer.observe(root, {childList:true, subtree:true});
  return {ready: refresh(), destroy() {
    observer.disconnect();
    for (const img of images.keys()) release(img);
  }};
}
