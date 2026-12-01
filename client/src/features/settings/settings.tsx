import {
  For,
  Show,
  Switch,
  Match,
  createSignal,
  createResource,
  createEffect,
  onMount,
  onCleanup,
} from "solid-js";
import { Title } from "@solidjs/meta";
import { useLocation } from "@solidjs/router";
import { currentUser, signedInUser } from "../account/google-sign-in";
import { auth, json, type Row } from "../../shared/data";
import { Icon } from "../../shell/unlocked-shell";
import { BookHeadingRail } from "../reader/book-heading-rail";
import { BookContentsSearch } from "../reader/book-contents-search";
import { Billing } from "../account/billing";
import { readPreferences, savePreferences } from "./preferences";
import { SettingsCatalog } from "./settings-catalog";
import { SettingsReview } from "./settings-review";
import { SettingsDrive } from "./settings-drive";

const groups = [
  {
    id: "reading",
    title: "Reading & listening",
    icon: "book",
    rows: [
      [
        "script",
        "Quran script",
        "Script used in the reader",
        "quran reading mushaf font typeface",
        "Uthmani Indo-Pak Warsh Al-Ikhlas 112:1",
      ],
      [
        "audio",
        "Reciters",
        "Playback preferences",
        "quran audio recitation playback",
        "favorite reciter enable all tile full",
      ],
      [
        "translations",
        "Translations",
        "Works and display order",
        "quran translations",
        "favorite translation enable all",
      ],
      [
        "tafsirs",
        "Tafsir",
        "Works and display order",
        "quran tafsirs",
        "English Arabic enable all",
      ],
    ],
  },
  {
    id: "memorization",
    title: "Memorization",
    icon: "arrow-repeat",
    rows: [
      [
        "session",
        "Review sessions",
        "Timing and session limits",
        "quran memorization memorize memorise hifz spaced repetition",
        "Target memory goal initial memory strength Mudhakkir interval multiplier lapse recovery speed advanced session limits maximum learning hard good ayat optional time budget order queue",
      ],
    ],
  },
  {
    id: "storage",
    title: "Notebook & storage",
    icon: "journal-text",
    rows: [
      [
        "theme",
        "Note appearance",
        "Default background",
        "community notebook color colour background",
        "Note Paper Calm Focus Sage Quiet",
      ],
      [
        "drive",
        "Google Drive",
        "Connection and sync",
        "backup storage sync",
        "connect import disconnect folder posts articles",
      ],
    ],
  },
  {
    id: "account",
    title: "Account & notifications",
    icon: "person-circle",
    rows: [
      [
        "email",
        "Email preferences",
        "Notifications and subscriptions",
        "mail alerts subscriptions",
        "choose emails manage author subscriptions",
      ],
      [
        "payments",
        "Payments",
        "Points & billing",
        "points billing",
        "auto recharge buy balance threshold package",
      ],
    ],
  },
];
const scripts = [
  ["uthmani", "Uthmani", "قُلْ هُوَ ٱللَّهُ أَحَدٌ"],
  ["indo-pak", "Indo-Pak", "قُلْ هُوَ اللّٰهُ اَحَدٌ ۝١ۚ"],
  ["warsh", "Warsh", "قُلْ هُوَ اَ۬للَّهُ أَحَدٌۖ"],
];
const themes = [
  ["note", "#fff8db", "#634800"],
  ["paper", "#f3f1ec", "#332f2a"],
  ["calm", "#f3dfbd", "#3f3023"],
  ["focus", "#fffdf4", "#211f18"],
  ["sage", "#e8eee5", "#263426"],
  ["quiet", "#505155", "#f1edf0"],
];
const normalize = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
export function Settings() {
  const loc = useLocation();
  let navigation!: HTMLElement;
  const [reviewText, setReviewText] = createSignal("");
  const [advancedText, setAdvancedText] = createSignal("");
  const signed = () => !!signedInUser();
  const [mounted, setMounted] = createSignal(false),
    [prefs, setPrefs] = createSignal<Row>({});
  const [query, setQuery] = createSignal(""),
    [opened, setOpened] = createSignal<string[]>([]),
    [full, setFull] = createSignal(false);
  const [busy, setBusy] = createSignal(false),
    [status, setStatus] = createSignal(""),
    [loaded, setLoaded] = createSignal(false);
  const [filterOverrides, setFilterOverrides] = createSignal<
    Record<string, boolean>
  >({});
  function updateFilter(value: string) {
    setQuery(value);
    setFilterOverrides({});
  }
  const [payment] = createResource(mounted, () =>
    json("/payments/config").catch(() => null),
  );
  const catalogPaths: Record<string, string> = {
    audio: "/proxy/quran-audio/recitations",
    translations: "/reader/quran/settings/translations",
    tafsirs: "/reader/quran/settings/tafsirs",
  };
  const [catalog] = createResource(mounted, async () => {
    const result: Record<string, { items: Row[]; error?: string }> = {};
    await Promise.all(
      Object.entries(catalogPaths).map(async ([key, path]) => {
        try {
          const data = await json(path);
          result[key] = { items: data.recitations || data };
        } catch (e) {
          result[key] = { items: [], error: (e as Error).message };
        }
      }),
    );
    return result;
  });
  async function refresh() {
    setPrefs(await readPreferences());
    setLoaded(true);
  }
  onMount(() => {
    const header = document.querySelector(".unlocked-header");
    const body = navigation.parentElement;
    if (header && body) {
      const measure = () => {
        body.style.setProperty(
          "--settings-header-height",
          header.getBoundingClientRect().height + "px",
        );
        body.style.setProperty(
          "--settings-navigation-height",
          navigation.offsetHeight + "px",
        );
      };
      const observer = new ResizeObserver(measure);
      observer.observe(header);
      observer.observe(navigation);
      measure();
      onCleanup(() => {
        observer.disconnect();
        body.style.removeProperty("--settings-header-height");
        body.style.removeProperty("--settings-navigation-height");
      });
    }
    setFull(localStorage.getItem("islamdb-settings-view") === "full");
    setMounted(true);
    void currentUser().then(refresh).catch((e) => setStatus(e.message));
  });
  createEffect(() => {
    if (loc.hash === "#settings-email-section")
      setOpened((prev) => [...new Set([...prev, "email"])]);
  });
  async function save(group: string, fields: Row) {
    if (busy() || !signed() || !auth() || !loaded()) return;
    const previous = prefs();
    setBusy(true);
    setPrefs({ ...previous, [group]: { ...previous[group], ...fields } });
    setStatus("");
    try {
      setPrefs(await savePreferences(group, fields));
      setStatus("Saved.");
    } catch (e) {
      setPrefs(previous);
      setStatus((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const terms = () => normalize(query()).split(" ").filter(Boolean);
  const matches = (value: string) =>
    terms().every((term) => normalize(value).includes(term));
  const itemText = (r: Row) =>
    [
      r.alias,
      r.shortName_en,
      r.label,
      r.author_en,
      r.publisher,
      r.published_year,
      r.death,
      r.lang,
      r.name_en,
      r.name,
      r.author,
      r.reciter_name,
      r.slug,
      r.language,
    ]
      .filter(Boolean)
      .join(" ");
  const items = (key: string) => catalog()?.[key]?.items || [];
  const heading = (title: string, row: string[]) =>
    [title, row[1], row[3]].join(" ");
  const itemMatch = (title: string, row: string[], item: Row) =>
    matches(heading(title, row) + " " + itemText(item));
  const visible = (title: string, row: string[]) =>
    (row[0] !== "payments" || payment()?.enabled) &&
    (matches(
      heading(title, row) +
        " " +
        row[2] +
        " " +
        row[4] +
        " " +
        (row[0] === "session" ? reviewText() : ""),
    ) ||
      items(row[0]).some((item) => itemMatch(title, row, item)));
  const count = () =>
    groups.reduce(
      (sum, g) => sum + g.rows.filter((row) => visible(g.title, row)).length,
      0,
    );
  const current = (id: string) =>
    loc.hash === "#" + id ||
    (id === "account" && loc.hash === "#settings-email-section");
  const groupVisible = (g: (typeof groups)[number]) =>
    g.rows.some((row) => visible(g.title, row));
  const filterStatus = () =>
    !terms().length
      ? ""
      : count()
        ? count() + " matching setting" + (count() === 1 ? "" : "s")
        : "No matching settings. Try a different search.";
  const search = () => (
    <>
      <BookContentsSearch
        label="Search settings"
        placeholder="Search settings"
        value={query()}
        onChange={updateFilter}
      />
      <p class="ux-rail-status" role="status">
        {filterStatus()}
      </p>
    </>
  );
  function summary(key: string, fallback: string) {
    if (!signed() || !loaded()) return fallback;
    if ((key === "translations" || key === "tafsirs") && items(key).length)
      return (
        items(key).filter(
          (r) => !prefs()[key]?.disabledAliases?.includes(r.alias),
        ).length +
        " of " +
        items(key).length +
        " enabled"
      );
    if (key === "script")
      return scripts.find(
        ([id]) => id === (prefs().quran?.script || "uthmani"),
      )?.[1];
    if (key === "audio")
      return (
        items(key).find(
          (r) => r.slug === (prefs().audio?.preferredReciter || "juhani"),
        )?.reciter_name || fallback
      );
    if (key === "theme")
      return (prefs().notebook?.theme || "note").replace(/^./, (c: string) =>
        c.toUpperCase(),
      );
    if (key === "session")
      return (
        "Up to " +
        (prefs().memorization?.reviewLimit || 10) +
        " ayat per session"
      );
    return fallback;
  }
  const locked = () => !signed() || !loaded() || busy();
  return (
    <>
      <Title>
        {loc.pathname.startsWith("/quran") ? "Quran Settings" : "Settings"}
      </Title>
      <nav
        ref={navigation}
        class="site-section-nav collection-nav settings-navigation"
        aria-label="Settings sections"
      >
        <label class="collection-mobile">
          Category{" "}
          <select
            aria-label="Settings category"
            disabled={!count()}
            onChange={(e) => {
              location.hash = e.currentTarget.value;
            }}
          >
            <option
              value=""
              disabled
              selected={!groups.some((g) => groupVisible(g) && current(g.id))}
            >
              Choose category
            </option>
            <For each={groups}>
              {(g) => (
                <option
                  value={g.id}
                  disabled={!groupVisible(g)}
                  selected={groupVisible(g) && current(g.id)}
                >
                  {g.title}
                </option>
              )}
            </For>
          </select>
        </label>
        <For each={groups}>
          {(g) => (
            <Show when={groupVisible(g)}>
              <a
                href={"#" + g.id}
                classList={{ current: current(g.id) }}
                aria-current={current(g.id) ? "location" : undefined}
              >
                {g.title}
              </a>
            </Show>
          )}
        </For>
      </nav>
      <main class="settings-layout ux-system">
        <header class="ux-page-heading">
          <h1 class="ux-page-title">Settings</h1>
          <p>{signed() ? "Signed in" : "Sign in to view account settings."}</p>
        </header>
        <BookHeadingRail
          class="settings-rail ux-menu-list"
          label="Settings categories"
          asideLabel="Settings categories"
          header={
            <>
              <h2 class="ux-rail-title">Settings categories</h2>
              <div class="ux-rail-filter-slot">{search()}</div>
            </>
          }
        >
          <For each={groups}>
            {(g) => (
              <Show when={groupVisible(g)}>
                <a
                  href={"#" + g.id}
                  aria-current={current(g.id) ? "location" : undefined}
                >
                  <Icon name={g.icon} />
                  {g.title}
                </a>
              </Show>
            )}
          </For>
        </BookHeadingRail>
        <div class="settings-groups">
          <For each={groups}>
            {(g) => (
              <Show when={groupVisible(g)}>
                <section class="settings-group" aria-labelledby={g.id}>
                  <h2 id={g.id} tabindex="-1" class="ux-section-title">
                    {g.title}
                  </h2>
                  <For each={g.rows}>
                    {(row) => {
                      const [key, label, hint] = row;
                      const fieldHit = () =>
                        terms().length > 0 && !matches(heading(g.title, row));
                      const isOpen = () =>
                        filterOverrides()[key] ??
                        (opened().includes(key) || fieldHit());
                      return (
                        <Show when={visible(g.title, row)}>
                          <Show
                            when={key !== "payments"}
                            fallback={
                              <Billing signed={signed()}
                                config={payment()}
                                filtered={fieldHit()}
                              />
                            }
                          >
                            <details
                              id={
                                key === "email"
                                  ? "settings-email-section"
                                  : undefined
                              }
                              class="settings-row ux-disclosure"
                              open={isOpen()}
                            >
                              <summary
                                onClick={(e) => {
                                  e.preventDefault();
                                  if (terms().length) {
                                    setFilterOverrides({
                                      ...filterOverrides(),
                                      [key]: !isOpen(),
                                    });
                                    return;
                                  }
                                  setOpened((prev) =>
                                    prev.includes(key)
                                      ? prev.filter((k) => k !== key)
                                      : [...prev, key],
                                  );
                                }}
                              >
                                <strong>{label}</strong>
                                <span>{summary(key, hint)}</span>
                                <Icon name="chevron-down" />
                              </summary>
                              <Show when={isOpen() || key === "session"}>
                                <div class="settings-fields ux-fields">
                                  <Switch>
                                    <Match when={key === "script"}>
                                      <p>
                                        {signed()
                                          ? "Choose the script used for Quran āyāt and words."
                                          : "Sign in to choose your Quran script."}
                                      </p>
                                      <fieldset disabled={locked()}>
                                        <legend>Al-Ikhlas 112:1</legend>
                                        <div class="settings-script-grid">
                                          <For each={scripts}>
                                            {([id, name, sample]) => (
                                              <label class="settings-script ux-card">
                                                <input
                                                  type="radio"
                                                  name="settings-script"
                                                  aria-label={name}
                                                  checked={
                                                    (prefs().quran?.script ||
                                                      "uthmani") === id
                                                  }
                                                  onChange={() => {
                                                    void save("quran", {
                                                      script: id,
                                                    });
                                                  }}
                                                />
                                                <strong>{name}</strong>
                                                <span
                                                  lang="ar"
                                                  dir="rtl"
                                                  data-script={id}
                                                >
                                                  {sample}
                                                </span>
                                              </label>
                                            )}
                                          </For>
                                        </div>
                                      </fieldset>
                                    </Match>
                                    <Match when={catalogPaths[key]}>
                                      <SettingsCatalog
                                        group={key}
                                        items={items(key)}
                                        prefs={prefs()[key] || {}}
                                        disabled={locked()}
                                        signed={signed()}
                                        full={full()}
                                        loading={catalog.loading}
                                        filtering={fieldHit()}
                                        view={(v) => {
                                          setFull(v);
                                          localStorage.setItem(
                                            "islamdb-settings-view",
                                            v ? "full" : "tile",
                                          );
                                        }}
                                        save={(fields) =>
                                          void save(key, fields)
                                        }
                                        matches={(item) =>
                                          !fieldHit() ||
                                          !items(key).some((r) =>
                                            itemMatch(g.title, row, r),
                                          ) ||
                                          itemMatch(g.title, row, item)
                                        }
                                      />
                                      <Show when={catalog()?.[key]?.error}>
                                        <p role="alert">
                                          {catalog()?.[key]?.error}
                                        </p>
                                      </Show>
                                    </Match>
                                    <Match when={key === "session"}>
                                      <SettingsReview
                                        prefs={prefs().memorization || {}}
                                        disabled={locked()}
                                        save={(fields) =>
                                          void save("memorization", fields)
                                        }
                                        indexText={(all, advanced) => {
                                          setReviewText(all);
                                          setAdvancedText(advanced);
                                        }}
                                        refresh={refresh}
                                        advanced={
                                          terms().length > 0 &&
                                          matches(
                                            heading(g.title, row) +
                                              " " +
                                              advancedText(),
                                          )
                                        }
                                      />
                                    </Match>
                                    <Match when={key === "theme"}>
                                      <p>
                                        {signed()
                                          ? "Choose the background used for all your notes."
                                          : "Sign in to choose a background for your notes."}
                                      </p>
                                      <div
                                        class="settings-themes"
                                        role="group"
                                        aria-label="Default note background"
                                      >
                                        <For each={themes}>
                                          {([name, paper, ink]) => (
                                            <button
                                              style={{
                                                background: paper,
                                                color: ink,
                                              }}
                                              disabled={locked()}
                                              aria-pressed={
                                                (prefs().notebook?.theme ||
                                                  "note") === name
                                              }
                                              onClick={() =>
                                                void save("notebook", {
                                                  theme: name,
                                                })
                                              }
                                            >
                                              {name}
                                            </button>
                                          )}
                                        </For>
                                      </div>
                                    </Match>
                                    <Match when={key === "drive"}>
                                      <SettingsDrive signed={signed()} />
                                    </Match>
                                    <Match when={key === "email"}>
                                      <div class="ux-panel-header">
                                        <span>
                                          Choose which emails you receive and
                                          manage your author subscriptions.
                                        </span>
                                        <a
                                          class="ux-secondary-action"
                                          href={
                                            "/community/email-preferences?from=" +
                                            encodeURIComponent(loc.pathname)
                                          }
                                        >
                                          Email preferences
                                        </a>
                                      </div>
                                    </Match>
                                  </Switch>
                                </div>
                              </Show>
                            </details>
                          </Show>
                        </Show>
                      );
                    }}
                  </For>
                </section>
              </Show>
            )}
          </For>
          <p role="status">{status()}</p>
        </div>
      </main>
    </>
  );
}
