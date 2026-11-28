import welcome from "./public-pages/mudhakkir.html?raw";
import "./public-pages/mudhakkir.css";
import { Title } from "@solidjs/meta";
import {
  createSignal,
  createResource,
  For,
  Show,
  onMount,
  onCleanup,
} from "solid-js";
import { useLocation } from "@solidjs/router";
import { db, load, json, auth, type Row } from "./data";
export default function Memorizer() {
  const [signed, setSigned] = createSignal(false);
  const loc = useLocation(),
    initial = new URLSearchParams(loc.search).get("ref") || "1:1";
  const [ref, setRef] = createSignal(
      /^\d+:\d+$/.test(initial) ? initial : "1:1",
    ),
    [range, setRange] = createSignal(initial),
    [end, setEnd] = createSignal(0),
    [mode, setMode] = createSignal("range"),
    [page, setPage] = createSignal("1"),
    [surah, setSurah] = createSignal("1"),
    [pageRefs, setPageRefs] = createSignal<string[]>([]);
  const [session, setSession] = createSignal(""),
    [token, setToken] = createSignal(""),
    [shown, setShown] = createSignal(0),
    [mistakes, setMistakes] = createSignal(0),
    [status, setStatus] = createSignal(""),
    [busy, setBusy] = createSignal(false),
    [last, setLast] = createSignal<Row>();
  const [verse] = createResource(ref, async (r) => {
    try {
      return (await load("/pages/quran:" + r)).items[0]?.body || "";
    } catch (e: any) {
      setStatus(e.message);
      return "";
    }
  });
  const words = () =>
    String(verse() || "")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
  function select(r: string) {
    setRef(r);
    setShown(0);
    setMistakes(0);
  }
  function step() {
    const [s, a] = ref().split(":").map(Number);
    const more = pageRefs();
    if (more.length) {
      const n = more[more.indexOf(ref()) + 1];
      if (n) select(n);
      else setStatus("Page complete.");
    } else if (a < end()) select(s + ":" + (a + 1));
    else setStatus("Practice complete.");
  }
  async function next(id: string) {
    const r = await json("/memorization/review/sessions/" + id + "/next");
    if (r.complete || !r.ayah) {
      setSession("");
      setStatus("Review complete.");
      return;
    }
    setToken(r.attempt_token || r.ayah.attempt_token);
    select(r.ayah.surah_number + ":" + r.ayah.ayah_number);
  }
  async function start() {
    setStatus("");
    setLast(undefined);
    setPageRefs([]);
    setSession("");
    if (
      mode() === "scheduled" ||
      ((mode() === "surah" || mode() === "page") && auth())
    ) {
      if (!auth()) throw Error("Sign in to start a scheduled review.");
      const r = await json("/memorization/review/sessions", "POST", {
        mode: mode() === "scheduled" ? "regular" : mode(),
        surah_number: +surah(),
        page_number: +page(),
        review_type: "all",
        review_unit: "ayah",
      });
      setSession(r.session.session_id);
      await next(session());
      return;
    }
    if (mode() === "page") {
      const p = await load("/pages/quran/page/" + page());
      const refs = [
        ...new Set<string>(p.words.map((w: Row) => w.surah + ":" + w.ayah)),
      ];
      setPageRefs(refs);
      select(refs[0]);
      return;
    }
    if (mode() === "surah") {
      const p = await load("/pages/quran:" + surah() + ":1");
      setEnd(p.lastAyah);
      select(surah() + ":1");
      return;
    }
    const m = range().match(/^(\d+):(\d+)(?:-(\d+))?$/);
    if (!m || +m[2] > +(m[3] || m[2]))
      throw Error("Enter an ayah or range, such as 2:255-257.");
    await load("/pages/quran:" + m[1] + ":" + (m[3] || m[2]));
    setEnd(+(m[3] || m[2]));
    select(m[1] + ":" + m[2]);
  }
  async function sync() {
    if (!auth()) return;
    for (const entry of await db.reviews
      .where("owner")
      .equals(auth()!.uid)
      .toArray()) {
      if (!entry.pending) continue;
      if (entry.session_id)
        await json(
          "/memorization/ayahs/" + entry.ref.replace(":", "/") + "/reviews",
          "POST",
          entry,
        );
      else await json("/study/practice/" + entry.attempt_token, "PUT", entry);
      await db.reviews.update(entry.attempt_token, { pending: false });
    }
  }
  async function grade(value: string) {
    const entry = {
      owner: auth()?.uid || "device",
      ref: ref(),
      attempt_token: session() ? token() : crypto.randomUUID(),
      session_id: session(),
      grade: value,
      mistake_count: mistakes(),
      pending: !!auth(),
      at: Date.now(),
    };
    await db.reviews.add(entry);
    setLast(entry);
    setStatus("Review saved on this device.");
    if (auth() && navigator.onLine) await sync();
    if (session()) {
      if (navigator.onLine) await next(session());
    } else step();
  }
  async function run(f: () => Promise<void>) {
    if (busy()) return;
    setBusy(true);
    try {
      await f();
    } catch (e: any) {
      setStatus(e.message);
    } finally {
      setBusy(false);
    }
  }
  onMount(() => {
    setSigned(!!auth());
    const resume = async () => {
      await sync();
      if (!auth()) return;
      const r = await json("/memorization/review/sessions/active");
      if (r.session) {
        setSession(r.session.session_id);
        await next(session());
      }
    };
    void run(resume);
    const online = () => void run(resume);
    window.addEventListener("online", online);
    onCleanup(() => window.removeEventListener("online", online));
  });
  return (
    <Show
      when={!new URLSearchParams(loc.search).has("help") && (signed() || ["mode","ref"].some(key=>new URLSearchParams(loc.search).has(key)))}
      fallback={<main><Title>Mudhakkir: Keep your Quran hifz fresh</Title><div innerHTML={welcome}/><a class="entry" href="/quran/review?mode=practice">Practice on this device</a></main>}
    >
      <section class="narrow">
        <h1>Mudhakkir</h1>
        <div class="tools d-flex flex-wrap align-items-center">
          <label>
            Practice
            <select
              value={mode()}
              onChange={(e) => setMode(e.currentTarget.value)}
            >
              <option value="range">Ayah range</option>
              <option value="surah">Surah</option>
              <option value="page">Mushaf page</option>
              <option value="scheduled">Scheduled review</option>
            </select>
          </label>
          <Show when={mode() === "range"}>
            <label>
              Reference
              <input
                value={range()}
                onInput={(e) => setRange(e.currentTarget.value)}
              />
            </label>
          </Show>
          <Show when={mode() === "surah" || mode() === "page"}>
            <label>
              {mode() === "page" ? "Page" : "Surah"}
              <input
                type="number"
                min="1"
                max={mode() === "page" ? 604 : 114}
                value={mode() === "page" ? page() : surah()}
                onInput={(e) =>
                  (mode() === "page" ? setPage : setSurah)(
                    e.currentTarget.value,
                  )
                }
              />
            </label>
          </Show>
          <button disabled={busy()} onClick={() => run(start)}>
            Start practice
          </button>
        </div>
        <article>
          <a href={"/quran:" + ref()}>Quran {ref()}</a>
          <div class="recall arabic" dir="rtl">
            <For each={words()}>
              {(w, i) => (
                <button
                  aria-label={i() < shown() ? w : "Reveal word " + (i() + 1)}
                  onClick={() => setShown(i() + 1)}
                >
                  {i() < shown() ? w : "•••"}
                </button>
              )}
            </For>
          </div>
          <div class="tools d-flex flex-wrap align-items-center">
            <button
              onClick={() =>
                setShown(shown() >= words().length ? 0 : words().length)
              }
            >
              {shown() >= words().length ? "Hide ayah" : "Reveal ayah"}
            </button>
            <button
              onClick={() => setShown(Math.min(words().length, shown() + 1))}
            >
              Reveal word
            </button>
            <button onClick={() => setMistakes(mistakes() + 1)}>
              Mistakes · {mistakes()}
            </button>
          </div>
        </article>
        <h2>Rate your recall</h2>
        <div class="tools d-flex flex-wrap align-items-center">
          <For each={["again", "hard", "good", "easy"]}>
            {(v) => (
              <button
                disabled={
                  busy() ||
                  !verse() ||
                  !!(session() && last()?.attempt_token === token())
                }
                onClick={() => run(() => grade(v))}
              >
                {v}
              </button>
            )}
          </For>
        </div>
        <p role="status">{status()}</p>
        <Show when={last()}>
          {(v) => (
            <small>
              Last review · Quran {v().ref} · {v().grade}
            </small>
          )}
        </Show>
      </section>
    </Show>
  );
}
