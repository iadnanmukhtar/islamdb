import { batch, createSignal, onCleanup, onMount, Show } from "solid-js";
import { useLocation } from "@solidjs/router";
import { currentUser, googleSignIn, promptGoogleSignIn, signInRequested, setSignInRequested, setSignInError, signedInUser, signInError } from "./google-sign-in";
import avatarIcon from "../../shared/icons/person-circle.svg?url";
import { GoogleAccountButton } from "./google-account-button";
import { AvatarMenu } from "./avatar-menu";

import { DialogHeading } from "../../shared/dialog-heading";

function GoogleSignInDialog(p: { onOpen: () => void }) {
  let dialog!: HTMLDialogElement;
  onMount(() => {
    p.onOpen();
    dialog.showModal();
  });
  return <dialog id="google-sign-in-dialog" class="ui-dialog google-sign-in-dialog" aria-label="Sign in with Google"
    ref={dialog} onClose={() => { setSignInRequested(false); setSignInError(""); }}>
    <DialogHeading onClose={() => dialog.close()}>Sign in</DialogHeading>
    <p>Access your notebook, bookmarks and reading progress.</p>
    <GoogleAccountButton />
    <Show when={signInError()}><p role="alert">{signInError()}</p></Show>
  </dialog>;
}

// Each mounted instance owns a single prompt, including a pending SDK load.
function GoogleOneTap(p: { unavailable: () => void }) {
  onMount(() => {
    let disposed = false;
    let identity: typeof google.accounts.id | undefined;
    // A full document navigation can leave without unmounting the header.
    const cancel = () => {
      disposed = true;
      identity?.cancel();
      identity = undefined;
    };
    window.addEventListener("beforeunload", cancel);
    onCleanup(() => {
      window.removeEventListener("beforeunload", cancel);
      cancel();
    });
    void googleSignIn().then(id => {
      if (disposed) return;
      identity = id;
      id.prompt(moment => {
        if (disposed) return;
        if (moment.isNotDisplayed?.()) return p.unavailable();
        if (moment.isSkippedMoment?.()) {
          const reason = moment.getSkippedReason?.();
          if (reason === "issuing_failed") return p.unavailable();
          // A skip can be an explicit cancellation. Never follow it with
          // another prompt. Offer the button on the next deliberate attempt.
          batch(() => {
            setSignInRequested(false);
            p.unavailable();
          });
        } else if (moment.isDismissedMoment?.() && moment.getDismissedReason?.() !== "credential_returned") {
          setSignInRequested(false);
        }
      });
    }).catch(error => {
      if (!disposed) {
        console.warn("Google One Tap could not start.", error);
        p.unavailable();
      }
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
  const [unavailableOnPage, setUnavailableOnPage] = createSignal<string>();
  const markUnavailable = () => setUnavailableOnPage(location.pathname);
  const automatic = () => guest() && !/^\/about\/?$/.test(location.pathname);
  const fallback = () => unavailableOnPage() === location.pathname ||
    signInRequested() === "fallback" || !!signInError();
  return <>
    <Show when={signedInUser()} fallback={
      <button class="site-account-trigger guest-avatar" type="button" aria-label="Sign in with Google"
        title="Sign in with Google" onClick={promptGoogleSignIn}>
        <img src={avatarIcon} width="32" height="32" alt="" />
      </button>
    }>{user => <AvatarMenu user={user()} />}</Show>
    <Show when={!signedInUser() && !fallback() && (automatic() || signInRequested())}>
      <GoogleOneTap unavailable={markUnavailable} />
    </Show>
    <Show when={!signedInUser() && signInRequested() && fallback()}><GoogleSignInDialog onOpen={markUnavailable} /></Show>
    <Show when={!signedInUser() && !signInRequested() && signInError()}><span role="alert">{signInError()}</span></Show>
  </>;
}
