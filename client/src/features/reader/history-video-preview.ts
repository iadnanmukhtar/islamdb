import type MarkdownIt from "markdown-it";

type Parser = InstanceType<typeof MarkdownIt>;

type Video = { key: string; source: string; thumbnail?: string };

function identifyVideo(href: string): Video | undefined {
  if (!/^https?:\/\//i.test(href)) return;
  let url: URL;
  try { url = new URL(href); } catch { return; }
  if (url.username || url.password || (url.port && !["80", "443"].includes(url.port))) return;
  let id: string | null | undefined;
  if (url.hostname === "youtu.be") id = url.pathname.slice(1).split("/")[0];
  else if (["youtube.com", "www.youtube.com", "m.youtube.com"].includes(url.hostname)) {
    id = url.pathname === "/watch" ? url.searchParams.get("v") : url.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)/)?.[1];
  }
  if (id && /^[\w-]{11}$/.test(id)) {
    return { key: "youtube:" + id, source: "YouTube", thumbnail: "https://i.ytimg.com/vi/" + id + "/hqdefault.jpg" };
  }
  if (["vimeo.com", "www.vimeo.com", "player.vimeo.com"].includes(url.hostname)) {
    const vimeoId = url.pathname.match(/(?:^\/|\/video\/)(\d+)(?:\/|$)/)?.[1];
    if (vimeoId) return { key: "vimeo:" + vimeoId, source: "Vimeo" };
  }
  if (url.protocol === "https:" && /\.(mp4|webm|ogv)$/i.test(url.pathname)) {
    url.hash = "";
    return { key: url.href, source: "Video" };
  }
}

export function installHistoryVideoPreview(md: Parser) {
  md.core.ruler.push("history-video-preview", state => {
    if (!state.env?.history && !state.env?.videoPreviews) return;
    const videos = new Map<string, Video & { href: string; title: string; description: string }>();
    const add = (href: string, label = "", description = "") => {
      const video = identifyVideo(href);
      if (!video || videos.has(video.key)) return;
      const title = label && label !== href ? label : "Watch video on " + new URL(href).hostname;
      videos.set(video.key, { ...video, href, title, description: description === title ? "" : description });
    };
    const text = (content: string) => Object.assign(new state.Token("text", "", 0), { content });
    for (const token of state.tokens) {
      if (token.type === "footnote_block_open" && !state.env?.history) break;
      if (token.type !== "inline") continue;
      const children = token.children || [];
      const linked = [];
      for (let i = 0; i < children.length; i++) {
        const child = children[i];
        if (child.type === "link_open") {
          let label = "";
          const start = i;
          while (++i < children.length && children[i].type !== "link_close") {
            if (["text", "code_inline", "image"].includes(children[i].type)) label += children[i].content;
          }
          linked.push(...children.slice(start, i + 1));
          add(String(child.attrGet("href") || ""), label.trim(), String(child.attrGet("title") || ""));
        } else if (child.type === "text") {
          // Some citations are written as plain URLs, including timestamped links in notes.
          let cursor = 0;
          for (const match of md.linkify.match(child.content) || []) {
            if (!identifyVideo(match.url)) continue;
            if (match.index > cursor) linked.push(text(child.content.slice(cursor, match.index)));
            const open = new state.Token("link_open", "a", 1);
            open.attrSet("href", match.url);
            linked.push(open, text(match.raw), new state.Token("link_close", "a", -1));
            add(match.url);
            cursor = match.lastIndex;
          }
          if (!cursor) linked.push(child);
          else if (cursor < child.content.length) linked.push(text(child.content.slice(cursor)));
        } else linked.push(child);
      }
      token.children = linked;
    }
    if (!videos.size) return;
    const previews = new state.Token("history_video_previews", "aside", 0);
    const esc = md.utils.escapeHtml;
    previews.content = '<aside class="markdown-video-previews" aria-label="Videos">' +
      Array.from(videos.values(), video =>
        '<a class="markdown-video-preview" target="_blank" rel="noopener noreferrer" href="' + esc(video.href) + '">' +
        '<span class="markdown-video-thumbnail">' +
        (video.thumbnail ? '<img loading="lazy" width="480" height="360" alt="" src="' + esc(video.thumbnail) + '">' :
          '<span class="markdown-video-play" aria-hidden="true"><i class="bi bi-play"></i></span>') + '</span>' +
        '<span class="markdown-video-copy"><strong dir="auto">' + esc(video.title) + '</strong>' +
        (video.description ? '<span class="markdown-video-description" dir="auto">' + esc(video.description) + '</span>' : '') +
        '<small>' + video.source + ' · Watch video</small></span></a>'
      ).join("") + '</aside>';
    const notes = state.tokens.findIndex(t => t.type === "footnote_block_open");
    state.tokens.splice(notes < 0 ? state.tokens.length : notes, 0, previews);
  });
  md.renderer.rules.history_video_previews = (tokens, i) => tokens[i].content;
}
