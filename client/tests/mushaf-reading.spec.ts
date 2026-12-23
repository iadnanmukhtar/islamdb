import { expect, test } from "@playwright/test";
import { openMushafPage } from "./page-turn";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
});

test("Reading changes persist on mobile and preserve the previous Hafs script", async ({page}) => {
  await page.setViewportSize({ width: 360, height: 810 });
  await openMushafPage(page, "/quran/page/1");
  const reader = page.getByLabel("Mushaf reading", { exact: true });
  const script = page.getByLabel("Quran script", { exact: true });
  const word = page.locator('.quran-practice-word[data-ayah="1:4"]').first();
  await expect(word).toHaveText("مَٰلِكِ");
  await script.selectOption("body_indopak");
  await reader.selectOption("warsh");
  await expect(word).toHaveText("مَلِكِ");
  await expect(word).toHaveAttribute("data-quran-copy", "مَلِكِ");
  await expect(script).toHaveValue("body_warsh");
  await page.reload();
  await expect(reader).toHaveValue("warsh");
  await expect(word).toHaveText("مَلِكِ");
  await reader.selectOption("hafs");
  await expect(script).toHaveValue("body_indopak");
  await script.selectOption("body");
  await expect(word).toHaveText("مَٰلِكِ");
});

test("Both leaves switch without leaving the current spread", async ({ page }) => {
  await openMushafPage(page, "/quran/page/1?script=uthmani");
  await page.getByLabel("Open full-screen book").first().click();
  const book = page.locator(".quran-mushaf-book");
  const reading = book.getByLabel("Mushaf reading", { exact: true });
  const word = book.locator('.quran-practice-word[data-ayah="1:4"]').first();
  await expect(word).toHaveText("مَٰلِكِ");
  await reading.selectOption("warsh");
  await expect(word).toHaveText("مَلِكِ");
  await expect(word).toHaveCSS("color", "rgb(179, 8, 79)");
  await expect(word).toHaveCSS("font-family", /QuranWarsh/);
  await expect(book.locator('[data-script="warsh"].quran-mushaf-sheet')).toHaveCount(2);
  await expect(page).toHaveURL(/script=warsh/);
  await book.getByLabel("Next spread").click();
  await expect(book.getByText("Pages 3–4")).toBeVisible();
  await reading.selectOption("hafs");
  await expect(book.getByText("Pages 3–4")).toBeVisible();
  await expect(book.locator('[data-script="uthmani"].quran-mushaf-sheet')).toHaveCount(2);
});

test("Incomplete Warsh cannot fall back to Hafs", async ({page}) => {
  await page.route("**/reader/quran/script/warsh?*", r => r.fulfill({ json: {ayahsByRef:{}} }), {times:1});
  await openMushafPage(page, "/quran/page/1");
  await page.getByLabel("Mushaf reading", { exact: true }).selectOption("warsh");
  const sheet = page.locator('[data-mushaf-page="1"]').first();
  await expect(sheet.getByRole("alert")).toContainText("Warsh text unavailable");
  await expect(sheet).not.toContainText("مَٰلِكِ");
  await sheet.getByText("Retry").click();
  await expect(sheet).toContainText("مَلِكِ");
});

test("Warsh text agrees with the stored verses at all exceptional word boundaries", async ({page}) => {
  test.setTimeout(90000);
  for (const ref of ["15:7","27:20","36:22","37:130","40:26","57:24","72:16"]) {
    const api = "/api/v1/reader/quran/";
    const {page:n} = await (await page.request.get(api+"page-for-ref/"+ref.replace(":", "/"))).json();
    const {ayahsByRef} = await (await page.request.get(api+"script/warsh?refs="+ref)).json();
    await openMushafPage(page, "/quran/page/" + n + "?script=warsh");
    const words = page.locator('.quran-practice-word[data-ayah="'+ref+'"]');
    await expect.poll(async () => (await words.allTextContents()).join(" ")).toBe(ayahsByRef[ref]);
  }
});

