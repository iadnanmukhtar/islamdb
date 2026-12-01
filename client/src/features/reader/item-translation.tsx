import { createSignal, For, Show, onMount } from "solid-js";
import { auth, json, type Row } from "../../shared/data";
import { Markdown } from "../../shared/text";

export function ItemTranslation(p: {
  type: "hadith" | "tafsir";
  id: number | string;
}) {
  const [languages,setLanguages]=createSignal<Row>();
  onMount(async()=>setLanguages(await json("/content-translations/languages").catch(()=>undefined)));
  const options = () => languages()?.languages?.filter((option: Row) => p.type !== "tafsir" || option.code === "en");
  const [open, setOpen] = createSignal(false),
    [language, setLanguage] = createSignal("en"),
    [estimate, setEstimate] = createSignal<Row>(),
    [result, setResult] = createSignal<Row>(),
    [session, setSession] = createSignal(""),
    [requiresPoints, setRequiresPoints] = createSignal(false),
    [message, setMessage] = createSignal(""),
    [busy, setBusy] = createSignal(false);
  const input = () => ({
    itemType: p.type,
    itemId: String(p.id),
    targetLanguage: language(),
    mode: "translate",
  });
  onMount(() => {
    const q = new URLSearchParams(location.search);
    if (
      q.get("translation_item") === String(p.id) &&
      q.get("translation_type") === p.type &&
      (p.type !== "tafsir" || (q.get("translation_lang") || "en") === "en") &&
      q.has("translation_payment")
    ) {
      setLanguage(q.get("translation_lang") || "en");
      setOpen(true);
      if (q.get("translation_payment") === "success")
        setSession(q.get("session_id") || "");
      else setMessage("Checkout cancelled.");
    }
  });
  async function act(action: "estimate" | "translate" | "checkout" | "cancel") {
    if (busy()) return;
    setBusy(true);
    setMessage("");
    try {
      if (!auth()) throw Error("Sign in to request a translation.");
      if (action === "estimate") {
        const data = await json(
          "/content-translations/estimate?" + new URLSearchParams(input()),
        );
        setEstimate(data);
        setRequiresPoints(!session() && data.points > data.balance);
      } else if (action === "checkout") {
        const url = new URL(location.href);
        url.searchParams.set("translation_item", String(p.id));
        url.searchParams.set("translation_type", p.type);
        url.searchParams.set("translation_lang", language());
        const r = await json("/payments/content-translation-checkout", "POST", {
          ...input(),
          returnPath: url.pathname + url.search,
        });
        location.assign(r.url);
      } else if (action === "cancel") {
        await json(
          "/payments/content-translation-checkout/" +
            encodeURIComponent(session()),
          "DELETE",
          input(),
        );
        setSession("");
        setMessage("Checkout cancelled.");
      } else {
        const data = await json("/content-translations", "POST", {
          ...input(),
          checkoutSessionId: session(),
        });
        setResult(data);
        setEstimate(undefined);
        setSession("");
        setMessage("Balance · " + data.balance + " points");
      }
    } catch (e: any) {
      if (e.status === 402) setRequiresPoints(true);
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Show
      when={
        languages()?.enabled &&
        (p.type === "hadith" || (languages()?.features.tafsir && options()?.length > 0))
      }
    >
      <details open={open()} onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary class="ui-disclosure-summary">
          Translate this {p.type === "hadith" ? "hadith" : "passage"}
        </summary>
        <Show when={open()}>
          <fieldset disabled={busy()}>
            <label>
              Language{" "}
              <select
                disabled={!!session()}
                onChange={(e) => {
                  setLanguage(e.currentTarget.value);
                  setEstimate(undefined);
                  setResult(undefined);
                  setRequiresPoints(false);
                }}
              >
                <For each={options()}>
                  {(l) => (
                    <option value={l.code} selected={l.code === language()}>
                      {l.label}
                    </option>
                  )}
                </For>
              </select>
            </label>
            <button onClick={() => void act("estimate")}>
              Estimate translation
            </button>
            <Show when={estimate()}>
              {(e) => (
                <p>
                  {e().points} points · {e().wordCount} words
                </p>
              )}
            </Show>
            <Show when={estimate() && !requiresPoints()}>
              <button onClick={() => void act("translate")}>Translate</button>
            </Show>
            <Show when={requiresPoints()}>
              <button onClick={() => void act("checkout")}>
                Buy points for this translation
              </button>
            </Show>
            <Show when={session()}>
              <button onClick={() => void act("cancel")}>
                Cancel translation checkout
              </button>
            </Show>
            <For each={Object.values(result()?.content || {})}>
              {(value) => <Markdown text={String(value || "")} />}
            </For>
            <p role="status">{message()}</p>
          </fieldset>
        </Show>
      </details>
    </Show>
  );
}
