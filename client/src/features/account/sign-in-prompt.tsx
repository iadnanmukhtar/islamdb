import "./sign-in-prompt.css";
import { signedInUser } from "./google-sign-in";
import { createEffect, onCleanup, onMount } from "solid-js";
import { Icon } from "../../shared/icon";
import { SignInButton } from "./sign-in-button";

export function ReaderSignInPrompt(p: { close: () => void; reason?: string }) {
  createEffect(() => { if (signedInUser()) p.close(); });
  onMount(() => {
    const timeout = setTimeout(p.close, 4500);
    onCleanup(() => clearTimeout(timeout));
  });
  return <p role="status" class="account-signin-prompt">
    <strong>Sign-in required</strong>
    Please <SignInButton>sign in</SignInButton> {p.reason || "to use this feature."}
    <button type="button" class="account-signin-dismiss" aria-label="Dismiss" onClick={p.close}><Icon name="x-lg"/></button>
  </p>;
}
