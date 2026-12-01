import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
});

for (const width of [390, 1440]) {
  test("grouped verses, selection and notes at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/quran/1/1");
    const section = page.locator(
      '.quran-study-passage[data-passage-url="/quran/1/1"]',
    );
    await expect(section.locator(".quran-study-group")).toHaveCount(2);
    await expect(section.locator(".quran-study-arabic-verse > a")).toHaveCount(
      8,
    );
    const columns = section.locator(".quran-study-columns").first();
    const arabic = columns.locator("[lang=ar]").first();
    await expect(arabic).toHaveCSS("font-family", /Hafs/);
    const en = await columns.locator(".quran-study-translation").boundingBox();
    const ar = await arabic.boundingBox();
    expect(
      width < 768 ? ar!.y >= en!.y + en!.height : ar!.x > en!.x,
    ).toBeTruthy();
    await section.getByRole("button", { name: "Hide English" }).click();
    await expect(section.locator(".quran-study-translation")).toHaveCount(0);
    await section.getByRole("button", { name: "Show English" }).click();
    await section.getByRole("button", { name: "Select ayat" }).click();
    await section
      .getByRole("button", { name: "Select Quran 1:2", exact: true })
      .click();
    await section
      .getByRole("button", { name: "Select Quran 1:4", exact: true })
      .click();
    await expect(
      section.locator(".quran-study-arabic-verse.quran-study-selected"),
    ).toHaveCount(3);
    await expect(
      section.getByRole("link", { name: "View selected" }),
    ).toHaveAttribute("href", "/quran:1:2-4");
    const note = section.locator(".footnote-ref a").first();
    const marker = await note.getAttribute("id");
    await note.click();
    const back = page
      .locator(".quran-study-endnotes .footnote-backref")
      .first();
    await expect(back).toHaveCSS("display", "inline");
    await expect(back).toHaveAttribute("href", "#" + marker);
    await back.click();
    await expect(note).toBeInViewport();
    await expect(page.locator(".book-switch-summary")).toBeInViewport();
    await page.locator(".book-switch-summary").click();
    const alt = page.locator(".book-switch-item:not([aria-current])").first();
    await alt.click();
    await expect(page.locator(".book-switch-summary")).not.toContainText(
      "Khattab",
    );
    await page.locator(".book-switch-summary").click();
    await page
      .getByRole("link", { name: "Khattab", exact: true })
      .filter({ visible: true })
      .and(page.locator(".book-switch-item"))
      .click();
    await expect(page).toHaveURL(/en-khattab\/1\/1$/);
    await expect(page.locator(".book-switch-summary")).toContainText("Khattab");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  });
}

test("scrolling into the next surah updates the rail and reader modes", async ({
  page,
}) => {
  await page.goto("/quran/en-khattab/1/1");
  const first = page.locator(".quran-study-passage").first();
  await first.locator("footer").scrollIntoViewIfNeeded();
  await page.mouse.wheel(0, 700);
  const next = page.locator('[data-passage-url="/quran/en-khattab/2/1"]');
  await next.waitFor();
  await next.evaluate((el) => el.scrollIntoView());
  await expect(page).toHaveURL(/en-khattab\/2\/1$/);
  await expect(page.locator(".chapter-rail > strong")).toContainText(
    "al-Baqarah",
  );
  await expect(
    page.locator('.site-section-nav a[aria-label="Tafsir"]'),
  ).toHaveAttribute("href", /quran:2:/);
});

