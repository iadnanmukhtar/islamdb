import { expect, test } from "@playwright/test";
import { openMushafPage } from "./page-turn";

test.use({hasTouch:true});

for (const modal of [false, true]) {
  test("Grammar and Qiraat in " + (modal ? "Mushaf Study" : "Quran Study"), async ({page}, info) => {
    await page.setViewportSize({ width: modal ? 390 : 1280, height: 900 });
    await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
    await openMushafPage(page, modal ? "/quran/page/10" : "/quran:1:2");
    if (modal) {
      const trigger = page.getByLabel("More actions for Quran 2:67", {exact:true}).first();
      await trigger.evaluate(el => el.scrollIntoView({block:"center",behavior:"instant"}));
      await trigger.tap();
      await page.getByRole("menuitem", {name:"Study", exact:true}).tap();
    }
    const hero = page.locator(modal ? ".mushaf-study .quran-study-hero" : ".quran-study-hero").first();
    await hero.getByRole("tab", {name:"Grammar"}).click();
    const table = hero.locator(".ayah-grammar");
    await expect(table).toBeVisible();
    const sections = hero.locator(".ayah-irab");
    await expect(sections.first()).toBeVisible();
    await expect(hero.locator(".ayah-irab[open]")).toHaveCount(0);
    await sections.first().locator("summary").click();
    await expect(sections.first()).toHaveAttribute("open", "");
    const daas = sections.nth(1);
    await expect(daas.locator("summary small")).toHaveText("أحمد عبيد الدعّاس وزملاؤه");
    if (!modal) {
      await expect(daas.locator("summary bdi")).toHaveCount(0);
      await daas.locator("summary").click();
      await expect(daas.locator(".prose")).toContainText("الثناء على الجميل");
      await expect(daas.locator("sup")).toHaveCount(0);
      await expect(daas).not.toContainText("ذهب أهل البصرة");
      await daas.locator("summary").click();
      await expect(sections.locator("summary strong")).toHaveText(["الإعراب المختصر", "الإعراب المفصّل", "الإعراب المفصل", "الصرف", "الفوائد"]);
      await expect(sections.first()).toContainText("بدل مجرور");
      await sections.nth(2).locator("summary").click();
      await expect(sections.nth(2)).toContainText("نعت");
      await expect(sections.nth(2).locator("sup").first()).toBeVisible();
      await expect(table.locator("tbody tr")).toHaveCount(4);
      await expect(table.locator("tbody tr").last()).toContainText("مضاف إليه");
    }
    for (const scale of [1.2, 1]) {
      const sizes = await hero.evaluate((el, zoom) => {
        const tabs = el.querySelector<HTMLElement>(".ayah-tabs")!;
        tabs.style.setProperty("--chapter-font-scale", String(zoom));
        const root = parseFloat(getComputedStyle(document.documentElement).fontSize);
        const text = tabs.querySelectorAll(".ayah-grammar td, .ayah-irab-plain, .ayah-irab .prose > p");
        const values = Array.from(text, node => parseFloat(getComputedStyle(node).fontSize));
        tabs.style.removeProperty("--chapter-font-scale");
        return { root, values };
      }, scale);
      for (const size of sizes.values) expect(size).toBeCloseTo(sizes.root * 1.25 * scale, 2);
    }
    expect(await table.evaluate(el => el.offsetWidth <= el.parentElement!.clientWidth + 1)).toBe(true);
    await sections.first().evaluate(el => el.scrollIntoView({block:"center",behavior:"instant"}));
    await page.screenshot({animations:"disabled",path:info.outputPath("grammar.png")});
    if (modal) {
      await hero.getByRole("tab", {name:"Qiraat"}).click();
      const buttons = hero.locator(".ayah-qiraat button[aria-pressed]");
      await buttons.nth(1).click();
      await expect(buttons.nth(1)).toHaveAttribute("aria-pressed", "true");
      await expect(buttons.first()).toHaveAttribute("aria-pressed", "false");
      await buttons.first().locator("..").screenshot({animations:"disabled",path:info.outputPath("buttons.png")});
    }
  });
}

