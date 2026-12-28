import {test, expect, type Page} from "@playwright/test";

const local = (page: Page) => page.getByRole("dialog",{name:"Local Markdown file"});
const body = (page: Page) => page.getByLabel("Local Markdown text");
const action = (page: Page, name: string) => page.getByRole("button",{name,exact:true});
test.beforeEach(async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen","1"));
});

async function launchFixture(page: Page, automatic: boolean) {
  await page.addInitScript(automatic => {
    const makeFile = async () => {
      const root = await navigator.storage.getDirectory();
      const file = await root.getFileHandle("Reading.md",{create:true});
      const writer = await file.createWritable();
      await writer.write("# Reading\r\n\r\nصَبْرٌ");
      await writer.close();
      return file;
    };
    Object.defineProperty(window, "showOpenFilePicker",{value: async () => [await makeFile()]});
    Object.defineProperty(window, "launchQueue",{value:{
      setConsumer(fn: (params: {files:FileSystemFileHandle[]}) => void) {
        if (automatic) void makeFile().then(file => fn({files:[file]}));
      },
    }});
  },automatic);
}

test("setup appears only on request and local save preserves the open notebook draft", async ({page}) => {
  await launchFixture(page,false);
  await page.goto("/notebook/app?title=Current");
  const editor = page.getByLabel("Live Markdown note");
  await editor.fill("Do not replace this note.");
  await expect(page.locator(".markdown-file-setup")).toHaveCount(0);
  await page.getByLabel("More notebook actions").click();
  await action(page,"Open .md files").click();
  const guide = page.locator(".markdown-file-setup");
  await expect(guide).toContainText("Nothing is added to Google Drive.");
  await action(page,"Open .md file").click();
  await expect(body(page)).toContainText("صَبْرٌ");
  await body(page).fill("Updated\nArabic العربية");
  await action(page,"Save file").click();
  await expect(local(page)).toContainText("File saved.");
  const disk = await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    return (await (await root.getFileHandle("Reading.md")).getFile()).text();
  });
  expect(disk).toBe("Updated\r\nArabic العربية");
  await local(page).getByRole("button",{name:"Close",exact:true}).click();
  await expect(editor).toContainText("Do not replace this note.");
  await action(page,"All notes").click();
  await expect(page.getByRole("heading",{name:"All notes"})).toBeVisible();
  await expect(action(page,"Open .md files")).toHaveCount(0);
  await action(page,"Notebook settings").click();
  await page.getByRole("dialog",{name:"Notebook settings"}).getByText("Open .md files").click();
  await expect(guide).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(guide).toHaveCount(0);
});

for (const base of ["/notebook/app","/quran/notebook/app"]) test("OS launch skips setup and protects external changes at " + base, async ({page}) => {
  await launchFixture(page,true);
  const uploads: string[] = [];
  page.on("request", request => {
    if (request.method() === "PUT" && request.url().includes("/study/notes")) uploads.push(request.url());
  });
  await page.goto(base);
  await expect(local(page)).toBeVisible();
  await expect(page.locator(".markdown-file-setup")).toHaveCount(0);
  await expect(body(page)).toContainText("صَبْرٌ");
  await body(page).fill("Local draft");
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const file = await root.getFileHandle("Reading.md");
    const writer = await file.createWritable();
    await writer.write("Other editor");
    await writer.close();
  });
  await body(page).press("ControlOrMeta+s");
  await expect(local(page)).toContainText("changed elsewhere");
  await expect(action(page,"Download copy")).toBeVisible();
  page.once("dialog", d => d.dismiss());
  await page.keyboard.press("Escape");
  await expect(body(page)).toContainText("Local draft");
  expect(uploads).toEqual([]);
});

test("unsupported browsers can open a local copy without claiming OS integration", async ({page}) => {
  await page.addInitScript(() => {
    Reflect.deleteProperty(window,"showOpenFilePicker");
    Reflect.deleteProperty(window,"LaunchParams");
  });
  await page.goto("/notebook/app");
  await page.getByLabel("More notebook actions").click();
  await action(page,"Open .md files").click();
  await expect(page.locator(".markdown-file-setup")).toContainText("can’t register");
  await page.locator('.markdown-file-setup input').setInputFiles({
    name:"Local.md",mimeType:"text/markdown",buffer:Buffer.from("Text"),
  });
  await expect(body(page)).toHaveText("Text");
  await body(page).fill("Edited text");
  const download = page.waitForEvent("download");
  await action(page,"Download copy").click();
  expect((await download).suggestedFilename()).toBe("Local.md");
});

test("an installed Windows app shows default app settings on request", async ({page}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator,"userAgent",{value:"Mozilla/5.0 (Windows NT 10.0; Win64; x64)"});
    const match = window.matchMedia.bind(window);
    window.matchMedia = query => match(query === "(display-mode: standalone)" ? "all" : query);
  });
  await page.goto("/notebook/app");
  await expect(page.getByLabel("Live Markdown note")).toBeVisible();
  await page.getByLabel("More notebook actions").click();
  await action(page,"Open .md files").click();
  const guide = page.locator(".markdown-file-setup");
  await expect(guide).toContainText("Default apps");
  await expect(guide).not.toContainText("Install Notebook");
  await action(page,"Done").click();
  await expect(guide).toHaveCount(0);
});

test("a second OS launch waits behind unsaved local changes", async ({page}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window,"launchQueue",{value:{
      setConsumer(fn: (params: {files:File[]}) => void) {
        window.addEventListener("fixtureLaunch", event => {
          const name = (event as CustomEvent<string>).detail;
          fn({files:[new File([name],name)]});
        });
      },
    }});
  });
  await page.goto("/notebook/app");
  await expect(page.getByLabel("Live Markdown note")).toBeVisible();
  const launch = (name:string) => page.evaluate(detail =>
    window.dispatchEvent(new CustomEvent("fixtureLaunch",{detail})),name);
  await launch("one.md");
  await body(page).fill("My changes");
  await launch("two.md");
  await expect(body(page)).toContainText("My changes");
  page.once("dialog",d => d.accept());
  await local(page).getByRole("button",{name:"Close",exact:true}).click();
  await expect(body(page)).toContainText("two.md");
});
