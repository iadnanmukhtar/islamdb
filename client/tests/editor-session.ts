import type { Page } from "@playwright/test";

export async function editMode(page: Page) {
  await page.addInitScript(() => {
    sessionStorage.setItem("sunnah-seen", "1");
    sessionStorage.setItem("islamdb-session", JSON.stringify({ uid: "editor", token: "fixture", admin: true }));
    localStorage.setItem("hadithdb_edit_mode", "1");
  });
  await page.route("**/api/v1/**", route => {
    const headers = route.request().headers();
    delete headers.authorization;
    delete headers["x-islamdb-reader-fresh"];
    return route.continue({ headers });
  });
  await page.route("**/api/v1/login/session", r => r.fulfill({ json: { user: { uid: "editor", admin: true } } }));
  await page.route("**/api/v1/account/admin-link", r => r.fulfill({ json: { href: "/admin" } }));
}
