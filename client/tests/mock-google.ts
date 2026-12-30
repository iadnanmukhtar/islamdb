import type { Page } from "@playwright/test";

export async function mockGoogle(page: Page, oneTap: "available" | "unavailable" = "available") {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.route("https://accounts.google.com/gsi/client", route => route.fulfill({
    contentType: "application/javascript",
    body: `window.google = { accounts: { id: {
      initialize(options) {
        window.signIn = options.callback;
        window.googleConfig = options;
        console.count("initialize");
      },
      prompt(callback) {
        window.oneTapReady = true;
        window.notifyGoogle = callback;
        console.count("prompt");
        if (${oneTap === "unavailable"}) callback?.({isNotDisplayed: () => true});
      },
      cancel() { console.count("cancel"); },
      renderButton(host) {
        const button = document.createElement("button");
        button.textContent = "Continue with Google";
        button.onclick = () => window.signIn({credential: "test-credential"});
        host.append(button);
      },
      disableAutoSelect() { sessionStorage.setItem("disabled-auto-select", "yes"); }
    } } };`,
  }));
}