test("Uthmani readings have independent scripts and verified page boundaries", async ({page}) => {
  await openMushafPage(page, "/quran/page/1?riwayah=qunbul&script=indo-pak");
  const reading = page.getByLabel("Mushaf reading", {exact:true});
  const script = page.getByLabel("Quran script", {exact:true});
  await expect(reading.locator("option")).toHaveCount(20);
  await expect(reading).toHaveValue("qunbul");
  await expect(script).toHaveValue("body");
  await expect(script.locator("option")).toHaveCount(1);
  const variants = page.locator('[data-mushaf-page="1"] [data-riwayah-layer]');
  await expect(variants).toHaveText(["مَلِكِ","ٱلصِّۜرَٰطَ","صِۜرَٰطَ","عَلَيْهِمُۥ","عَلَيْهِمُۥ"]);
  await expect(variants.last()).toHaveAttribute("data-quran-copy", "عَلَيْهِمُۥ");
  await reading.selectOption("warsh");
  await expect(script.locator("option")).toHaveText(["Uthmani","Warsh"]);
  await script.selectOption("body");
  await expect(reading).toHaveValue("warsh");
  await expect(variants).toHaveText(["مَلِكِ"]);
  await reading.selectOption("ruways");
  await expect(variants.last()).toHaveText("عَلَيْهُمْ");
  await page.getByLabel("Open full-screen book").first().click();
  const book = page.locator(".quran-mushaf-book");
  await expect(book.locator('[data-mushaf-page="2"]')).toContainText("يُؤْمِنُونَ");
  await expect(book.locator('[data-mushaf-page="2"] .quran-practice-word')).toHaveCount(36);
  await book.getByLabel("Mushaf reading", {exact:true}).selectOption("hafs");
  await expect(book.locator('[data-mushaf-page="2"] .quran-practice-word').first()).toBeVisible();
});

test("All 20 readings retain the opening page anchors in Uthmani", async ({page}) => {
  await openMushafPage(page, "/quran/page/1");
  const reading = page.getByLabel("Mushaf reading", {exact:true});
  const sheet = page.locator('[data-mushaf-page="1"]').first();
  const counts = {
    hafs:0, shubah:0, qalun:1, warsh:1, bazzi:3, qunbul:5, "duri-abu-amr":1,
    susi:2, hisham:1, "ibn-dhakwan":1, "khalaf-hamzah":5, khallad:4,
    "abu-al-harith":0, "duri-kisai":0, "ibn-wardan":3, "ibn-jammaz":3,
    ruways:4, rawh:2, ishaq:0, idris:0,
  };
  for (const [id, count] of Object.entries(counts)) {
    await reading.selectOption(id);
    if (id === "warsh") await page.getByLabel("Quran script", {exact:true}).selectOption("body");
    await expect(sheet).toHaveAttribute("data-riwayah", id);
    await expect(sheet).toHaveAttribute("data-script", "uthmani");
    await expect(sheet.locator(".quran-practice-word")).toHaveCount(29);
    await expect(sheet.locator("[data-riwayah-layer]")).toHaveCount(count);
  }
});

test("Imported editions switch on page 3 without exposing another reading", async ({page}) => {
  await openMushafPage(page, "/quran/page/3?riwayah=qunbul&script=uthmani");
  const sheet = page.locator('[data-mushaf-page="3"]').first();
  const reading = page.getByLabel("Mushaf reading", {exact:true});
  const script = page.getByLabel("Quran script", {exact:true});
  await expect(sheet.locator(".quran-practice-word").nth(4)).toHaveText("عَلَيْهِمُۥ");
  for (const id of ["shubah","qalun","warsh","bazzi","duri-abu-amr","susi","qunbul"]) {
    await reading.selectOption(id);
    if (id === "warsh") await script.selectOption("body");
    await expect(sheet).toHaveAttribute("data-riwayah", id);
    await expect(sheet.locator(".quran-practice-word")).toHaveCount(127);
    const pronoun = sheet.locator('.quran-practice-word[data-ayah="2:6"]').nth(1);
    await expect(pronoun).toHaveText("ٱلَّذِينَ");
    await expect(pronoun).not.toHaveAttribute("data-riwayah-layer", /.+/);
  }
  await reading.selectOption("idris");
  await expect(sheet.locator(".quran-practice-word")).toHaveCount(127);
  await expect(sheet.locator('[data-ayah="2:10"].quran-practice-word').last()).toHaveText("يَكْذِبُونَ");
  await reading.selectOption("hisham");
  await expect(sheet.locator('[data-ayah="2:10"].quran-practice-word').last()).toHaveText("يُكَذِّبُونَ");
  await openMushafPage(page, "/quran/page/22?riwayah=hisham");
  const next = page.locator('[data-mushaf-page="22"]').first();
  await expect(next.locator('.quran-practice-word[data-ayah="2:142"]').first()).toBeVisible();
  await reading.selectOption("ruways");
  await expect(next.locator('.quran-practice-word[data-ayah="2:142"]').nth(19)).toHaveText("صِۜرَٰطࣲ");
});

