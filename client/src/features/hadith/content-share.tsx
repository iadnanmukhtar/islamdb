import { siteBrand } from "../../shared/site-brand";
import { createSignal, Show } from "solid-js";
import { json, type Row } from "../../shared/data";
import { Icon } from "../../shared/icon";
import { plainShareText } from "./record-share";
import { ShareOptions } from "./share-options";

export function ContentShare(p: { sourceKey: string; body: string }) {
  const [source, setSource] = createSignal<Row>(),
    [status, setStatus] = createSignal("");
  const [loading, setLoading] = createSignal(false);
  let button!: HTMLButtonElement;
  async function open() {
    setLoading(true);
    setStatus("");
    const key = p.sourceKey;
    try {
      const { item } = await json(
        "/content-items/actions?view=metadata&key=" + encodeURIComponent(key),
      );
      if (key === p.sourceKey && button.isConnected) setSource(item);
    } catch {
      setStatus("The share options could not load. Try again.");
    } finally {
      setLoading(false);
    }
  }
  return (
    <>
      <button
        ref={button}
        aria-label="Share this item"
        title="Share this item"
        aria-busy={loading()}
        onClick={() => {
          if (!loading()) void open();
        }}
      >
        <Icon name="share" />
      </button>
      <Show when={status()}>
        <span role="status">{status()}</span>
      </Show>
      <Show when={source()}>
        {(source) => (
          <ShareOptions
            path={source().url}
            title={source().title}
            text={[source().title, plainShareText(p.body), siteBrand(source().url).domain]
              .filter(Boolean)
              .join("\n\n")}
            draft={{
              path: source().url,
              title: source().title,
              description: plainShareText(p.body),
              arabic: "",
              english: "",
            }}
            close={() => {
              setSource(undefined);
              button.focus({ preventScroll: true });
            }}
          />
        )}
      </Show>
    </>
  );
}
