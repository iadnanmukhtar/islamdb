import { BrowserTitle } from "../shared/browser-title";
import { Meta } from "@solidjs/meta";
import { onMount } from "solid-js";
import { useNavigate } from "@solidjs/router";
export default function Offline() {
  const go = useNavigate();
  onMount(() => {
    const url = (window as any).__offlineRoute;
    if (url && url !== "/offline") go(url, { replace: true });
  });
  return (
    <section id="offline-entry">
      <BrowserTitle value="Offline library" />
      <Meta name="robots" content="noindex,nofollow" />
      <h1>Offline library</h1>
      <p>Open a previously visited text or your notebook.</p>
      <a href="/books">Library</a> · <a href="/notebook">Notebook</a>
    </section>
  );
}
