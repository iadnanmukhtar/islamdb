import {
  createMemo,
  createResource,
  createSignal,
  onCleanup,
  onMount,
  For,
  Show,
} from "solid-js";
import { HelpPage } from "../../features/help/help-page";
import { loadDrawerNavigation } from "../../features/quran/quran-navigation-data";
import { useReadingCatalog } from "../../features/quran/reading-catalog";
import { riwayat } from "../../../../shared/riwayat";
import type { RiwayahVariant } from "../../../../shared/reading-catalog";
import { json } from "../../shared/data";
import "../../features/help/riwayat.css";

const batchSize = 50;
const readings = riwayat.slice(1);

// Keep both the printed spelling and an expanded spelling for small
// letters, so typing مالك can find مَٰلِكِ without losing ملك searches.
const plain = (word: string) =>
  word
    .normalize("NFD")
    .replace(/[٠-٩۰-۹]/gu, (d) => String(d.charCodeAt(0) & 15))
    .replace(/[\p{M}ـۥۦ]/gu, "")
    .replace(/ٱ/g, "ا");
const searchable = (word: string) => {
  const expanded = word
    .replace(/ىٰ/g, "ى")
    .replace(/ٰ/g, "ا")
    .replace(/ۧ/g, "ي")
    .replace(/ءا/g, "ا");
  return [plain(word), plain(expanded)];
};
export default function RiwayatGuide() {
  const catalog = useReadingCatalog();
  const label = (id: string) => {
    const entry = readings.find(r => r[1] === id)!;
    const row = catalog()?.transmissions[entry[0]];
    return (id.startsWith("duri-") ? row?.name : row?.narrator) ?? entry[2];
  };
  const [index, setIndex] = createSignal<RiwayahVariant[]>([]);
  onMount(async () => {
    setIndex(await json("/reader/quran/riwayat-help"));
  });
  const kinds = createMemo(() =>
    [...new Set(index().map((row) => row.kind))].sort(),
  );
  const [navigation] = createResource(loadDrawerNavigation);
  const [query, search] = createSignal("");
  const [reading, select] = createSignal("");
  const [surah, chapter] = createSignal("");
  const [kind, filter] = createSignal("");
  const [limit, show] = createSignal(batchSize);
  const words = createMemo(() =>
    index().map((row) => [...searchable(row.base), ...searchable(row.variant)]),
  );
  const matches = createMemo(() => {
    const term = plain(query().trim()).replace(/\s*:\s*/g, ":");
    return index().filter(
      (row, i) =>
        (!reading() || row.ids.includes(reading())) &&
        (!kind() || row.kind === kind()) &&
        (!surah() || row.ref.startsWith(surah() + ":")) &&
        (!term ||
          row.ref === term ||
          row.ref.startsWith(term + ":") ||
          words()[i].some((word) => word.includes(term))),
    );
  });
  function observeMore(target: HTMLDivElement) {
    // Check the current position even when rapid scrolling keeps the
    // boundary in view across consecutive batches.
    let frame = 0;
    function check() {
      frame = 0;
      if (
        target.isConnected &&
        target.getBoundingClientRect().top <= window.innerHeight + 400
      ) {
        show((current) => current + batchSize);
      }
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(check);
    }
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    schedule();
    onCleanup(() => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    });
  }

  return (
    <HelpPage guide="riwayat">
      <div class="riwayat-index">
        <p>
          This index excludes pronunciation-only rules. References follow Ḥafṣ.
          A variant opens the first listed reading.
        </p>
        <div class="riwayat-controls" onInput={() => show(batchSize)}>
          <input
            class="form-control"
            type="search"
            aria-label="Word or ayah"
            placeholder="Search a word or ayah"
            onInput={(e) => search(e.currentTarget.value)}
          />
          <select
            class="form-select"
            aria-label="Qiraat"
            onChange={(e) => select(e.currentTarget.value)}
          >
            <option value="">All Qiraat</option>
            <For each={readings}>
              {(r) => <option value={r[1]}>{label(r[1])}</option>}
            </For>
          </select>
          <select
            class="form-select"
            aria-label="Surah"
            onChange={(e) => chapter(e.currentTarget.value)}
          >
            <option value="">All surahs</option>
            <For each={navigation()?.surahs}>
              {(s) => (
                <option value={s.num}>
                  {s.num}. {s.name}
                </option>
              )}
            </For>
          </select>
          <select
            class="form-select"
            aria-label="Change"
            onChange={(e) => filter(e.currentTarget.value)}
          >
            <option value="">All changes</option>
            <For each={kinds()}>{(k) => <option>{k}</option>}</For>
          </select>
        </div>
        <p aria-live="polite">
          <Show when={index().length} fallback="Loading variants…">
            {matches().length.toLocaleString("en")}{" "}
            {matches().length === 1 ? "variant" : "variants"}
          </Show>
        </p>
        <table>
          <thead>
            <tr>
              <th>Ayah & change</th>
              <th>Ḥafṣ</th>
              <th>Variant</th>
              <th>Qiraat</th>
            </tr>
          </thead>
          <tbody>
            <For each={matches().slice(0, limit())}>
              {(row) => {
                const [s, a, w] = row.ref.split(":");
                const ayah = s + ":" + a;
                const link = (id: string) =>
                  "/quran/page/" +
                  row.page +
                  "?riwayah=" +
                  id +
                  "&ayah=" +
                  ayah;
                const ids = () => (reading() ? [reading()] : row.ids);
                const [expanded, toggle] = createSignal(false);
                return (
                  <tr>
                    <td>
                      <strong>{ayah}</strong> · {row.kind}
                      <br />
                      <small>
                        Page {row.page} · Word {w}
                      </small>
                    </td>
                    <td>
                      <a lang="ar" dir="rtl" href={link("hafs")}>
                        {row.kind === "Omission" ? (
                          <mark>{row.base}</mark>
                        ) : (
                          row.base
                        )}
                      </a>
                    </td>
                    <td>
                      <a
                        href={link(ids()[0])}
                        lang={row.variant ? "ar" : "en"}
                        data-riwayah-layer={
                          row.variant
                            ? row.ref === "1:4:1"
                              ? "mim"
                              : "variant"
                            : undefined
                        }
                        dir="auto"
                      >
                        {row.kind === "Addition" ? (
                          <>
                            <mark>{row.variant.split(" ")[0]}</mark>{" "}
                            {row.variant.slice(row.variant.indexOf(" ") + 1)}
                          </>
                        ) : (
                          row.variant || "Omitted"
                        )}
                      </a>
                    </td>
                    <td>
                      <For each={expanded() ? ids() : ids().slice(0, 2)}>
                        {(id, i) => (
                          <>
                            {i() > 0 ? " · " : ""}
                            <a href={link(id)}>{label(id)}</a>
                          </>
                        )}
                      </For>
                      <Show when={ids().length > 2}>
                        {" "}
                        <button
                          type="button"
                          class="btn btn-link p-0"
                          aria-expanded={expanded()}
                          onClick={() => toggle(!expanded())}
                        >
                          {expanded()
                            ? "Less"
                            : "+" + (ids().length - 2) + " more"}
                        </button>
                      </Show>
                    </td>
                  </tr>
                );
              }}
            </For>
          </tbody>
        </table>
        <Show when={limit() < matches().length}>
          <div aria-hidden="true" ref={observeMore} />
        </Show>
      </div>
    </HelpPage>
  );
}