test("Added words and late surahs stay anchored in the database editions", async ({page}) => {
  await openMushafPage(page, "/quran/page/203?riwayah=qunbul");
  await expect(page.locator('[data-ayah="9:100"][data-quran-copy="مِن تَحْتِهَا"]')).toHaveCount(1);
  await openMushafPage(page, "/quran/page/604?riwayah=shubah");
  await expect(page.locator('[data-mushaf-page="604"] .quran-practice-word')).toHaveCount(58);
});

test("All twelve additional readings switch on the final spread", async ({page}) => {
  await openMushafPage(page, "/quran/page/604?riwayah=ruways");
  await page.getByLabel("Open full-screen book").first().click();
  const book = page.locator(".quran-mushaf-book");
  const picker = book.getByLabel("Mushaf reading",{exact:true});
  for (const id of ["hisham","ibn-dhakwan","khalaf-hamzah","khallad","abu-al-harith","duri-kisai",
    "ibn-wardan","ibn-jammaz","ruways","rawh","ishaq","idris"]) {
    await picker.selectOption(id);
    const sukun = ["khalaf-hamzah","khallad","ruways","rawh","ishaq","idris"].includes(id);
    await expect(book.locator('.quran-practice-word[data-ayah="112:4"]').nth(3))
      .toHaveText(sukun ? "كُفْؤًا" : "كُفُؤًا");
    await expect(book.locator('.quran-practice-word[data-ayah="111:4"]').nth(1)).toHaveText("حَمَّالَةُ");
  }
});

test("The first juz keeps narration-specific words through page 21", async ({page}) => {
  await openMushafPage(page, "/quran/page/11?riwayah=ibn-wardan&script=uthmani");
  const word = (ayah: string, index: number) =>
    page.locator(`.quran-practice-word[data-ayah="${ayah}"]`).nth(index - 1);
  await expect(word("2:73", 8)).toHaveText("وَيُرِيكُمُۥ");
  await openMushafPage(page, "/quran/page/21?riwayah=hisham&script=uthmani");
  await expect(word("2:140", 4)).toHaveText("إِبْرَٰهَٰمَ");
  await page.getByLabel("Mushaf reading", {exact:true}).selectOption("rawh");
  await expect(word("2:140", 2)).toHaveText("يَقُولُونَ");
  await expect(word("2:140", 4)).not.toHaveAttribute("data-riwayah-layer", /.+/);
});

test("Draft readings retain both leaves inside the Quran and switch at the last draft page", async ({page}) => {
  await openMushafPage(page, "/quran/page/301?riwayah=hisham&script=uthmani");
  await page.getByLabel("Open full-screen book").first().click();
  const book=page.locator(".quran-mushaf-book");
  const picker=book.getByLabel("Mushaf reading",{exact:true});
  await expect(picker.locator("option:checked")).toContainText("Draft");
  await expect(book.locator('.quran-practice-word[data-ayah="18:67"]').nth(4)).toHaveText("مَعِي");
  await expect(book.locator('[data-mushaf-page="302"] .quran-practice-word').first()).toBeVisible();
  await picker.selectOption("ibn-wardan");
  for (const p of [301,302]) {
    const leaf=book.locator(`[data-mushaf-page="${p}"]`);
    await expect(leaf).toHaveAttribute("data-riwayah","ibn-wardan");
    await expect(leaf.locator(".quran-practice-word[data-riwayah-layer]").first()).toBeVisible();
  }
  await openMushafPage(page,"/quran/page/581?riwayah=ruways&script=uthmani");
  await expect(page.locator('.quran-practice-word[data-ayah="77:39"]').nth(4)).toHaveText("فَكِيدُونِي");
});

