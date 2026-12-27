import { createSignal, onCleanup, onMount, Show } from "solid-js";
import { useLocation } from "@solidjs/router";
import { currentUser, googleSignIn, promptGoogleSignIn, signInRequested, setSignInRequested, setSignInError, signedInUser, signInError } from "./google-sign-in";
import avatarIcon from "../../shared/icons/person-circle.svg?url";
import { AvatarMenu } from "./avatar-menu";

import { DialogHeading } from "../../shared/dialog-heading";

function GoogleSignInDialog() {
  let dialog!: HTMLDialogElement, host!: HTMLDivElement;
  onMount(() => {
    dialog.show();
    void googleSignIn().then(id => {
      if (host.isConnected) id.renderButton(host, { type: "standard", theme: "outline", size: "large" });
    }).catch(error => setSignInError(error instanceof Error ? error.message : "Google sign-in could not load."));
  });
  return <dialog class="ui-dialog google-sign-in-dialog" onKeyDown={event => { if (event.key === "Escape") dialog.close(); }} aria-labelledby="google-sign-in-heading" ref={dialog} onClose={() => setSignInRequested(false)}>
    <DialogHeading titleId="google-sign-in-heading" onClose={() => dialog.close()}>Sign in with Google</DialogHeading>
    <div class="p-3" ref={host} />
    <Show when={signInError()}><p class="px-3" role="alert">{signInError()}</p></Show>
  </dialog>;
}

// Each mounted instance owns a single prompt, including a pending SDK load.
function GoogleOneTap() {
  onMount(() => {
    let disposed = false;
    let identity: typeof google.accounts.id | undefined;
    onCleanup(() => {
      disposed = true;
      identity?.cancel();
    });
    void googleSignIn().then(id => {
      if (disposed) return;
      identity = id;
      id.prompt();
    }).catch(error => {
      if (!disposed) console.warn("Google One Tap could not start.", error);
    });
  });
  return null;
}

export function GoogleHeader(p: { notebook?: boolean }) {
  const location = useLocation();
  const [guest, setGuest] = createSignal(false);
  onMount(() => {
    // The standalone notebook owns its session check and offers explicit sign-in.
    if (p.notebook) return;
    void currentUser().then(user => setGuest(!user)).catch(error => {
      if (error?.status === 401) setGuest(true);
    });
  });
  const [requestedOnPage, setRequestedOnPage] = createSignal<string>();
  const automatic = () => requestedOnPage() !== location.pathname && guest() && !/^\/about\/?$/.test(location.pathname);
  return <>
    <Show when={signedInUser()} fallback={
      <button class="site-account-trigger guest-avatar" type="button" aria-label="Sign in with Google"
        title="Sign in with Google" onClick={() => { setRequestedOnPage(location.pathname); promptGoogleSignIn(); }}>
        <img src={avatarIcon} width="32" height="32" alt="" />
      </button>
    }>{user => <AvatarMenu user={user()} />}</Show>
    <Show when={!signedInUser() && !signInRequested() && automatic()}><GoogleOneTap /></Show>
    <Show when={signInRequested() && !signedInUser()}><GoogleOneTap /><GoogleSignInDialog /></Show>
    <Show when={!signInRequested() && signInError()}><span role="alert">{signInError()}</span></Show>
  </>;
}
