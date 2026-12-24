import { riwayat } from "../../shared/riwayat";
import { expect, test, type Locator } from "@playwright/test";
import { openMushafPage } from "./page-turn";

async function chooseReading(trigger: Locator, id: string) {
  await trigger.click();
  const panel = trigger.locator("..").locator(".reading-picker");
  await expect(panel).toHaveAccessibleName("Choose Qiraat");
  await panel.getByRole("searchbox", { name: "Filter Qiraat" }).fill(riwayat.find(r => r[1] === id)![2]);
  const narrator = panel.locator(`[data-narrator="${id}"]`);
  await expect(narrator).not.toContainText("Draft");
  await narrator.click();
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
});

test("Reading changes persist on mobile and preserve the previous Hafs script", async ({page}) => {
  await page.setViewportSize({ width: 360, height: 810 });
  await openMushafPage(page, "/quran/page/1");
  const reader = page.getByLabel("Mushaf Qiraat", { exact: true });
  const script = page.getByLabel("Quran script", { exact: true });
  const word = page.locator('.quran-practice-word[data-ayah="1:4"]').first();
  await expect(word).toHaveText("مَٰلِكِ");
  await script.selectOption("body_indopak");
  await chooseReading(reader, "warsh");
  await expect(word).toHaveText("مَلِكِ");
  await expect(word).toHaveAttribute("data-quran-copy", "مَلِكِ");
  await expect(page.locator("[data-mushaf-page]").first()).toHaveAttribute("data-script","warsh");
  await page.reload();
  await expect(reader).toHaveAttribute("data-reading", "warsh");
  await expect(word).toHaveText("مَلِكِ");
  await chooseReading(reader, "hafs");
  await expect(script).toHaveValue("body_indopak");
  await script.selectOption("body");
  await expect(word).toHaveText("مَٰلِكِ");
});

test("Both leaves switch without leaving the current spread", async ({ page }) => {
  await openMushafPage(page, "/quran/page/1?script=uthmani");
  await page.getByLabel("Open full-screen book").first().click();
  const book = page.locator(".quran-mushaf-book");
  const reading = book.getByLabel("Mushaf Qiraat", { exact: true });
  const word = book.locator('.quran-practice-word[data-ayah="1:4"]').first();
  await expect(word).toHaveText("مَٰلِكِ");
  await chooseReading(reading, "warsh");
  await expect(word).toHaveText("مَلِكِ");
  await expect(word).toHaveCSS("color", "rgb(179, 8, 79)");
  await expect(word).toHaveCSS("font-family", /QuranWarsh/);
  await expect(book.locator('[data-script="warsh"].quran-mushaf-sheet')).toHaveCount(2);
  await expect(page).toHaveURL(/riwayah=warsh/);
  await book.getByLabel("Next spread").click();
  await expect(book.getByText("Pages 3–4")).toBeVisible();
  await chooseReading(reading, "hafs");
  await expect(book.getByText("Pages 3–4")).toBeVisible();
  await expect(book.locator('[data-script="uthmani"].quran-mushaf-sheet')).toHaveCount(2);
});

