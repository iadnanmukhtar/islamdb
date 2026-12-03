import { createEffect, createMemo, createSignal, onCleanup, onMount, Show } from "solid-js";
import { useLocation } from "@solidjs/router";
import { currentUser, googleSignIn, promptGoogleSignIn, signInRequested, setSignInRequested, setSignInError, signedInUser, signInError } from "./google-sign-in";
import { AvatarMenu } from "./avatar-menu";

import { DialogHeading } from "../../shared/dialog-heading";

function GoogleSignInDialog() {
  let dialog!: HTMLDialogElement, host!: HTMLDivElement;
  onMount(() => {
    dialog.showModal();
    void googleSignIn().then(id => {
      if (host.isConnected) id.renderButton(host, { type: "standard", theme: "outline", size: "large" });
    }).catch(error => setSignInError(error instanceof Error ? error.message : "Google sign-in could not load."));
  });
  return <dialog class="ui-dialog" aria-labelledby="google-sign-in-heading" ref={dialog} onClose={() => setSignInRequested(false)}>
    <DialogHeading titleId="google-sign-in-heading" onClose={() => dialog.close()}>Sign in with Google</DialogHeading>
    <div class="p-3" ref={host} />
    <Show when={signInError()}><p class="px-3" role="alert">{signInError()}</p></Show>
  </dialog>;
}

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
    <Show when={signInRequested() && !signedInUser()}><GoogleSignInDialog /></Show>
    <Show when={!signInRequested() && signInError()}><span role="alert">{signInError()}</span></Show>
  </>;
}