test("Ayah Study keeps its citation across the script picker, passage dialogs and close action", async ({
  page,
}) => {
  await page.goto("/quran/en-khattab/quran:2:255");
  const hero = page.locator(".quran-study-hero");
  await expect(hero).toHaveCount(1);
  await expect(hero.getByRole("link", { name: "Next ayah" })).toHaveAttribute(
    "href",
    "/quran/en-khattab/quran:2:256",
  );
  await page.getByLabel("Quran script").selectOption("body_indopak");
  await expect(hero.locator("[data-script=body_indopak]")).toHaveCSS(
    "font-family",
    /QuranIndoPak/,
  );
  await page.getByLabel("Quran script").selectOption("body_warsh");
  await expect(hero.locator("[data-script=body_warsh]")).toHaveCSS(
    "font-family",
    /QuranWarsh/,
  );
  await page
    .getByRole("button", { name: "View translations", exact: true })
    .first()
    .click();
  const dialog = page.locator(".ayah-dialog[open]");
  await expect(dialog).toHaveAccessibleName("Translations of Quran 2:255");
  await dialog.getByRole("button", { name: "Previous ayah" }).click();
  await expect(dialog).toHaveAccessibleName("Translations of Quran 2:254");
  await dialog.getByRole("button", { name: "Tafsir", exact: true }).click();
  await expect(
    dialog.getByRole("link", { name: "Open full page" }),
  ).toHaveAttribute("href", "/quran/tafsir/mokhtasar/quran:2:254");
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await hero.getByRole("link", { name: "Close ayah study" }).click();
  await expect(page).toHaveURL(/en-khattab\/2\/23$/);
  await expect(hero).toHaveCount(0);
});

test("a passage uses its heading identity for likes and reflections", async ({
  page,
}) => {
  await page.addInitScript(() =>
    sessionStorage.setItem(
      "islamdb-session",
      JSON.stringify({ uid: "fixture", token: "fixture" }),
    ),
  );
  await page.route("**/api/v1/user-settings", (route) =>
    route.fulfill({ json: { settings: {} } }),
  );
  let liked = false;
  await page.route("**/api/v1/likes/**", (route) => {
    if (route.request().method() === "POST") {
      expect(new URL(route.request().url()).pathname).toBe(
        "/api/v1/likes/126578",
      );
      expect(route.request().postDataJSON()).toEqual({
        type: "toc",
        action: "like",
      });
      liked = true;
    }
    return route.fulfill({ json: { likes: liked ? 1 : 0, liked } });
  });
  await page.route("**/api/v1/comments/**", (route) =>
    route.fulfill({ json: [] }),
  );
  await page.goto("/quran/1/1");
  const passage = page.locator('[data-passage-url="/quran/1/1"]');
  await passage
    .getByRole("button", { name: "Like this Quran passage" })
    .click();
  await expect.poll(() => liked).toBe(true);
  const fetched = page.waitForRequest((r) =>
    r.url().endsWith("/comments/126578?type=toc"),
  );
  await passage
    .getByRole("button", { name: "View reflections", exact: true })
    .click();
  await fetched;
  await expect(
    passage.locator(".reminder-reflection-disclosure[open]"),
  ).toHaveCount(1);
});

