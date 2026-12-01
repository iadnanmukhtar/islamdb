import { For } from "solid-js";
import { useNavigate } from "@solidjs/router";
import { collections } from "./collections";

export function BookCollectionNav(p: { collection: string }) {
  const go = useNavigate();
  return (
    <nav
      class="site-section-nav collection-nav"
      aria-label="Book collections"
    >
      <label class="collection-mobile">
        Collection
        <select
          aria-label="Book collection"
          onChange={(e) => go("/books?" + e.currentTarget.value)}
        >
          <For each={collections}>
            {([id, label]) => (
              <option value={id} selected={p.collection === id}>
                {label}
              </option>
            )}
          </For>
        </select>
      </label>
      <For each={collections}>
        {([id, label]) => (
          <a
            classList={{ current: id === p.collection }}
            aria-current={id === p.collection ? "page" : undefined}
            href={"/books?" + id}
          >
            {label}
          </a>
        )}
      </For>
    </nav>
  );
}
