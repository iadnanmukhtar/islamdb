import type { JSX } from "solid-js";
import { PublishingMarkdown } from "../../shared/publishing-markdown";
import { FormSwitch } from "../../shared/form-switch";
import {
  createSignal,
  createResource,
  onMount,
  onCleanup,
  For,
  Show,
} from "solid-js";
import { json, type Row } from "../../shared/data";
import { Avatar, FollowButton, mediaUrl, WallDialog } from "./wall-controls";
import { createPhotoEditor } from "./profile-photo";
import photoFields from "./profile-photo-fields.html?raw";

function EditProfile(p: { author: Row; done: () => void; close: () => void }) {
  let form!: HTMLFormElement, photo: ReturnType<typeof createPhotoEditor>;
  const a = p.author,
    [handle, setHandle] = createSignal(a.handle as string),
    [bio, setBio] = createSignal(a.bio || "");
  const [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal("");
  const [available] = createResource(handle, async (h) => {
    try {
      return await json(
        "/community/profile/handle-availability?handle=" +
          encodeURIComponent(h),
      );
    } catch {
      return { available: false, error: "Unable to check this handle." };
    }
  });
  onMount(() => {
    photo = createPhotoEditor(form);
    photo.reset({
      ...a,
      photo: mediaUrl(a.photo),
      accountPhoto: mediaUrl(a.accountPhoto),
    });
  });
  onCleanup(() => photo?.cancel());
  async function save(e: SubmitEvent) {
    e.preventDefault();
    if (busy() || !available()?.available) return;
    setBusy(true);
    setError("");
    const fields = new FormData(form);
    try {
      await json("/community/profile", "PUT", {
        name: fields.get("name"),
        handle: handle(),
        bio: bio(),
        photo: photo.value(),
        visibility: fields.has("visible") ? "public" : "private",
      });
      p.done();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <WallDialog title="Edit profile" close={p.close} busy={busy()}>
      <form ref={form} onSubmit={save}>
        <div innerHTML={photoFields} />
        <label>
          Community display name
          <input
            class="form-control"
            name="name"
            maxlength={120}
            required
            dir="auto"
            value={a.name}
          />
        </label>
        <small>
          Your custom display name is shown as entered. If it matches your
          Google name, others see only your first name.
        </small>
        <label>
          Handle
          <input
            class="form-control"
            required
            maxlength={40}
            value={handle()}
            readOnly={!/^author-[a-f0-9]{16}$/.test(a.handle)}
            onInput={(e) => setHandle(e.currentTarget.value)}
          />
        </label>
        <small role="status">
          {available.loading
            ? "Checking availability…"
            : available()?.error ||
              (handle() === a.handle
                ? "This is your handle."
                : "Handle available.")}
        </small>
        <label>
          Bio
          <PublishingMarkdown plainText label="Bio" value={bio()} change={setBio} dir="auto" disabled={busy()} />
        </label>
        <small>
          Up to 150 characters, 3 lines, and 5 web links.{" "}
          {Array.from(bio()).length} / 150
        </small>
        <FormSwitch name="visible" checked={a.profile_visibility !== "private"}>Public profile</FormSwitch>
        <small>
          Signed-in readers can view a public profile. Published posts and
          comments remain visible when your profile is private.
        </small>
        <p role="alert">{error()}</p>
        <footer>
          <button type="button" disabled={busy()} onClick={p.close}>
            Cancel
          </button>
          <button
            class="btn btn-primary"
            disabled={busy() || available.loading || !available()?.available}
          >
            {busy() ? "Saving…" : "Save profile"}
          </button>
        </footer>
      </form>
    </WallDialog>
  );
}

function People(p: {
  mode: string;
  account: Row;
  changed: () => void;
  close: () => void;
}) {
  const [rows, setRows] = createSignal<Row[]>([]),
    [more, setMore] = createSignal(true),
    [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal("");
  const followers = p.mode === "Followers";
  async function load() {
    if (busy()) return;
    setBusy(true);
    try {
      const data = await json(
        "/community/me/followers?offset=" + rows().length,
      );
      setRows([...rows(), ...data.items]);
      setMore(data.hasMore);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function update(author: Row, following: boolean) {
    if (busy()) return;
    setBusy(true);
    try {
      await json(
        "/community/authors/" + encodeURIComponent(author.handle) + "/follow",
        "PUT",
        { following },
      );
      await p.changed();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  onMount(() => {
    if (followers) void load();
  });
  return (
    <WallDialog title={p.mode} close={p.close}>
      <For each={followers ? rows() : p.account.subscriptions}>
        {(a) => (
          <div class="community-person">
            <Avatar author={a} />
            <a href={"/community/@" + a.handle}>{a.name}</a>
            <Show when={!followers}>
              <Show when={a.email}>
                <button disabled={busy()} onClick={() => update(a, true)}>
                  Stop emails
                </button>
              </Show>
              <button disabled={busy()} onClick={() => update(a, false)}>
                Unfollow
              </button>
            </Show>
          </div>
        )}
      </For>
      <Show
        when={
          !busy() &&
          !error() &&
          !(followers ? rows() : p.account.subscriptions)?.length
        }
      >
        <p>
          {followers
            ? "No followers yet."
            : "You are not following any authors yet."}
        </p>
      </Show>
      <Show when={followers && more()}>
        <button disabled={busy()} onClick={load}>
          {busy() ? "Loading…" : error() ? "Try again" : "Load more"}
        </button>
      </Show>
      <p role="status">{error()}</p>
    </WallDialog>
  );
}

function ProfileSummary(p: { author: Row; people?: (panel: string) => void; children?: JSX.Element }) {
  const a = () => p.author;
  const followers = () => a().followers + (Number(a().followers) === 1 ? " follower" : " followers");
  return (
    <section class="community-profile-summary" aria-label={p.people ? "My profile" : "Member profile"}>
      <Avatar author={a()} />
      <div>
        <strong dir="auto">{a().name}</strong> <small>@{a().handle}</small>
        <p dir="auto" class="community-bio">
          {(a().bio || "")
            .split(/((?:https?:\/\/|www\.)[^\s<>]+)/gi)
            .map((part: string) =>
              /^(?:https?:\/\/|www\.)/i.test(part) ? (
                <a
                  href={/^www\./i.test(part) ? "https://" + part : part}
                  target="_blank"
                  rel="ugc nofollow noopener noreferrer"
                >
                  {part}
                </a>
              ) : (
                part
              ),
            )}
        </p>
        <small class="community-profile-counts">
          <Show when={p.people} fallback={<>{followers()} · {a().following} following</>}>
            {open => <><button onClick={() => open()("Followers")}>{followers()}</button> · <button onClick={() => open()("Following")}>{a().following} following</button></>}
          </Show>
          {" · "}{a().posts} posts · {a().comments} reflections
        </small>
      </div>
      {p.children}
    </section>
  );
}

export function MemberSummary(p: { author: Row; account?: Row; changed: () => void }) {
  return (
    <ProfileSummary author={p.author}>
      <Show when={p.account?.author && p.account.author.handle !== p.author.handle}>
        <div class="community-profile-actions">
          <FollowButton author={p.author}
            following={p.account?.subscriptions?.some((author: Row) => author.handle === p.author.handle)}
            changed={p.changed} />
        </div>
      </Show>
    </ProfileSummary>
  );
}

export function WallProfile(p: { account: Row; changed: () => void }) {
  const [panel, setPanel] = createSignal(""),
    [status, setStatus] = createSignal("");
  const a = () => p.account.author;
  return (
    <ProfileSummary author={a()} people={setPanel}>
      <button
        class="btn btn-sm btn-outline-secondary"
        onClick={() => setPanel("Edit profile")}
      >
        Edit profile
      </button>
      <Show when={panel() === "Edit profile"}>
        <EditProfile
          author={a()}
          close={() => setPanel("")}
          done={() => {
            setPanel("");
            setStatus("Profile saved.");
            p.changed();
          }}
        />
      </Show>
      <Show when={["Followers", "Following"].includes(panel())}>
        <People
          mode={panel()}
          account={p.account}
          changed={p.changed}
          close={() => setPanel("")}
        />
      </Show>
      <Show when={status()}>
        <p role="status">{status()}</p>
      </Show>
    </ProfileSummary>
  );
}