for (const width of [390, 1440]) {
  test(
    "ayah text opens its hero and passage audio takes over the dock at " +
      width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/quran/en-khattab/1/1");
      const passage = page.locator(
        '[data-passage-url="/quran/en-khattab/1/1"]',
      );
      for (const source of [
        ".quran-study-verse-text",
        ".quran-study-arabic-verse > a",
      ]) {
        await passage.locator(source).nth(2).click();
        await expect(page).toHaveURL(/en-khattab\/quran:1:2$/);
        await expect.poll(() => page.locator(".quran-study-hero").evaluate(hero => {
          const controls = document.querySelector(".quran-study-layout .commentary-book-switcher")!;
          return Math.round(hero.getBoundingClientRect().top - controls.getBoundingClientRect().bottom);
        })).toBeCloseTo(8, 0);
        await page
          .locator(".quran-study-hero")
          .getByLabel("Close ayah study")
          .click();
      }
      const tafsir = passage.getByRole("button", {
        name: "View tafsir",
        exact: true,
      });
      await expect(tafsir.locator("i")).toBeVisible();
      if (width === 390) await expect(tafsir.locator("span")).toBeHidden();
      else await expect(tafsir.locator("span")).toBeVisible();

      // Exercise native media events and seeking with a self-contained PCM track.
      const hz = 8000,
        size = hz * 2 * 24,
        wav = Buffer.alloc(44 + size);
      wav.write("RIFF");
      wav.writeUInt32LE(size + 36, 4);
      wav.write("WAVEfmt ", 8);
      wav.writeUInt32LE(16, 16);
      wav.writeUInt16LE(1, 20);
      wav.writeUInt16LE(1, 22);
      wav.writeUInt32LE(hz, 24);
      wav.writeUInt32LE(hz * 2, 28);
      wav.writeUInt16LE(2, 32);
      wav.writeUInt16LE(16, 34);
      wav.write("data", 36);
      wav.writeUInt32LE(size, 40);
      await page.route("**/study-test.wav", (r) =>
        r.fulfill({ body: wav, contentType: "audio/wav" }),
      );
      await page.route("**/quran/api/proxy/quran-audio/passage?*", (r) =>
        r.fulfill({
          json: {
            audio: [1, 2, 3].map((n) => ({
              url: new URL("/study-test.wav", page.url()).href,
              verseKey: "1:" + n,
              startMs: (n - 1) * 8000,
              endMs: n * 8000,
            })),
          },
        }),
      );
      const play = passage.getByRole("button", {
        name: "Play subsection",
        exact: true,
      });
      await expect(play).toHaveCount(2);
      await play.first().click();
      const dock = page.getByRole("navigation", {
        name: "Quran audio controls",
      });
      await dock.getByRole("button", { name: "Pause Quran audio" }).click();
      await expect(
        dock.getByRole("button", { name: "Play Quran audio", exact: true }),
      ).toBeVisible();
      await dock.getByRole("button", { name: "Next Quran verse" }).click();
      await expect(
        dock.getByRole("button", { name: "Previous Quran verse" }),
      ).toBeEnabled();
      await dock.getByLabel("Repeat Quran passage").click();
      await expect(dock.getByLabel("Repeat Quran passage")).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      await dock.getByLabel("Playback speed x1", { exact: true }).click();
      await expect(dock.getByLabel("Playback speed x1.25")).toBeVisible();
      await dock.getByLabel("Stop Quran audio").click();
      await expect(
        page.getByRole("navigation", { name: "Reading controls" }),
      ).toBeVisible();
      await expect(dock).toHaveCount(0);
    },
  );
}

for (const width of [390, 1440]) {
  test(
    "paired highlights, marker actions and translation HTML at " + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/quran/en-bridges/quran:2:4");
      const hero = page.locator(".quran-study-hero");
      await expect(hero.locator(".quran-study-verse-text sup")).toHaveText(
        "sg",
      );
      const english = page
        .locator(".quran-study-translation-verse")
        .filter({ has: page.locator('a[href="/quran/en-bridges/quran:2:4"]') });
      const arabic = page
        .locator(".quran-study-arabic-verse")
        .filter({
          has: page.getByLabel("Ayah actions for Quran 2:4", { exact: true }),
        });
      await expect(english.locator(".quran-study-verse-text sup")).toHaveText(
        "sg",
      );
      await expect(english.locator(":scope > a")).toHaveCSS(
        "text-decoration-line",
        "none",
      );
      await english.hover();
      await expect(arabic).toHaveClass(/ayah-hover-pair/);
      await arabic.locator(":scope > a").hover();
      await expect(english).toHaveClass(/ayah-hover-pair/);
      const caret = arabic.getByLabel("More actions for Quran 2:4", {
        exact: true,
      });
      await caret.click();
      const menu = page.getByRole("menu", { name: "Actions for Quran 2:4" });
      await expect(menu.getByRole("menuitem")).toHaveText([
        "Play",
        "Study",
        "Translations",
        "Tafsir",
        "Note",
      ]);
      await expect(
        menu.getByRole("menuitem", { name: "Translations" }),
      ).toHaveAttribute("href", "/quran/translations/quran:2:4");
      await page.keyboard.press("Escape");
      await expect(menu).toBeHidden();
      await expect(caret).toBeFocused();
      await arabic
        .getByLabel("Ayah actions for Quran 2:4", { exact: true })
        .click();
      await menu.getByRole("menuitem", { name: "Note" }).click();
      await expect(
        page.getByRole("dialog", { name: "Sign-in required" }),
      ).toBeVisible();
      await page.getByRole("button", { name: "Close", exact: true }).click();
      await hero.getByRole("button", { name: "View tafsir" }).click();
      await expect(page.locator(".ayah-dialog[open]")).toHaveAccessibleName(
        "Tafsir of Quran 2:4",
      );
    },
  );
}

