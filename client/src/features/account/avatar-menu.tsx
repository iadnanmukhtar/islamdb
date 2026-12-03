import avatarIcon from "../../shared/icons/person-circle.svg?url";
import { FormSwitch } from "../../shared/form-switch";
import { createResource, createSignal, For, onMount, Show } from "solid-js";
import { useLocation } from "@solidjs/router";
import { json, type Row } from "../../shared/data";
import { accountEditMode, setAccountEditMode, signOut } from "./google-sign-in";

export function AvatarMenu(p: { user: Row }) {
  const location = useLocation();
  const [failedPhoto, setFailedPhoto] = createSignal("");
  const avatar = () => p.user.photo && p.user.photo !== failedPhoto() && p.user.photo;
  let menuToggle!: HTMLButtonElement;
  const [admin] = createResource(() => p.user.admin === true && p.user.uid, async () =>
    json("/account/admin-link").catch(() => null));
  onMount(() => {
    if (!p.user.admin) setAccountEditMode(false);
  });
  const settingsPath = () => /^\/quran(?:[:/]|$)/.test(location.pathname) ? "/quran/settings" : "/settings";
  const links = () => [
    ["Profile", "person", "/community/mine"],
    ["Notebook", "sticky", "/notebook"],
    ["Bookmarks", "bookmark", "/bookmarks"],
    ["Settings", "gear", settingsPath()],
  ];
  return <div class="dropdown avatar-menu">
    <button ref={menuToggle} class="site-account-trigger avatar-menu-toggle" type="button" aria-label="Profile menu"
      aria-expanded="false" data-bs-toggle="dropdown">
      <Show when={avatar()} fallback={<img src={avatarIcon} width="32" height="32" alt="" />}>
        {photo => <img class="account-avatar" src={photo()} width="32" height="32" alt=""
          referrerpolicy="no-referrer" onError={() => setFailedPhoto(photo())} />}
      </Show>
    </button>
    <ul class="dropdown-menu dropdown-menu-end ux-menu-list avatar-menu-list" aria-label="Profile menu">
      <li class="avatar-menu-identity">
        <small>Signed in as</small>
        <strong dir="auto">{p.user.name || p.user.email || "User"}</strong>
      </li>
      <For each={links()}>{([label, icon, href]) =>
        <li><a class="dropdown-item" href={href} aria-current={location.pathname === href ? "page" : undefined}>
          <i class={"app-menu-icon bi bi-" + icon} aria-hidden="true" />{label}
        </a></li>}
      </For>
      <Show when={admin()?.href}>{href => <>
        <li><a class="dropdown-item avatar-menu-admin" href={href()} rel="nofollow">Admin</a></li>
        <li class="avatar-menu-mode">
          <FormSwitch wrapperClass="d-flex align-items-center gap-2 ps-0 mb-0" leadingLabel="View"
            class="float-none ms-0 mt-0" role="switch"
              aria-label="Edit mode" checked={accountEditMode()} onChange={event => {
                setAccountEditMode(event.currentTarget.checked);
                if(menuToggle.getAttribute("aria-expanded")==="true")menuToggle.click();
              }}>Edit</FormSwitch>
        </li>
      </>}</Show>
      <li class="avatar-menu-signout"><button type="button" class="dropdown-item" onClick={signOut}>
        <i class="app-menu-icon bi bi-box-arrow-right" aria-hidden="true" />Sign out
      </button></li>
    </ul>
  </div>;
}
