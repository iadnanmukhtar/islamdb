import { createSignal } from "solid-js";
import { auth, request, type Row } from "../../shared/data";
import { otherAccounts, saveSession, type SavedAccount, type Session } from "../../shared/session-storage";

export const [changingAccount, setChangingAccount] = createSignal(false);

// Separate documents keep delayed writes and private state with their owner.
// Study normally overrides browser scroll restoration to focus the first ayah.
export function reloadAccountPage() {
  if (!location.hash && document.querySelector(".quran-study-passage .quran-study-hero")) {
    try {
      history.replaceState({ ...history.state, accountStudyY: window.scrollY }, "");
    } catch { /* A history write failure must not block changing accounts. */ }
  }
  location.reload();
}

function credentials(token: string) {
  return { headers: { Authorization: "Bearer " + token }, signal: AbortSignal.timeout(10000) };
}

export async function revokeSession(token: string) {
  await request("/login/logout", "POST", undefined, credentials(token));
}

export async function verifyAccount(account: SavedAccount) {
  try {
    const { data } = await request("/login/session", "GET", undefined, {
      ...credentials(account.token), cache: "no-store",
    });
    if (data.user?.uid === account.uid) return { ...account, admin: data.user.admin === true };
    if (data.user !== null) throw Error("Could not verify this account.");
  } catch (error) {
    if ((error as { status?: number }).status !== 401) throw error;
  }
  return null;
}

export function activateAccount(next: Session, previous: Row | null) {
  const current = auth();
  const others = otherAccounts().filter(account => account.uid !== next.uid);
  if (current && previous?.uid === current.uid && current.uid !== next.uid) {
    others.unshift({ uid: current.uid, token: current.token, name: previous.name || "", email: previous.email || "" });
  }
  saveSession({ uid: next.uid, token: next.token, admin: next.admin === true }, others);
}