test("Grammar preserves long ayahs and split words", async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  for (const [ref,count] of [["2:255",50],["21:100",7]] as const) {
    await page.goto("/quran:" + ref, {waitUntil:"domcontentloaded"});
    await page.getByRole("tab", {name:"Grammar"}).first().click();
    await expect(page.locator(".ayah-grammar tbody tr")).toHaveCount(count);
  }
});

test("Grammar splits shared passages and preserves legacy Iʿrab links outside the Tafsir list", async ({request}) => {
  for (const path of ["/catalog/tafsir", "/reader/quran/settings/tafsirs"]) {
    const response = await request.get("/api/v1" + path);
    expect(response.ok()).toBe(true);
    const data = await response.json();
    const aliases = (data.books ?? data).map((book: {alias:string}) => book.alias);
    expect(aliases).not.toContain("irab-daas");
    expect(aliases).not.toContain("irab-al-quran");
  }
  const listing = await request.get("/api/v1/pages/books?type=tafsir&limit=100");
  expect(listing.ok()).toBe(true);
  expect(await listing.text()).not.toContain("irab-daas");
  const grammar = await request.get("/api/v1/reader/quran/ayah-study/3/132/grammar");
  const {sections} = await grammar.json();
  expect(sections).toContainEqual(expect.objectContaining({author:"محمود صافي",content:expect.stringContaining("أطيعوا الله")}));
  expect(JSON.stringify(sections)).not.toMatch(/3:131–133|سارعوا/);
  const first = await request.get("/api/v1/reader/quran/ayah-study/1/1/grammar");
  expect((await first.json()).sections[1].notes).toContain("يرجى مراجعة المقدمة");
  const next = await request.get("/api/v1/reader/quran/ayah-study/3/133/grammar");
  expect((await next.json()).sections).toContainEqual(expect.objectContaining({author:"محمود صافي",notes:expect.stringContaining("حال من جنّة")}));
  const passage = await request.get("/quran/tafsir/irab-al-quran/quran:1:2");
  expect(passage.ok()).toBe(true);
  expect(passage.url()).toContain("/quran:1:2?tab=grammar&entry=jadwal_");
});

test("Daas Tafsir links open the individual Grammar passage at the requested ayah", async ({page}) => {
  await page.goto("/quran/tafsir/irab-daas/quran:1:2");
  await expect(page).toHaveURL(/\/quran:1:2\?tab=grammar&entry=daas_\d+/);
  await expect(page.locator('.ayah-irab[open][data-study-entry^="daas_"]')).toContainText("الثناء على الجميل");
});

test("Safi resumes syntax inside other headings and keeps joint notes with both ayat", async ({request}) => {
  async function safi(ref: string, tab = "grammar") {
    const response = await request.get("/api/v1/reader/quran/ayah-study/" + ref.replace(":", "/") + "/" + tab);
    expect(response.ok()).toBe(true);
    const { sections } = await response.json();
    return sections.filter((s: {author:string}) => s.author === "محمود صافي") as {title:string; content:string; notes:string}[];
  }
  for (const [surah, start, end] of [[13,15,15],[20,23,24],[25,65,71],[72,10,19]]) {
    for (let i = start; i <= end; i++) {
      const entries = await safi(surah + ":" + i);
      const syntax = entries.filter(s => s.title === "الإعراب المفصل");
      expect(syntax).toHaveLength(1);
      expect(syntax[0].content).toContain(surah === 13 ? "يسجد" : surah === 25 ? "("+i+")" : i+"- ");
      expect(entries.filter(s => s.title !== "الإعراب المفصل").map(s => s.content).join("")).not.toContain("وجملة:");
    }
  }
  for (const [ref, note] of [["56:34","بالفرش"],["82:11","كاتبين"],["44:44","طعام الأثيم"]]) {
    expect((await safi(ref)).find(s=>s.title==="الإعراب المفصل")?.notes).toContain(note);
  }
  for (const ref of ["42:1","42:2"]) expect((await safi(ref)).find(s=>s.title==="الفوائد")?.content).toContain("حم. عسق");
  expect((await safi("72:10","rhetoric"))[0].content).not.toContain("فن الإيضاح");
  expect((await safi("72:13","rhetoric"))[0].content).toContain("فن الإيضاح");
  for (const ref of ["72:26","72:27"]) expect((await safi(ref)).find(s=>s.title==="الفوائد")?.content).toContain("كرامات الأنبياء");
  expect((await safi("21:100")).filter(s=>s.content.includes("لا يسمعون"))).toHaveLength(1);
});

