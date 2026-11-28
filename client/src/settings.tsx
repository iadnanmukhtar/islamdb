import { Billing } from "./billing";
import {
  For,
  Show,
  createResource,
  createEffect,
  createSignal,
  onMount,
} from "solid-js";
import { Title } from "@solidjs/meta";
import { useLocation } from "@solidjs/router";
import { readPreferences, savePreference } from "./preferences";
import { json, type Row } from "./data";

const sections = [
  [
    "Reading & listening",
    [
      ["Quran script", "Script used in the reader"],
      ["Reciters", "Playback preferences"],
      ["Translations", "Works and display order"],
      ["Tafsir", "Works and display order"],
    ],
  ],
  ["Memorization", [["Review sessions", "Timing and session limits"]]],
  [
    "Notebook & storage",
    [
      ["Note appearance", "Default background"],
      ["Google Drive", "Connection and sync"],
    ],
  ],
  [
    "Account & notifications",
    [["Email preferences", "Notifications and subscriptions"]],
  ],
] as const;
export function Settings() {
  const loc = useLocation(),
    [prefs, setPrefs] = createSignal<Row>({}),
    [filter, setFilter] = createSignal(""),
    [opened, setOpened] = createSignal(""),
    [message, setMessage] = createSignal(""),
    [busy, setBusy] = createSignal(false);
  const [options] = createResource(
    () => ["Translations", "Tafsir", "Reciters"].includes(opened()) && opened(),
    async (key) =>
      key === "Reciters"
        ? await json("/reader/quran/reciters")
        : (
            await json(
              "/catalog/" + (key === "Tafsir" ? "tafsir" : "translation"),
            )
          ).books,
  );
  const storage = () => (opened() === "Tafsir" ? "tafsirs" : "translations");
  async function save(group: string, key: string, value: unknown) {
    setBusy(true);
    try {
      setPrefs(await savePreference(group, key, value));
      setMessage("Saved.");
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  onMount(async () => {
    try {
      setPrefs(await readPreferences());
    } catch (e) {
      setMessage((e as Error).message);
    }
  });
  createEffect(() => {
    if (loc.hash === "#settings-email-section") setOpened("Email preferences");
  });
  const match = (group: string, label: string, summary: string) =>
    [group, label, summary]
      .join(" ")
      .toLowerCase()
      .includes(filter().toLowerCase());
  const search = () => (
    <input
      type="search"
      aria-label="Search settings"
      placeholder="Search settings"
      value={filter()}
      onInput={(e) => setFilter(e.currentTarget.value)}
    />
  );
  return (
    <main class="quran-library ux-system settings-page row g-0">
      <Title>
        {loc.pathname.startsWith("/quran") ? "Quran Settings" : "Settings"}
      </Title>
      <section class="col-lg">
        <h1>Settings</h1>
        <div class="catalog-phone-search">{search()}</div>
        <For each={sections}>
          {([group, rows], index) => (
            <Show
              when={rows.some(([name, summary]) => match(group, name, summary))}
            >
              <section id={"settings-group-" + index()}>
                <h2>{group}</h2>
                <For each={rows}>
                  {([name, summary]) => (
                    <Show when={match(group, name, summary)}>
                      <details
                        id={
                          name === "Email preferences"
                            ? "settings-email-section"
                            : undefined
                        }
                        open={opened() === name}
                      >
                        <summary
                          onClick={(e) => {
                            e.preventDefault();
                            setOpened(opened() === name ? "" : name);
                          }}
                        >
                          {name}
                          <small>{summary}</small>
                        </summary>
                        <Show when={opened() === name}>
                          <fieldset disabled={busy()}>
                            {name === "Quran script" ? (
                              <div class="tools d-flex flex-wrap align-items-center">
                                <For
                                  each={[
                                    ["uthmani", "Uthmani"],
                                    ["indo-pak", "Indo-Pak"],
                                    ["warsh", "Warsh"],
                                  ]}
                                >
                                  {([id, label]) => (
                                    <button
                                      aria-pressed={
                                        (prefs().quran?.script || "uthmani") ===
                                        id
                                      }
                                      onClick={() =>
                                        save("quran", "script", id)
                                      }
                                    >
                                      {label}
                                    </button>
                                  )}
                                </For>
                              </div>
                            ) : name === "Reciters" ? (
                              <select
                                aria-label="Preferred reciter"
                                onChange={(e) =>
                                  save(
                                    "audio",
                                    "preferredReciter",
                                    e.currentTarget.value,
                                  )
                                }
                              >
                                <For each={options()}>
                                  {(r) => (
                                    <option
                                      value={r.slug}
                                      selected={
                                        r.slug ===
                                        (prefs().audio?.preferredReciter ||
                                          "juhani")
                                      }
                                    >
                                      {r.reciter_name}
                                    </option>
                                  )}
                                </For>
                              </select>
                            ) : name === "Translations" || name === "Tafsir" ? (
                              <>
                                <Show when={name === "Translations"}>
                                  <label>
                                    Preferred translation{" "}
                                    <select
                                      value={
                                        prefs().translations?.preferredAlias ||
                                        "en-khattab"
                                      }
                                      onChange={(e) =>
                                        void save(
                                          "translations",
                                          "preferredAlias",
                                          e.currentTarget.value,
                                        )
                                      }
                                    >
                                      <For each={options()}>
                                        {(r) => (
                                          <option
                                            selected={
                                              r.alias ===
                                              (prefs().translations
                                                ?.preferredAlias ||
                                                "en-khattab")
                                            }
                                            value={r.alias}
                                          >
                                            {r.name_en}
                                          </option>
                                        )}
                                      </For>
                                    </select>
                                  </label>
                                </Show>
                                <For each={options()}>
                                  {(r) => (
                                    <label class="entry">
                                      <input
                                        type="checkbox"
                                        checked={
                                          !(
                                            prefs()[storage()]
                                              ?.disabledAliases || []
                                          ).includes(r.alias)
                                        }
                                        onChange={(e) => {
                                          const aliases = new Set(
                                            prefs()[storage()]
                                              ?.disabledAliases || [],
                                          );
                                          if (e.currentTarget.checked)
                                            aliases.delete(r.alias);
                                          else aliases.add(r.alias);
                                          void save(
                                            storage(),
                                            "disabledAliases",
                                            [...aliases],
                                          );
                                        }}
                                      />{" "}
                                      {r.name_en}
                                    </label>
                                  )}
                                </For>
                              </>
                            ) : name === "Review sessions" ? (
                              <For
                                each={
                                  [
                                    [
                                      "reviewLimit",
                                      "Session limit",
                                      10,
                                      1,
                                      200,
                                    ],
                                    [
                                      "reviewTimeBudgetMinutes",
                                      "Time budget in minutes",
                                      0,
                                      0,
                                      240,
                                    ],
                                  ] as const
                                }
                              >
                                {([id, label, initial, min, max]) => (
                                  <label>
                                    {label}{" "}
                                    <input
                                      type="number"
                                      min={min}
                                      max={max}
                                      value={
                                        prefs().memorization?.[id] ?? initial
                                      }
                                      onChange={(e) => {
                                        if (e.currentTarget.reportValidity())
                                          void save(
                                            "memorization",
                                            id,
                                            e.currentTarget.valueAsNumber,
                                          );
                                      }}
                                    />
                                  </label>
                                )}
                              </For>
                            ) : name === "Note appearance" ? (
                              <select
                                aria-label="Default background"
                                onChange={(e) =>
                                  save(
                                    "notebook",
                                    "theme",
                                    e.currentTarget.value,
                                  )
                                }
                              >
                                <For
                                  each={[
                                    "note",
                                    "paper",
                                    "calm",
                                    "focus",
                                    "sage",
                                    "quiet",
                                  ]}
                                >
                                  {(t) => (
                                    <option
                                      selected={
                                        t ===
                                        (prefs().notebook?.theme || "note")
                                      }
                                    >
                                      {t}
                                    </option>
                                  )}
                                </For>
                              </select>
                            ) : name === "Google Drive" ? (
                              <a href="/notebook">Open My Notebook</a>
                            ) : (
                              <a
                                href={
                                  "/community/email-preferences?from=" +
                                  encodeURIComponent(loc.pathname)
                                }
                              >
                                Email preferences
                              </a>
                            )}
                          </fieldset>
                        </Show>
                      </details>
                    </Show>
                  )}
                </For>
              </section>
            </Show>
          )}
        </For>
        <Show when={match("Account", "Points", "billing")}>
          <Billing />
        </Show>
        <p role="status">{message()}</p>
      </section>
      <aside class="book-rail col-lg-3">
        <h2>Settings categories</h2>
        {search()}
        <For each={sections}>
          {([name], i) => <a href={"#settings-group-" + i()}>{name}</a>}
        </For>
      </aside>
    </main>
  );
}