test("The shared ma prefix appears only once in 13:37, including copied text", async ({page}) => {
  await openMushafPage(page, "/quran/page/254?riwayah=hafs&script=uthmani");
  const reading = page.getByLabel("Mushaf reading",{exact:true});
  const words = page.locator('.quran-practice-word[data-ayah="13:37"]');
  for (const slug of ["hafs","qalun","hisham","ibn-dhakwan"]) {
    await reading.selectOption(slug);
    const expected = slug === "ibn-dhakwan" ? "جٜآءَكَ" : "جَآءَكَ";
    await expect(words.nth(8)).toHaveText("مَا");
    await expect(words.nth(9)).toHaveText(expected);
    await expect(words.nth(9)).toHaveAttribute("data-quran-copy",expected);
  }
});

test("81:24 retains the rasm beneath a small zha and copies the pronounced word", async ({ page }) => {
  await openMushafPage(page, "/quran/page/586?script=uthmani&riwayah=qunbul");
  const reader = page.getByLabel("Mushaf reading", { exact: true }).first();
  const word = page.locator('[data-mushaf-page="586"] .quran-practice-word[data-ayah="81:24"]').nth(4);
  for (const id of ["qunbul", "bazzi", "duri-abu-amr", "susi", "abu-al-harith", "duri-kisai", "ruways"]) {
    await reader.selectOption(id);
    const copy = id === "susi" ? "بِّظَنِينࣲ" : "بِظَنِينࣲ";
    await expect(word).toHaveAttribute("data-quran-copy", copy);
    const printed = word.locator(".riwayah-small-zha");
    await expect(printed).toHaveText(copy.replace("ظَ", "ض"));
    expect(await printed.evaluate(el => getComputedStyle(el, "::after").content)).toContain("ظَ");
  }
  await reader.selectOption("hafs");
  await expect(word).toHaveText("بِضَنِينࣲ");
  await expect(word.locator(".riwayah-small-zha")).toHaveCount(0);
});

test("Native Warsh uses aligned differences on opening and imported pages", async ({page}) => {
  await openMushafPage(page, "/quran/page/1?script=warsh");
  const word = page.locator('[data-mushaf-page="1"] .quran-practice-word[data-ayah="1:4"]').first();
  await expect(word).toHaveText("مَلِكِ");
  await expect(word).toHaveCSS("color", "rgb(179, 8, 79)");
  await expect(word).toHaveCSS("font-family", /QuranWarsh/);
  await expect(word).toHaveAttribute("data-quran-copy", "مَلِكِ");
  await expect(page.locator('[data-mushaf-page="1"] .quran-practice-word[data-ayah="1:4"]').nth(1))
    .not.toHaveAttribute("data-riwayah-layer", /.+/);
  await openMushafPage(page, "/quran/page/3?script=warsh");
  const imported = page.locator('[data-mushaf-page="3"] .quran-practice-word[data-ayah="2:6"]');
  await expect(imported.nth(4)).toHaveCSS("color", "rgb(179, 8, 79)");
  await expect(imported.nth(4)).toHaveCSS("font-family", /QuranWarsh/);
  await expect(imported.nth(1)).not.toHaveAttribute("data-riwayah-layer", /.+/);
});

test("Native Warsh remains readable without comparison data", async ({page}) => {
  const path = "**/reader/quran/riwayah/warsh/3";
  await page.route(path, route => route.fulfill({json:{words:null}}));
  await openMushafPage(page, "/quran/page/3?script=uthmani&riwayah=hafs");
  const response = page.waitForResponse(path);
  await page.getByLabel("Mushaf reading", {exact:true}).first().selectOption("warsh");
  await response;
  const sheet = page.locator('[data-mushaf-page="3"]').first();
  await expect(sheet.locator(".quran-practice-word").first()).toHaveText(/.+/);
  await expect(sheet.locator("[data-riwayah-layer]")).toHaveCount(0);
});
