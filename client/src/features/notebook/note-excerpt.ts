export function excerpt(markdown: string, html?: string) {
  let text = markdown;
  if (typeof html === "string") {
    const body = new DOMParser().parseFromString(html, "text/html").body;
    body.querySelectorAll("button").forEach((button) => button.remove());
    body
      .querySelectorAll("p,h1,h2,h3,h4,h5,h6,li,blockquote,pre,tr,br")
      .forEach((el) => el.append(" "));
    text = body.textContent;
  }
  text = (text || "").replace(/\s+/g, " ").trim();
  if (text.length > 220) return text.slice(0, 220).trimEnd() + "…";
  return text;
}
