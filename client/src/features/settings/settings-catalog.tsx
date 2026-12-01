import { For, Show } from "solid-js";
import { Icon } from "../../shell/unlocked-shell";
import type { Row } from "../../shared/data";

export function SettingsCatalog(p: {
  group: string;
  signed: boolean;
  items: Row[];
  prefs: Row;
  full: boolean;
  disabled: boolean;
  loading: boolean;
  matches: (item: Row) => boolean;
  filtering: boolean;
  view: (full: boolean) => void;
  save: (fields: Row) => void;
}) {
  const audio = p.group === "audio",
    tafsir = p.group === "tafsirs";
  const disabledKey = audio ? "disabledReciters" : "disabledAliases";
  const preferredKey = audio ? "preferredReciter" : "preferredAlias";
  const id = (item: Row): string => (audio ? item.slug : item.alias);
  const name = (item: Row): string =>
    item.reciter_name || item.shortName_en || item.name_en;
  const hidden = (): string[] => p.prefs[disabledKey] || [];
  const preferred = () =>
    p.prefs[preferredKey] || (audio ? "juhani" : "en-khattab");
  const fixed = (key: string) => !audio && !tafsir && key === "en-saheeh-intl";
  let dragged = "";
  function orderedItems(language: string) {
    const items = p.items.filter((item) => !language || item.lang === language);
    const order: string[] =
      (tafsir ? p.prefs.order?.[language] : p.prefs.order) || [];
    const rank = (key: string) =>
      order.includes(key) ? order.indexOf(key) : Infinity;
    return items.sort(
      (a, b) =>
        Number(fixed(id(b))) - Number(fixed(id(a))) ||
        Number(hidden().includes(id(a))) - Number(hidden().includes(id(b))) ||
        rank(id(a)) - rank(id(b)) ||
        (tafsir
          ? (Number(a.death) || Infinity) - (Number(b.death) || Infinity) ||
            String(a.languages || a.lang).localeCompare(
              b.languages || b.lang,
            ) ||
            Number(a.ordinal || 0) - Number(b.ordinal || 0)
          : Number(a.ordinal || 0) - Number(b.ordinal || 0)),
    );
  }
  function toggleItem(key: string) {
    const disabled = new Set(hidden());
    if (disabled.has(key)) disabled.delete(key);
    else disabled.add(key);
    const fields: Row = { [disabledKey]: [...disabled] };
    if (audio) {
      if (disabled.has(preferred())) {
        const first = p.items.find((item) => !disabled.has(id(item)));
        fields.preferredReciter = disabled.has("juhani")
          ? first?.slug || "juhani"
          : "juhani";
      }
    } else {
      const enabledOrder = (language: string) =>
        orderedItems(language)
          .map(id)
          .filter((alias) => !disabled.has(alias) && !fixed(alias));
      fields.order = tafsir
        ? { en: enabledOrder("en"), ar: enabledOrder("ar") }
        : enabledOrder("");
      if (!tafsir && disabled.has(preferred())) fields.preferredAlias = "";
    }
    p.save(fields);
  }
  function list(language: string) {
    const sorted = orderedItems(language);
    const move = (from: string, to: string) => {
      if (!from || from === to || fixed(from) || fixed(to) || p.disabled)
        return;
      const keys = sorted
          .map(id)
          .filter((key) => !hidden().includes(key) && !fixed(key)),
        pos = keys.indexOf(to);
      if (pos < 0 || !keys.includes(from)) return;
      keys.splice(keys.indexOf(from), 1);
      keys.splice(pos, 0, from);
      p.save({ order: tafsir ? { ...p.prefs.order, [language]: keys } : keys });
    };
    return (
      <div
        class="settings-catalog"
        classList={{ "settings-catalog-full": p.full }}
      >
        <For each={sorted.filter(p.matches)}>
          {(item) => {
            const key = id(item),
              label = name(item);
            const tileLabel = audio ? item.label || label : label;
            const death =
              item.death &&
              "d. " +
                item.death +
                (/AH|CE|هـ/i.test(String(item.death))
                  ? ""
                  : tafsir
                    ? " AH"
                    : " CE");
            const metadata = audio
              ? tileLabel
              : [
                  item.name_en !== label && item.name_en,
                  item.author_en || item.author,
                  death,
                  item.published_year && "Pub. " + item.published_year,
                  item.publisher,
                ]
                  .filter(Boolean)
                  .join(", ");
            const href = tafsir
              ? "/quran/tafsir/" + encodeURIComponent(item.slug || key)
              : "/quran/" + encodeURIComponent(key);
            const size = (
              { sm: "Small", md: "Medium", lg: "Large" } as Record<
                string,
                string
              >
            )[item.size];
            const sizeIcon = () => (
              <Show when={tafsir && size}>
                <span
                  class={
                    "hadith-size-indicator hadith-size-indicator-" + item.size
                  }
                  role="img"
                  aria-label={size + " tafsir"}
                  title={size + " tafsir"}
                />
              </Show>
            );

            return (
              <div
                class="settings-catalog-entry"
                classList={{ "ux-card": !p.full }}
                draggable={
                  !audio &&
                  !fixed(key) &&
                  !p.disabled &&
                  !hidden().includes(key)
                }
                onDragStart={() => (dragged = key)}
                onDragEnd={() => (dragged = "")}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  move(dragged, key);
                }}
              >
                <div class="settings-catalog-text">
                  <Show
                    when={p.full}
                    fallback={
                      <strong
                        tabindex={audio ? undefined : 0}
                        title={audio ? label : undefined}
                        data-settings-tooltip={audio ? undefined : metadata}
                      >
                        {tileLabel}
                        {sizeIcon()}
                      </strong>
                    }
                  >
                    <strong>
                      <Show when={!audio} fallback={label}>
                        <a href={href}>
                          {label}
                          {sizeIcon()}
                        </a>
                      </Show>
                    </strong>
                    <small>{metadata}</small>
                  </Show>
                </div>
                <div class="settings-catalog-actions">
                  <Show when={!audio && !fixed(key)}>
                    <button
                      type="button"
                      class="settings-drag-handle"
                      disabled={p.disabled || hidden().includes(key)}
                      aria-label={"Reorder " + label}
                      title="Drag to reorder, or use the up and down arrow keys"
                      onKeyDown={(e) => {
                        if (e.key !== "ArrowUp" && e.key !== "ArrowDown")
                          return;
                        e.preventDefault();
                        const target =
                          sorted[
                            sorted.indexOf(item) +
                              (e.key === "ArrowUp" ? -1 : 1)
                          ];
                        if (target) move(key, id(target));
                      }}
                    >
                      <span aria-hidden="true">⠿</span>
                    </button>
                  </Show>
                  <Show when={!tafsir}>
                    <button
                      type="button"
                      aria-label={"Favorite " + label}
                      aria-pressed={
                        !hidden().includes(key) && preferred() === key
                      }
                      disabled={p.disabled || hidden().includes(key)}
                      onClick={() => p.save({ [preferredKey]: key })}
                    >
                      <Icon
                        name={
                          !hidden().includes(key) && preferred() === key
                            ? "heart-fill"
                            : "heart"
                        }
                      />
                    </button>
                  </Show>
                  <span class="form-check form-switch m-0">
                    <input
                      class="form-check-input"
                      role="switch"
                      type="checkbox"
                      aria-label={"Enable " + label}
                      disabled={p.disabled || fixed(key)}
                      checked={!hidden().includes(key)}
                      onChange={() => toggleItem(key)}
                    />
                  </span>
                </div>
              </div>
            );
          }}
        </For>
      </div>
    );
  }
  return (
    <>
      <div class="ux-panel-header">
        <span>
          {p.signed && !audio && !p.loading
            ? p.items.filter((item) => !hidden().includes(id(item))).length +
              " of " +
              p.items.length +
              (tafsir
                ? " tafsirs enabled on Quran pages."
                : " translations enabled.")
            : (p.signed ? "Choose " : "Sign in to choose ") +
              (audio
                ? "your favorite reciter."
                : "which " +
                  (tafsir ? "tafsirs" : "translations") +
                  " appear on Quran pages.")}
        </span>
        <div class="settings-catalog-actions">
          <button
            class="ux-text-action"
            disabled={p.disabled || !hidden().length}
            onClick={() => p.save({ [disabledKey]: [] })}
          >
            Enable all
          </button>
          <Show when={audio}>
            <div class="ux-view-selector">
              <For each={["Tile", "Full"]}>
                {(mode) => (
                  <button
                    class="ux-view-option"
                    aria-pressed={p.full === (mode === "Full")}
                    onClick={() => p.view(mode === "Full")}
                  >
                    {mode}
                  </button>
                )}
              </For>
            </div>
          </Show>
        </div>
      </div>
      <Show when={!p.loading} fallback={<p role="status">Loading…</p>}>
        <Show when={tafsir} fallback={list("")}>
          <For each={["en", "ar"]}>
            {(lang) => (
              <Show
                when={p.items.some(
                  (item) => item.lang === lang && p.matches(item),
                )}
              >
                <details class="settings-subsection" open={p.filtering}>
                  <summary class="ui-disclosure-summary">
                    {lang === "en" ? "English" : "Arabic"} Tafsirs
                  </summary>
                  {list(lang)}
                </details>
              </Show>
            )}
          </For>
        </Show>
      </Show>
    </>
  );
}