test("Incomplete Warsh cannot fall back to Hafs", async ({page}) => {
  await page.route("**/reader/quran/script/warsh?*", r => r.fulfill({ json: {ayahsByRef:{}} }), {times:1});
  await openMushafPage(page, "/quran/page/1");
  await chooseReading(page.getByLabel("Mushaf Qiraat", { exact: true }), "warsh");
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
  const reading = page.getByLabel("Mushaf Qiraat", {exact:true});
  const script = page.getByLabel("Quran script", {exact:true});
  await expect(reading).toHaveAttribute("data-reading", "qunbul");
  await expect(script).toBeEnabled();
  await expect(page).toHaveTitle("Quran mushaf page 1 | Qunbul ʿan Ibn Kathīr | Ayat 1:1-1:7");
  await expect(script.locator("option:enabled")).toHaveText(["Uthmani","Indo-Pak"]);
  await expect(page.locator("[data-mushaf-page]").first()).toHaveAttribute("data-script","uthmani");
  const variants = page.locator('[data-mushaf-page="1"] [data-riwayah-layer]');
  await expect(variants).toHaveText(["مَلِكِ","ٱلصِّۜرَٰطَ","صِۜرَٰطَ","عَلَيْهِمُۥ","عَلَيْهِمُۥ"]);
  await expect(variants.last()).toHaveAttribute("data-quran-copy", "عَلَيْهِمُۥ");
  await chooseReading(reading, "warsh");
  await expect(page).toHaveTitle("Quran mushaf page 1 | Warsh ʿan Nāfiʿ | Ayat 1:1-1:7");
  await expect(script.locator("option:enabled")).toHaveText(["Uthmani","Indo-Pak"]);
  await script.selectOption("body");
  await expect(page).toHaveTitle("Quran mushaf page 1 | Ayat 1:1-1:7");
  await expect(reading).toHaveAttribute("data-reading", "hafs");
  await expect(variants).toHaveCount(0);
  await chooseReading(reading, "ruways");
  await expect(variants.last()).toHaveText("عَلَيْهُمْ");
  await page.getByLabel("Open full-screen book").first().click();
  const book = page.locator(".quran-mushaf-book");
  await expect(book.locator('[data-mushaf-page="2"]')).toContainText("يُؤْمِنُونَ");
  await expect(book.locator('[data-mushaf-page="2"] .quran-practice-word')).toHaveCount(36);
  await expect(page).toHaveTitle(/Ruways ʿan Yaʿqūb/);
  await chooseReading(book.getByLabel("Mushaf Qiraat", {exact:true}), "hafs");
  await expect(page).toHaveTitle(/^Quran mushaf page \d+ \| Ayat /);
  await expect(book.locator('[data-mushaf-page="2"] .quran-practice-word').first()).toBeVisible();
});

test("All 20 readings retain the opening page anchors", async ({page}) => {
  await openMushafPage(page, "/quran/page/1");
  const reading = page.getByLabel("Mushaf Qiraat", {exact:true});
  const sheet = page.locator('[data-mushaf-page="1"]').first();
  const counts = {
    hafs:0, shubah:0, qalun:1, warsh:1, bazzi:3, qunbul:5, "duri-abu-amr":1,
    susi:2, hisham:1, "ibn-dhakwan":1, "khalaf-hamzah":5, khallad:4,
    "abu-al-harith":0, "duri-kisai":0, "ibn-wardan":3, "ibn-jammaz":3,
    ruways:4, rawh:2, ishaq:0, idris:0,
  };
  for (const [id, count] of Object.entries(counts)) {
    await chooseReading(reading, id);
    await expect(sheet).toHaveAttribute("data-riwayah", id);
    await expect(sheet).toHaveAttribute("data-script", id === "warsh" ? "warsh" : "uthmani");
    await expect(sheet.locator(".quran-practice-word")).toHaveCount(29);
    await expect(sheet.locator("[data-riwayah-layer]")).toHaveCount(count);
  }
});

