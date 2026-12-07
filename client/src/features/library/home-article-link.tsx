import { readerApiPath } from "../../shared/reader-api-path";
import { Show } from "solid-js";
import type { Row } from "../../shared/data";

export function HomeArticleLink(p: { article: Row }) {
  const r = p.article;
  return (
    <a class="home-article" href={r.url}>
      <img
        class="home-article-thumbnail"
        width="52"
        height="52"
        loading="lazy"
        src={r.coverUrl?.replace(
          /^\/community\/media\//,
          readerApiPath("/community/media/"),
        )}
        alt=""
      />
      <span class="home-article-copy">
        <span class="home-article-title" dir="auto" title={r.title}>
          {r.title}
        </span>
        <Show when={r.category || r.authorHandle}>
          <span class="home-article-meta">
            <Show when={r.category}>
              <span class="ux-pill">{r.category}</span>
            </Show>
            <Show when={r.authorHandle}>
              <span class="home-article-author">@{r.authorHandle}</span>
            </Show>
          </span>
        </Show>
      </span>
    </a>
  );
}
