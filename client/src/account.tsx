import { createSignal, onMount, Show } from "solid-js";
import { json, auth } from "./data";
export default function Account() {
  let slot!: HTMLDivElement;
  const [user, setUser] = createSignal(""),
    [error, setError] = createSignal("");
  onMount(async () => {
    try {
      if (auth()) {
        const r = await json("/login/session");
        if (r.user) {
          setUser(r.user.name || r.user.uid);
          return;
        }
        sessionStorage.removeItem("islamdb-session");
      }
      const { googleClientId } = await json("/account/config");
      if (!googleClientId)
        throw Error("Google sign-in is not configured for this host.");
      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.onerror = () => setError("Google sign-in could not load.");
      script.onload = () => {
        const g = (window as any).google.accounts.id;
        g.initialize({
          client_id: googleClientId,
          callback: async ({ credential }: any) => {
            try {
              const csrf = crypto.randomUUID();
              document.cookie =
                "g_csrf_token=" + csrf + "; Path=/; SameSite=Strict";
              const r = await json("/login/google", "POST", {
                credential,
                g_csrf_token: csrf,
              });
              sessionStorage.setItem(
                "islamdb-session",
                JSON.stringify({ uid: r.userId, token: r.token }),
              );
              location.reload();
            } catch (e: any) {
              setError(e.message);
            }
          },
        });
        g.renderButton(slot, { theme: "outline", size: "large" });
      };
      document.head.append(script);
    } catch (e: any) {
      setError(e.message);
    }
  });
  return (
    <section class="narrow">
      <h1>Account</h1>
      <Show when={user()} fallback={<div ref={slot} />}>
        <p>Signed in as {user()}.</p>
        <button
          onClick={() => {
            sessionStorage.removeItem("islamdb-session");
            location.reload();
          }}
        >
          Sign out
        </button>
      </Show>
      <p role="status">{error()}</p>
    </section>
  );
}