test("Imported editions switch on page 3 without exposing another reading", async ({page}) => {
  await openMushafPage(page, "/quran/page/3?riwayah=qunbul&script=uthmani");
  const sheet = page.locator('[data-mushaf-page="3"]').first();
  const reading = page.getByLabel("Mushaf Qiraat", {exact:true});
  await expect(sheet.locator(".quran-practice-word").nth(4)).toHaveText("عَلَيْهِمُۥ");
  for (const id of ["shubah","qalun","warsh","bazzi","duri-abu-amr","susi","qunbul"]) {
    await chooseReading(reading, id);
    await expect(sheet).toHaveAttribute("data-riwayah", id);
    await expect(sheet.locator(".quran-practice-word")).toHaveCount(127);
    const pronoun = sheet.locator('.quran-practice-word[data-ayah="2:6"]').nth(1);
    await expect(pronoun).toHaveText(id === "warsh" ? "اَ۬لذِينَ" : "ٱلَّذِينَ");
    await expect(pronoun).not.toHaveAttribute("data-riwayah-layer", /.+/);
  }
  await chooseReading(reading, "idris");
  await expect(sheet.locator(".quran-practice-word")).toHaveCount(127);
  await expect(sheet.locator('[data-ayah="2:10"].quran-practice-word').last()).toHaveText("يَكْذِبُونَ");
  await chooseReading(reading, "hisham");
  await expect(sheet.locator('[data-ayah="2:10"].quran-practice-word').last()).toHaveText("يُكَذِّبُونَ");
  await openMushafPage(page, "/quran/page/22?riwayah=hisham");
  const next = page.locator('[data-mushaf-page="22"]').first();
  await expect(next.locator('.quran-practice-word[data-ayah="2:142"]').first()).toBeVisible();
  await chooseReading(reading, "ruways");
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
  const picker = book.getByLabel("Mushaf Qiraat",{exact:true});
  for (const id of ["hisham","ibn-dhakwan","khalaf-hamzah","khallad","abu-al-harith","duri-kisai",
    "ibn-wardan","ibn-jammaz","ruways","rawh","ishaq","idris"]) {
    await chooseReading(picker, id);
    const sukun = ["khalaf-hamzah","khallad","ruways","rawh","ishaq","idris"].includes(id);
    await expect(book.locator('.quran-practice-word[data-ayah="112:4"]').nth(3))
      .toHaveText(id === "khalaf-hamzah" ? "كُفْؤً\u034fۜا" : sukun ? "كُفْؤًا" : "كُفُؤًا");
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
  await chooseReading(page.getByLabel("Mushaf Qiraat", {exact:true}), "rawh");
  await expect(word("2:140", 2)).toHaveText("يَقُولُونَ");
  await expect(word("2:140", 4)).not.toHaveAttribute("data-riwayah-layer", /.+/);
});

test("Readings retain both leaves and switch at page 581", async ({page}) => {
  await openMushafPage(page, "/quran/page/301?riwayah=hisham&script=uthmani");
  await page.getByLabel("Open full-screen book").first().click();
  const book=page.locator(".quran-mushaf-book");
  const picker=book.getByLabel("Mushaf Qiraat",{exact:true});
  await picker.click();
  await expect(book.locator('[data-narrator][aria-pressed=true]')).toContainText("✓ Hishām");
  await expect(book.locator(".reading-picker:popover-open")).not.toContainText("Draft");
  await page.keyboard.press("Escape");
  await expect(book.locator('.quran-practice-word[data-ayah="18:67"]').nth(4)).toHaveText("مَعِي");
  await expect(book.locator('[data-mushaf-page="302"] .quran-practice-word').first()).toBeVisible();
  await chooseReading(picker, "ibn-wardan");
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
  const reading = page.getByLabel("Mushaf Qiraat",{exact:true});
  const words = page.locator('.quran-practice-word[data-ayah="13:37"]');
  for (const slug of ["hafs","qalun","hisham","ibn-dhakwan"]) {
    await chooseReading(reading, slug);
    const expected = slug === "ibn-dhakwan" ? "جٜآءَكَ" : "جَآءَكَ";
    await expect(words.nth(8)).toHaveText("مَا");
    await expect(words.nth(9)).toHaveText(expected);
    await expect(words.nth(9)).toHaveAttribute("data-quran-copy",expected);
  }
});

test("81:24 retains the rasm beneath a small zha and copies the pronounced word", async ({ page }) => {
  await openMushafPage(page, "/quran/page/586?script=uthmani&riwayah=qunbul");
  const reader = page.getByLabel("Mushaf Qiraat", { exact: true }).first();
  const word = page.locator('[data-mushaf-page="586"] .quran-practice-word[data-ayah="81:24"]').nth(4);
  for (const id of ["qunbul", "bazzi", "duri-abu-amr", "susi", "abu-al-harith", "duri-kisai", "ruways"]) {
    await chooseReading(reader, id);
    const copy = id === "susi" ? "بِّظَنِينࣲ" : "بِظَنِينࣲ";
    await expect(word).toHaveAttribute("data-quran-copy", copy);
    const printed = word.locator(".riwayah-small-zha");
    await expect(printed).toHaveText(copy.replace("ظَ", "ض"));
    expect(await printed.evaluate(el => getComputedStyle(el, "::after").content)).toContain("ظَ");
  }
  await chooseReading(reader, "hafs");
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
  await chooseReading(page.getByLabel("Mushaf Qiraat", {exact:true}).first(), "warsh");
  await response;
  const sheet = page.locator('[data-mushaf-page="3"]').first();
  await expect(sheet.locator(".quran-practice-word").first()).toHaveText(/.+/);
  await expect(sheet.locator("[data-riwayah-layer]")).toHaveCount(0);
});

test("Bilingual reading filter keeps its funnel and separates both Duris", async ({page}) => {
  await page.setViewportSize({width:390,height:850});
  await openMushafPage(page, "/quran/page/591?riwayah=susi");
  await page.getByLabel("Mushaf Qiraat",{exact:true}).click();
  const panel = page.locator(".reading-picker:popover-open");
  const filter = panel.getByRole("searchbox");
  await expect(panel.locator(".reading-region")).toHaveCount(5);
  await expect(panel.locator('[aria-pressed=true]')).toContainText("السُّوسِيُّ");
  const names = new Set<string>();
  for (const region of await panel.locator(".reading-region").all()) {
    if (await region.getAttribute("aria-expanded") !== "true") await region.click();
    for (const item of await panel.locator("[data-narrator]").all())
      names.add((await item.getAttribute("data-narrator"))!);
  }
  expect(names.size).toBe(20);
  for (const query of ["الدوري","duri","الدُّورِيُّ"]) {
    await filter.fill(query);
    await expect(panel.locator(".bi-funnel")).toBeVisible();
    await expect(panel.locator("[data-narrator]")).toHaveCount(2);
    await expect(panel.locator(".reading-teacher")).toContainText(["Abū ʿAmr","al-Kisāʾī"]);
  }
  await filter.fill("البصرة");
  await expect(panel.locator("[data-narrator]")).toHaveCount(4);
  await filter.fill("Abu Amr");
  await expect(panel.locator("[data-narrator]")).toHaveCount(2);
});

test("A saved reading and script follow plain links but explicit URLs leave the default intact", async ({page}) => {
  await openMushafPage(page, "/quran/page/1");
  const picker = page.getByLabel("Mushaf Qiraat", {exact:true});
  const script = page.getByLabel("Quran script",{exact:true});
  await chooseReading(picker, "warsh");
  await openMushafPage(page, "/quran/page/2");
  await expect(picker).toHaveAttribute("data-reading","warsh");
  await expect(page.locator("[data-mushaf-page]").first()).toHaveAttribute("data-script","warsh");
  await openMushafPage(page, "/quran/page/1?riwayah=susi");
  await expect(picker).toHaveAttribute("data-reading","susi");
  await openMushafPage(page, "/quran/page/1?script=uthmani");
  await expect(picker).toHaveAttribute("data-reading","hafs");
  await expect(script).toHaveValue("body");
  await openMushafPage(page, "/quran/page/1");
  await expect(picker).toHaveAttribute("data-reading","warsh");
  await expect(page.locator("[data-mushaf-page]").first()).toHaveAttribute("data-script","warsh");
  await chooseReading(picker,"hafs");
  await script.selectOption("body_indopak");
  await openMushafPage(page, "/quran/page/2");
  await expect(script).toHaveValue("body_indopak");
  await expect(picker).toHaveAttribute("data-reading","hafs");
});

test("Account pairs restore on another device without overwriting other settings", async ({page}) => {
  let settings = {quran:{riwayah:"susi",script:"uthmani",extra:true}};
  await page.addInitScript(() => localStorage.setItem("islamdb-session",JSON.stringify({uid:"fixture",token:"fixture"})));
  await page.route("**/api/v1/login/session", route => route.fulfill({json:{user:{uid:"fixture"}}}));
  await page.route("**/api/v1/user-settings", async route => {
    if (route.request().method() === "PUT") settings = route.request().postDataJSON().settings;
    await route.fulfill({json:{settings}});
  });
  await openMushafPage(page,"/quran/page/1");
  const picker = page.getByLabel("Mushaf Qiraat",{exact:true});
  await expect(picker).toHaveAttribute("data-reading","susi");
  await chooseReading(picker,"warsh");
  await expect.poll(() => settings.quran).toEqual({riwayah:"warsh",script:"warsh",extra:true});
  await page.evaluate(() => localStorage.clear());
  await openMushafPage(page,"/quran/page/2");
  await expect(picker).toHaveAttribute("data-reading","warsh");
  await expect(page.locator("[data-mushaf-page]").first()).toHaveAttribute("data-script","warsh");
});

test("Standard and grouped Hafs share selection and scripts switch from other readings", async ({page}) => {
  await openMushafPage(page, "/quran/page/3?riwayah=susi");
  const picker = page.getByLabel("Mushaf Qiraat",{exact:true});
  const script = page.getByLabel("Quran script",{exact:true});
  await script.selectOption("body");
  await expect(picker).toHaveAttribute("data-reading","hafs");
  await picker.click();
  const panel = page.locator(".reading-picker:popover-open");
  await expect(panel.locator(".reading-standard")).toHaveAttribute("aria-pressed","true");
  await expect(panel.locator('[data-narrator="hafs"]')).toHaveAttribute("aria-pressed","true");
  await page.keyboard.press("Escape");
  await chooseReading(picker,"warsh");
  await script.selectOption("body_indopak");
  await expect(picker).toHaveAttribute("data-reading","hafs");
  await chooseReading(picker,"qalun");
  await picker.click();
  await expect(panel).toHaveAccessibleName("Choose Qiraat");
  await panel.getByRole("searchbox", { name: "Filter Qiraat" }).fill("standard");
  await panel.locator(".reading-standard").click();
  await expect(picker).toHaveAttribute("data-reading","hafs");
  await expect(script).toHaveValue("body_indopak");
  await openMushafPage(page,"/quran/page/4");
  await expect(script).toHaveValue("body_indopak");
});

test("Practice shares readings and old Warsh links preserve the page and focus", async ({page}) => {
  await openMushafPage(page, "/quran/page/3?memorize&script=warsh&ayah=2:6");
  const picker = page.getByLabel("Mushaf Qiraat", {exact:true});
  await expect(page).toHaveURL(/riwayah=warsh/);
  await expect(page).not.toHaveURL(/script=warsh/);
  expect(new URL(page.url()).searchParams.get("ayah")).toBe("2:6");
  await expect(page).toHaveTitle(/practice page 3 .*Warsh/);
  const sheet = page.locator('[data-mushaf-page="3"]').first();
  await expect(sheet).toHaveAttribute("data-script","warsh");
  await chooseReading(picker,"qalun");
  await expect(sheet).toHaveAttribute("data-riwayah","qalun");
  await openMushafPage(page, "/quran/page/3?review=2:6&riwayah=warsh");
  await expect(picker).toHaveCount(0);
  await expect(sheet).toHaveAttribute("data-riwayah","hafs");
  await expect(page.locator('option[value="body_warsh"]')).toHaveCount(0);
  const scripts = page.getByLabel("Quran script", {exact:true}).first();
  await scripts.selectOption("body_indopak");
  await expect(sheet).toHaveAttribute("data-script", "indo-pak");
  await scripts.selectOption("body");
  await expect(sheet).toHaveAttribute("data-script", "uthmani");
  await openMushafPage(page, "/quran/page/3?memorize");
  await expect(picker).toHaveAttribute("data-reading","qalun");
});

test("Study shares the Mushaf picker across passage and hero ayat", async ({page}) => {
  await page.goto("/quran:1:4");
  const picker = page.locator(".site-mode-switcher [data-reading]");
  const hero = page.locator(".quran-study-hero .arabic");
  const passage = page.locator('.quran-study-arabic-verse[data-study-ayah="1:4"]').first();
  await expect(hero).toContainText("مَٰلِكِ");
  await chooseReading(picker, "qalun");
  for (const verse of [hero, passage]) {
    await expect(verse).toContainText("مَلِكِ");
    await expect(verse).toContainText("۝٣");
  }
  await expect(page.locator(".quran-study-arabic")).not.toContainText(["Qiraat unavailable"]);
  await page.setViewportSize({width: 360, height: 810});
  await chooseReading(picker, "warsh");
  for (const verse of [hero, passage]) await expect(verse).toContainText("اِ۬لدِّينِ");
  await page.goto("/quran/1/1");
  await expect(picker).toHaveAttribute("data-reading", "warsh");
  await expect(passage).toContainText("مَلِكِ");
  await page.getByLabel("Quran script", {exact: true}).selectOption("body");
  await expect(picker).toHaveAttribute("data-reading", "hafs");
  await expect(passage).toContainText("مَٰلِكِ");
});

test("Khalaf pause words retain the Mushaf highlight in Study", async ({page}) => {
  await page.goto("/quran:83:23?riwayah=khalaf-hamzah");
  for (const scope of [".quran-study-hero .arabic", '.quran-study-arabic-verse[data-study-ayah="83:23"]']) {
    const word = page.locator(scope + ' [data-riwayah-layer="pause"]').first();
    await expect(word).toHaveCSS("color", "rgb(179, 8, 79)");
    await expect(word).toHaveCSS("font-feature-settings", '"ss11"');
  }
});

test("Khalaf keeps the red word ink and colored font layers", async ({page}) => {
  await openMushafPage(page, "/quran/page/21?riwayah=khalaf-hamzah");
  const word = page.locator('[data-mushaf-page="21"] button[data-riwayah-layer="variant"]').first();
  await expect(word).toHaveCSS("color", "rgb(179, 8, 79)");
  await expect(word).toHaveCSS("font-feature-settings", '"ss09"');
});

test("The shared Quran bar carries readings from contents into Tafsir and excludes Mudhakkir", async ({page}) => {
  const picker = page.locator(".site-mode-switcher [data-reading]");
  await page.goto("/quran");
  await chooseReading(picker, "qalun");
  await page.goto("/quran/tafsir/mokhtasar");
  await expect(picker).toHaveAttribute("data-reading", "qalun");
  await page.setViewportSize({width: 375, height: 812});
  await page.goto("/quran/tafsir/mokhtasar/quran:1:4");
  const verse = page.locator(".tafsir-source-ayah").filter({hasText: "1:4"}).first();
  await expect(verse).toContainText("مَلِكِ");
  await chooseReading(picker, "warsh");
  await expect(verse).toContainText("اِ۬لدِّينِ");
  await page.getByLabel("Quran script", {exact:true}).selectOption("body");
  await expect(verse).toContainText("مَٰلِكِ");
  await page.goto("/quran/review");
  await expect(page.locator(".site-mode-switcher")).toBeVisible();
  await expect(picker).toHaveCount(0);
  await page.goto("/quran/page/1?reviewRef=1:4");
  await expect(picker).toHaveCount(0);
});