test("word meanings and hero dialogs stay on the selected ayah and retain the chosen tafsir",async({page})=>{
  await page.goto("/quran:4:70");
  const hero=page.locator(".quran-study-hero");
  const word=hero.locator(".quran-corpus-word").nth(1);
  await word.focus();
  await expect(page.getByRole("tooltip")).toHaveText("(is) the Bounty");
  await hero.getByLabel("View translations").click();
  const dialog=page.locator(".ayah-dialog:modal");
  await expect(dialog).toHaveAccessibleName("Translations of Quran 4:70");
  await expect(dialog.locator(".ayah-translation-entry").first()).toContainText("Khattab");
  await dialog.getByRole("button",{name:"Tafsir",exact:true}).click();
  await expect(dialog.locator(".book-switch-summary")).toContainText("Mokhtasar");
  await dialog.locator(".book-switch-summary").click();
  await dialog.getByRole("searchbox").fill("Jalalayn");
  await dialog.locator(".book-switch-item").filter({hasText:"Jalalayn"}).click();
  await expect(dialog.getByLabel("Open full page")).toHaveAttribute("href","/quran/tafsir/jalalayn/quran:4:70");
  await dialog.getByLabel("Next ayah",{exact:true}).click();
  await expect(dialog).toHaveAccessibleName("Tafsir of Quran 4:71");
  await expect(dialog.locator(".reader-commentary .prose").first()).toBeVisible();
  await dialog.getByLabel("Close",{exact:true}).click();
  await hero.getByLabel("View tafsir").click();
  await expect(dialog.locator(".book-switch-summary")).toContainText("Jalalayn");
  await dialog.getByLabel("Close",{exact:true}).click();
  await page.getByLabel("More actions for Quran 4:70",{exact:true}).click();
  const menu=page.getByRole("menu",{name:"Actions for Quran 4:70"});
  await expect(menu.getByRole("menuitem",{name:"Tafsir"})).toHaveAttribute("href","/quran/tafsir/jalalayn/quran:4:70");
  expect(await menu.locator(".bi").evaluateAll(items=>items.map(i=>getComputedStyle(i,"::before").backgroundColor))).toEqual([
    "rgb(255, 255, 255)","rgb(255, 255, 255)","rgb(255, 255, 255)","rgb(255, 255, 255)","rgb(204, 154, 6)"
  ]);
});

for (const width of [390, 1440]) {
  test("keyboard ayah turns align the hero at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    const prefix = "/quran/en-khattab/quran:2:";
    await page.goto(prefix + "255");
    for (const [key, ayah] of [["ArrowRight", "256"], ["ArrowLeft", "255"]]) {
      await page.locator(".quran-study-group").first().scrollIntoViewIfNeeded();
      await page.keyboard.press(key);
      await expect(page).toHaveURL(url => url.pathname === prefix + ayah);
      await expect.poll(() => page.locator(".quran-study-hero").evaluate(hero => {
        const controls = document.querySelector(".quran-study-layout .commentary-book-switcher")!;
        return Math.abs(hero.getBoundingClientRect().top - controls.getBoundingClientRect().bottom - 8);
      })).toBeLessThan(2);
    }
  });
}

test("arrow keys turn ayahs inside both study dialogs", async ({ page }) => {
  await page.goto("/quran:4:70");
  const hero = page.locator(".quran-study-hero");
  for (const tab of ["Translations", "Tafsir"]) {
    await hero.getByLabel("View " + tab.toLowerCase()).click();
    const dialog = page.locator(".ayah-dialog:modal");
    await expect(dialog).toHaveAccessibleName(tab + " of Quran 4:70");
    if (tab === "Tafsir") {
      await dialog.locator(".book-switch-summary").click();
      const filter = dialog.getByRole("searchbox");
      await filter.fill("Jalalayn");
      await filter.press("ArrowLeft");
      await expect(dialog).toHaveAccessibleName("Tafsir of Quran 4:70");
      await dialog.locator(".book-switch-item").filter({hasText:"Jalalayn"}).click();
    }
    await page.keyboard.press("ArrowRight");
    await expect(dialog).toHaveAccessibleName(tab + " of Quran 4:71");
    await expect(dialog.getByLabel("Open full page")).toHaveAttribute("href",
      tab === "Tafsir" ? "/quran/tafsir/jalalayn/quran:4:71" : "/quran/translations/quran:4:71");
    await page.keyboard.press("ArrowLeft");
    await expect(dialog).toHaveAccessibleName(tab + " of Quran 4:70");
    await expect(page).toHaveURL(/\/quran:4:70$/);
    await dialog.getByLabel("Close", {exact:true}).click();
  }
});

