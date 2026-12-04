import { expect, test } from "@playwright/test";

for (const path of ["/bukhari:182", "/quran/page/2", "/about", "/notebook"]) {
  test("flush returns to " + path + " with the other URL parameters intact", async ({page}) => {
    let flushed = 0;
    await page.route("**/api/v1/admin/content/flush", async route => {
      expect(route.request().method()).toBe("POST");
      const {tags} = route.request().postDataJSON();
      expect(Array.isArray(tags)).toBe(true);
      if (path === "/bukhari:182") expect(tags.some((tag: string) => tag.startsWith("item:"))).toBe(true);
      if (path === "/quran/page/2") {
        expect(tags.some((tag: string) => tag.startsWith("key:"))).toBe(true);
        expect(tags.some((tag: string) => tag.startsWith("heading:"))).toBe(false);
      }
      flushed++;
      await route.fulfill({json:{flushed:true}});
    });
    await page.goto(path + "?flush&lang=en#reader");
    await expect(page).toHaveURL(url => url.pathname === path && url.search === "?lang=en" && url.hash === "#reader");
    expect(flushed).toBe(1);
  });
}
test("anonymous visits cannot evict the server cache", async ({page}) => {
  await page.goto("/about?flush");
  await expect(page.getByRole("status").filter({hasText:/sign in/i})).toBeVisible();
  await expect(page).toHaveURL(/\?flush$/);
});
