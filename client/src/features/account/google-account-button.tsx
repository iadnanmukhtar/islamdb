import { createSignal, onCleanup, onMount, Show } from "solid-js";
import { googleSignIn } from "./google-sign-in";

export function GoogleAccountButton() {
  let host!: HTMLDivElement;
  const [failed, setFailed] = createSignal(false);
  let renderedWidth = 0;

  async function render() {
    const width = host.clientWidth;
    if (!width || width === renderedWidth) return;
    setFailed(false);
    try {
      const id = await googleSignIn();
      if (!host.isConnected || host.clientWidth !== width || renderedWidth === width) return;
      host.replaceChildren();
      id.renderButton(host, { type: "standard", theme: "outline", size: "large", text: "continue_with", width });
      renderedWidth = width;
    } catch {
      setFailed(true);
    }
  }

  onMount(() => {
    // A closed profile dropdown has no width. Load Google only when shown.
    const observer = new ResizeObserver(render);
    observer.observe(host);
    onCleanup(() => observer.disconnect());
  });

  return <>
    <div class="google-account-button" ref={host} hidden={failed()} />
    <Show when={failed()}>
      <button type="button" class="btn btn-link p-0" on:click={event => {
        event.stopPropagation();
        setFailed(false);
      }}>Retry Google sign-in</button>
    </Show>
  </>;
}
