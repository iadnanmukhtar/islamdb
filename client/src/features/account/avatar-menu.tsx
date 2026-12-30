import avatarIcon from "../../shared/icons/person-circle.svg?url";
import { FormSwitch } from "../../shared/form-switch";
import { GoogleAccountButton } from "./google-account-button";
import { createEffect, createResource, createSignal, For, onMount, Show } from "solid-js";
import { useLocation } from "@solidjs/router";
import { json, type Row } from "../../shared/data";
import { changingAccount } from "./account-switcher";
import { accounts, switchAccount, signInError, accountEditMode, setAccountEditMode, signOut } from "./google-sign-in";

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
  createEffect(() => {
    if (signInError() && menuToggle.getAttribute("aria-expanded") !== "true") menuToggle.click();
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
        <Show when={p.user.email && p.user.name && p.user.email !== p.user.name}>
          <small dir="auto">{p.user.email}</small>
        </Show>
      </li>
      <For each={accounts()}>{account =>
        <li><button type="button" class="dropdown-item" disabled={changingAccount()} onClick={() => switchAccount(account)}>
          <i class="app-menu-icon bi bi-person-circle" aria-hidden="true" />
          <span class="avatar-menu-account">
            <span dir="auto">{account.name || account.email || "Google account"}</span>
            <Show when={account.name && account.email && account.email !== account.name}><small dir="auto">{account.email}</small></Show>
          </span>
        </button></li>}
      </For>
      <li class="avatar-menu-add">
        <strong>Add another account</strong>
        <GoogleAccountButton />
        <Show when={signInError()}><span role="alert">{signInError()}</span></Show>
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
      <li class="avatar-menu-signout"><button type="button" class="dropdown-item" disabled={changingAccount()} onClick={() => signOut()}>
        <i class="app-menu-icon bi bi-box-arrow-right" aria-hidden="true" />Sign out
      </button></li>
      <Show when={accounts().length > 0}>
        <li><button type="button" class="dropdown-item" disabled={changingAccount()} onClick={() => signOut(true)}>
          <i class="app-menu-icon bi bi-box-arrow-right" aria-hidden="true" />Sign out of all accounts
        </button></li>
      </Show>
    </ul>
  </div>;
}