test("Safi shares clause and oath explanations without moving individual word analyses", async ({request}) => {
  const groups = [
    ["كذّبت.. قوم نوح", ["22:43"], "(عاد)"],
    ["أخرجناهم", ["26:58"], "(الفاء)"],
    ["تركوا", ["44:26"], "(كم)"],
    ["كلّ قوم منهم", ["50:13"], "(وعيد)"],
    ["خبر ثان للمبتدأ أصحاب", ["56:29","56:30","56:31"], "(مقطوعة)"],
    ["جعلت", ["74:13"], "(تمهيدا)"],
    ["نخرج", ["78:16"], "(من المعصرات)"],
    ["جواب القسم بتقدير اللام", ["85:2","85:3"], "(النار)"],
    ["جعل بعض المعربين", ["89:2","89:3"], "(يسر)"],
    ["جواب القسم", ["95:2"], "(البلد)"],
  ] as const;
  for (const [shared, refs, unrelated] of groups) {
    for (const ref of refs) {
      const response = await request.get("/api/v1/reader/quran/ayah-study/" + ref.replace(":", "/") + "/grammar");
      expect(response.ok()).toBe(true);
      const {sections} = await response.json();
      const syntax = sections.filter((s: {author:string; title:string}) =>
        s.author === "محمود صافي" && s.title === "الإعراب المفصل");
      expect(syntax,ref).toHaveLength(1);
      expect(syntax[0].content + syntax[0].notes,ref).toContain(shared);
      expect(syntax[0].content,ref).not.toContain(unrelated);
    }
  }
});

test("Admins edit one Arabic section and its notes inline",async({page},info)=>{
  await page.setViewportSize({width:390,height:890});
  await page.addInitScript(()=>{
    sessionStorage.setItem("sunnah-seen","1");
    sessionStorage.setItem("islamdb-session",JSON.stringify({uid:"editor",token:"fixture"}));
    localStorage.setItem("hadithdb_edit_mode","1");
  });
  await page.route("**/api/v1/login/session",r=>r.fulfill({json:{user:{uid:"editor",admin:true}}}));
  await page.route("**/api/v1/account/admin-link",r=>r.fulfill({json:{href:"/admin"}}));
  let saved;
  await page.route("**/api/v1/admin/content/irab/*",async r=>{
    saved=r.request().postDataJSON();
    await r.fulfill({json:{saved:true,refreshPending:true,cacheTags:[]}});
  });
  await openMushafPage(page,"/quran:50:13");
  await page.getByRole("tab",{name:"Grammar"}).first().click();
  const section=page.locator('.ayah-irab[data-study-entry^="jadwal_"]').first();
  await section.locator("summary").click();
  await section.getByText("Edit section",{exact:true}).click();
  const fields=section.locator(".cm-content");
  await expect(fields).toHaveCount(2);
  await section.screenshot({path:info.outputPath("inline.png")});
  await fields.first().click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.insertText(" تعديل");
  await section.getByRole("button",{name:"Save",exact:true}).click();
  await expect(section.locator(".prose")).toContainText("تعديل");
  expect(saved).toMatchObject({changes:[{field:"content",value:expect.stringContaining("تعديل")},{field:"notes",value:expect.stringContaining("كلّ قوم منهم")}]});
});
