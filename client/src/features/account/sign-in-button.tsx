import type { JSX } from "solid-js";
import { promptGoogleSignIn } from "./google-sign-in";

export function SignInButton(p: { children: JSX.Element }) {
  return <button type="button" class="btn btn-link p-0 align-baseline" onClick={promptGoogleSignIn}>{p.children}</button>;
}
