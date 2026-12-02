import { Show, createResource } from "solid-js";
import { useLocation } from "@solidjs/router";
import { HttpHeader, HttpStatusCode } from "@solidjs/start";
import { PageMetadata } from "../../shared/page-metadata";
import { json } from "../../shared/data";
import "./email-preferences.css";

export function EmailUnsubscribe() {
  const loc = useLocation();
  const [state] = createResource(() => loc.pathname, async path => {
    try {
      const data = await json(path);
      return { category: data.category?.toLowerCase() as string | undefined };
    } catch (error) {
      const err = error as Error & { status?: number };
      return { error: err.message, status: err.status || 503 };
    }
  });
  const done = () => new URLSearchParams(loc.search).has("unsubscribed");
  const category = () => state()?.category;
  return <main class="email-preferences ux-system">
    <PageMetadata title="Email preferences" description="Manage email subscriptions." path="/community/email-preferences" robots="noindex,nofollow" />
    <HttpHeader name="Referrer-Policy" value="no-referrer" />
    <HttpHeader name="X-Robots-Tag" value="noindex, nofollow" />
    <h1 class="ux-page-title">Email preferences</h1>
    <Show when={state()}>{data => <section class="ux-inset-card">
      <Show when={!data().error} fallback={<><HttpStatusCode code={data().status || 503} /><p>{data().error}</p></>}>
        <p>{category()
          ? done() ? `You’re unsubscribed from ${category()} emails.` : `Stop receiving ${category()} emails?`
          : done() ? "You have unsubscribed from this author’s emails. You still follow their posts in your feed." : "Stop email updates from this author? You will still follow their posts."}</p>
        <Show when={!done()}><form method="post" action={loc.pathname}>
          <button class="ux-primary-action" type="submit">{category() ? "Unsubscribe" : "Unsubscribe from emails"}</button>
        </form></Show>
      </Show>
      <Show when={category() || done() || data().error}>
        <a href="/community/email-preferences">Subscribe again or manage email preferences</a>
      </Show>
    </section>}</Show>
  </main>;
}
