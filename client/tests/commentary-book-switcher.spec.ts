import { expect, test } from "@playwright/test";

test.beforeEach(async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
});

for (const width of [390, 1440]) {
  test(`switching Sharḥ keeps the trigger pinned below Headings at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height: 850});
    await page.goto("/sharh/bukhari-ibnhajar/bukhari:1");
    const trigger = page.locator(".commentary-book-switcher summary");
    for (const [alias, title] of [["bukhari-ayni", "ʿUmdat al-Qārī"], ["bukhari-ibnhajar", "Fatḥ al-Bārī"]]) {
      await trigger.click();
      await page.locator(`.book-switch-item[href="/sharh/${alias}/bukhari:1"]`).click();
      await expect(trigger).toContainText(title);
      await expect(page.locator(`[data-passage-url="/sharh/${alias}/bukhari:1"] .sharh-commentary`).first()).toBeVisible();
      await expect.poll(() => trigger.evaluate(el => {
        window.scrollTo({top: 1600, behavior: "instant"});
        const bar = document.querySelector(".reader-section-nav")!.getBoundingClientRect();
        const box = el.getBoundingClientRect();
        return scrollY > 1000 && box.top >= bar.bottom && box.top < bar.bottom + 12 &&
          el.contains(document.elementFromPoint(box.left + 10, box.top + 10));
      })).toBe(true);
    }
  });

  test(`Tafsir search switches either language from the floating picker at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height: 850});
    await page.goto("/quran/tafsir/mokhtasar/quran:2:143");
    const picker = page.locator(".commentary-book-switcher");
    for (const [alias, title] of [["tabari", "Tabari"], ["mokhtasar", "Mokhtasar"]]) {
      await page.evaluate(() => scrollTo({top: 1100, behavior: "instant"}));
      await picker.locator("summary").click();
      await picker.getByRole("searchbox").fill(alias);
      await picker.locator('a[href="/quran/tafsir/' + alias + '/quran:2:143"]').click();
      await expect(picker.locator("summary")).toContainText(title);
      await expect(page).toHaveURL(new RegExp(alias + "/quran:2:143$"));
    }
  });

  test(`floating switcher stays reachable on both reading surfaces at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height:850});
    for (const path of ["/sharh/bukhari-ibnhajar/bukhari:1","/quran/tafsir/jalalayn/quran:2:255"]) {
      await page.goto(path);
      const picker = page.locator(".commentary-book-switcher details");
      const trigger = picker.locator("summary");
      await expect(trigger).toBeVisible();
      await page.evaluate(() => window.scrollTo(0, 1100));
      await expect.poll(() => trigger.evaluate(el => {
        const box = el.getBoundingClientRect();
        return scrollY > 500 && box.bottom < innerHeight && el.contains(document.elementFromPoint(box.x+10,box.y+10));
      })).toBe(true);
      await trigger.focus();
      await trigger.press("Enter");
      await expect(picker.locator("a[aria-current=page]")).toHaveAttribute("href",path);
      const search = picker.getByRole("searchbox");
      await search.fill("no-such-work");
      await expect(picker.getByRole("status")).toBeVisible();
      await picker.getByRole("button",{name:"Clear book search"}).click();
      await expect(search).toBeFocused();
      await search.press("Escape");
      await expect(trigger).toBeFocused();
      await expect(picker).not.toHaveAttribute("open","");
    }
  });
}

test("the single floating Sharḥ switcher follows the active numbered passage", async ({page}) => {
  await page.goto("/sharh/bukhari-ibnhajar/bukhari:1");
  await page.locator(".sharh-commentary").first().scrollIntoViewIfNeeded();
  await page.evaluate(() => scrollTo(0,document.documentElement.scrollHeight));
  const second = page.locator('[data-passage-url$="bukhari:2"]');
  await expect(second).toBeAttached();
  await second.evaluate(el => el.scrollIntoView({block:"start",behavior:"instant"}));
  await expect(page).toHaveURL(/bukhari:2$/);
  const picker = page.locator(".commentary-book-switcher");
  await expect(picker).toHaveCount(1);
  await picker.locator("summary").click();
  await expect(picker.locator(".book-switch-item")).toHaveCount(4);
  await picker.locator('a[href="/sharh/bukhari-ayni/bukhari:2"]').click();
  await expect(page).toHaveURL(/bukhari-ayni\/bukhari:2$/);
  await page.goBack();
  await expect(page).toHaveURL(/bukhari-ibnhajar\/bukhari:2$/);
  await page.goto("/sharh/mukhtar/heading/3271");
  await picker.locator("summary").click();
  await expect(picker.locator("a")).toHaveCount(2);
  await expect(picker.locator('a[href="/sharh/riyad-ibnallan/heading/1700"]')).toBeVisible();
});

test("the Tafsir switcher retains the focused ayah across grouped entries and honors book preferences", async ({page}) => {
  await page.addInitScript(() => localStorage.setItem("islamdb-reader-preferences",JSON.stringify({
    tafsirs:{disabledAliases:["jalalayn","ibn-kathir"]},
  })));
  await page.goto("/quran/tafsir/ibn-kathir/quran:114:2");
  await expect(page).toHaveURL(/114:1-6\?ayah=114%3A2/);
  const picker = page.locator(".commentary-book-switcher");
  await picker.locator("summary").click();
  await expect(picker.locator("a[aria-current]")).toContainText("Ibn Kathir");
  await expect(picker.getByText("Jalalayn",{exact:true})).toHaveCount(0);
  await expect(picker.locator("a").first()).toHaveText("Mokhtasar");
  await picker.getByRole("button",{name:/switch to Arabic-only/}).click();
  await expect(picker.locator("a").first()).toContainText("Abu Hayyan");
  await picker.getByRole("searchbox").fill("الطبري");
  const tabari = picker.locator('a[href="/quran/tafsir/tabari/quran:114:2"]');
  await expect(tabari).toBeVisible();
  await tabari.click();
  await expect(page).toHaveURL(/tafsir\/tabari\//);
  await page.goBack();
  await expect(page).toHaveURL(/ibn-kathir\/quran:114:1-6\?ayah=114%3A2/);
});

test("Tafsir book choices can recover after the catalog fails during entry", async ({page}) => {
  let attempts = 0;
  await page.route("**/api/v1/catalog/tafsir", route => ++attempts === 1
    ? route.fulfill({status:503, json:{error:"Unavailable"}})
    : route.continue());
  await page.goto("/quran:2:255");
  await page.getByLabel("More actions for Quran 2:255",{exact:true}).click();
  await page.getByRole("menuitem",{name:"Tafsir"}).click();
  await page.getByRole("button",{name:"Retry loading tafsir books"}).click();
  const modal = page.getByRole("dialog",{name:"Tafsir of Quran 2:255"});
  await expect(modal.locator(".commentary-book-switcher summary")).toContainText("Mokhtasar");
  await modal.getByRole("link",{name:"Open full page"}).click();
  await expect(page.locator(".tafsir-passage-layout .commentary-book-switcher summary")).toContainText("Mokhtasar");
  expect(attempts).toBeGreaterThanOrEqual(2);
});
