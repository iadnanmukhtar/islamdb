import { createEffect, createMemo, createSignal, onCleanup, onMount, Show } from "solid-js";
import { useLocation } from "@solidjs/router";
import { currentUser, googleSignIn, promptGoogleSignIn, signedInUser, signInError } from "./google-sign-in";
import { AvatarMenu } from "./avatar-menu";

export function GoogleHeader() {
  const location = useLocation();
  const eligible = createMemo(() => !/^\/(?:(?:quran|about)\/?)?$/.test(location.pathname));
  const [guest, setGuest] = createSignal(false);
  onMount(() => {
    void currentUser().then(user => setGuest(!user)).catch(() => {});
  });
  createEffect(() => {
    if (!guest() || !eligible() || signedInUser()) return;
    let active = true;
    let cancel: (() => void) | undefined;
    void googleSignIn().then(id => {
      if (!active) return;
      cancel = () => id.cancel();
      id.prompt();
    }).catch(() => {});
    onCleanup(() => { active = false; cancel?.(); });
  });
  return <>
    <Show when={signedInUser()} fallback={
      <button class="site-account-trigger guest-avatar" type="button" aria-label="Sign in with Google"
        title="Sign in with Google" onClick={promptGoogleSignIn}>
        <i class="bi bi-person" aria-hidden="true" />
      </button>
    }>{user => <AvatarMenu user={user()} />}</Show>
    <Show when={signInError()}><span role="alert">{signInError()}</span></Show>
  </>;
}