test("Similar ayat loads inside the disclosure and links to the matching ayah", async ({ page }) => {
  await page.goto("/quran/en-khattab/quran:1:2");
  const details = page.locator(".ayah-disclosures details").filter({hasText:"Similar ayat"});
  const summary = details.locator("summary");
  await summary.scrollIntoViewIfNeeded();
  let release!: () => void;
  const gate = new Promise<void>(resolve => {release = resolve;});
  await page.route("**/ayah-study/1/2/similar?*", async route => {
    await gate;
    await route.continue();
  });
  await summary.click();
  try {
    await expect(details.getByRole("status")).toContainText("Loading");
    await expect(summary).toBeInViewport();
  } finally {
    release();
  }
  const match = details.getByRole("link", {name:"Quran 37:182",exact:true});
  await expect(match).toBeVisible();
  await summary.click();
  await expect(match).toBeHidden();
  await summary.click();
  await match.click();
  await expect(page).toHaveURL(/en-khattab\/quran:37:182$/);
  await expect(page.locator(".quran-study-hero")).toBeInViewport();
});

for (const width of [390, 1440]) {
  test("marker Study, Translations and Tafsir open the clicked ayah in place at " + width, async ({page}) => {
    await page.setViewportSize({width,height:800});
    const passage="/quran/en-bridges/1/1";
    await page.goto(passage);
    for (const [action,view,ref] of [["Study","Translations","1:3"],["Translations","Translations","1:4"],["Tafsir","Tafsir","1:5"]]) {
      const marker=page.getByRole("button",{name:"More actions for Quran "+ref,exact:true});
      await marker.click();
      await page.getByRole("menuitem",{name:action,exact:true}).click();
      const dialog=page.locator(".ayah-dialog:modal");
      await expect(dialog).toHaveAccessibleName(view+" of Quran "+ref);
      await expect(page.getByRole("menu",{name:"Actions for Quran "+ref})).toBeHidden();
      await expect(page).toHaveURL(url=>url.pathname===passage);
      await page.keyboard.press("ArrowRight");
      await expect(dialog).toHaveAccessibleName(view+" of Quran 1:"+(Number(ref.slice(2))+1));
      await dialog.getByRole("button",{name:"Close",exact:true}).click();
      await expect(marker).toBeFocused();
    }
  });
}

for (const width of [390, 1200]) {
  test("related ayat and phrase matches at 6:29 on " + width, async ({page}) => {
    await page.setViewportSize({width, height: 844});
    await page.goto("/quran:6:29");
    const disclosures = page.locator(".quran-study-hero .ayah-disclosures");
    await disclosures.getByText("Similar ayat", {exact:true}).click();
    const similar = disclosures.locator(".quran-related-ayah").first();
    await expect(similar).toContainText("Match: 8 words · Coverage: 80% · Similarity: 85%");
    await expect(similar).toContainText("There is nothing beyond our worldly life.");
    await disclosures.getByText("Similar phrases", {exact:false}).first().click();
    const phrase = disclosures.locator(".quran-related-phrase");
    await expect(phrase).toContainText("Repeated 9 times in 9 ayat across 9 surahs.");
    const first = phrase.getByRole("link", {name:"Quran 23:37"});
    await expect(first).toBeHidden();
    await phrase.locator("summary").click();
    await expect(phrase.getByRole("link")).toHaveCount(8);
    await expect(first).toBeVisible();
    await expect(first).toHaveAttribute("href", "/quran:23:37");
    await expect(phrase.locator(".quran-related-ayah").first()).toContainText("۝٣٧");
    await phrase.locator("summary").click();
    await expect(first).toBeHidden();
  });
}
