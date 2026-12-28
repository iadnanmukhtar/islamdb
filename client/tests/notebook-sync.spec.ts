import { expect, test, type Page } from "@playwright/test";

const key = "general:sync";
const link = "?note_source=" + encodeURIComponent(key);
const app = "/notebook/app" + link;
const editor = (page: Page) => page.getByLabel("Live Markdown note");
const line = (page: Page) => page.locator(".notebook-sync-status");
const spinning = (page: Page) => line(page).evaluate(el =>
  el.getAnimations({subtree:true}).some(animation => animation.playState === "running"));
const retry = (page: Page) => line(page).getByRole("button",{name:"Sync now"});
const original = {
  source_key:key, title:"Test note", markdown:"Confirmed text", version:4, revision:"r4",
  driveFileUrl:"https://drive.google.com/file/d/fixture/view", updated_at:"2026-01-02T03:04:05.000Z",
};

test.beforeEach(async ({context}) => {
  await context.addInitScript(() => {
    sessionStorage.setItem("sunnah-seen","1");
    localStorage.setItem("islamdb-session",JSON.stringify({uid:"member",token:"fixture"}));
  });
  await context.route("**/api/v1/login/session", r => r.fulfill({json:{user:{uid:"member"}}}));
  await context.route("**/api/v1/notebook/drive",r => r.fulfill({json:{connected:true,migrated:true}}));
  await context.route("**/api/v1/notebook/cards",r => r.fulfill({json:{keys:[key],notes:[original]}}));
  await context.route("**/api/v1/user-settings",r => r.fulfill({json:{settings:{}}}));
  await context.route("**/api/v1/study/notes**",r => r.fulfill({json:{note:original}}));
});

for (const path of ["/notebook", "/notebook/app"]) {
  test("the spinner only runs during active sync attempts on " + path, async ({page}) => {
    await page.setViewportSize({width:path.endsWith("app") ? 390 : 1220,height:750});
    await page.emulateMedia({reducedMotion:"no-preference"});
    const first = Promise.withResolvers<void>(), second = Promise.withResolvers<void>();
    let attempts = 0;
    await page.route("**/api/v1/study/notes", async r => {
      if (++attempts === 1) {
        await first.promise;
        return r.fulfill({status:503,json:{error:"Service unavailable"}});
      }
      await second.promise;
      return r.fulfill({json:{note:{...original,markdown:r.request().postDataJSON().markdown,version:5,revision:"r5"}}});
    });
    await page.goto(path + link);
    await expect(line(page)).toContainText("Synced to Google Drive");
    await editor(page).fill("Hold this upload");
    await expect(line(page)).toContainText("Syncing…");
    await expect.poll(() => spinning(page)).toBe(true);
    first.resolve();
    await expect(line(page)).toContainText("Retrying sync in");
    await expect.poll(() => spinning(page)).toBe(false);
    await retry(page).click();
    await expect.poll(() => spinning(page)).toBe(true);
    await page.emulateMedia({reducedMotion:"reduce"});
    await expect.poll(() => spinning(page)).toBe(false);
    await expect(line(page)).toContainText("Syncing…");
    await page.emulateMedia({reducedMotion:"no-preference"});
    await expect.poll(() => spinning(page)).toBe(true);
    second.resolve();
    await expect(line(page)).toContainText("Synced to Google Drive");
    await expect.poll(() => spinning(page)).toBe(false);
  });

  test("the last Drive save, offline draft and new confirmation stay distinct on " + path, async ({page,context}) => {
    await page.setViewportSize({width:path.endsWith("app") ? 390 : 1320,height:750});
    const updated = "2026-02-02T06:07:08.000Z";
    await page.route("**/api/v1/study/notes", r => r.fulfill({json:{note:{
      ...original,markdown:r.request().postDataJSON().markdown,version:5,revision:"r5",updated_at:updated,
    }}}));
    await page.goto(path + link);
    await expect(line(page)).toContainText("Synced to Google Drive.");
    await expect(line(page).locator("time")).toHaveAttribute("datetime",original.updated_at);
    await context.setOffline(true);
    await expect(line(page)).toContainText("Offline");
    await editor(page).fill("Offline draft");
    await expect(line(page)).toContainText("Sync will resume");
    expect(await spinning(page)).toBe(false);
    await expect(line(page).locator("time")).toHaveCount(0);
    await context.setOffline(false);
    await expect(line(page)).toContainText("Synced to Google Drive.");
    await expect(line(page).locator("time")).toHaveAttribute("datetime",updated);
    await expect(editor(page)).toHaveText("Offline draft");
    await expect.poll(() => line(page).evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  });
}

test("a mismatched or unreadable acknowledgement cannot clear a saved draft",async ({page}) => {
  let count = 0;
  await page.route("**/api/v1/study/notes",r => {
    count++;
    if (count === 1) return r.fulfill({json:{note:{...original,source_key:"general:unrelated"}}});
    if (count === 2) return r.fulfill({json:{note:original}});
    if (count === 3) return r.fulfill({body:"<html>Bad gateway</html>"});
    return r.fulfill({json:{note:{...original,version:5,revision:"r5",markdown:r.request().postDataJSON().markdown}}});
  });
  await page.goto(app);
  await editor(page).fill("Keep exactly this text");
  for (const attempt of [1,2,3]) {
    await expect.poll(() => count).toBe(attempt);
    await expect(line(page)).toContainText("Retrying");
    await expect(line(page).locator("time")).toHaveCount(0);
    await expect(editor(page)).toHaveText("Keep exactly this text");
    await retry(page).click();
  }
  await expect(line(page)).toContainText("Synced to Google Drive");
  expect(count).toBe(4);
});

test("an unavailable refresh keeps the cached note readable and offers a fresh check", async ({page}) => {
  await page.goto(app);
  await expect(editor(page)).toHaveText(original.markdown);
  await page.route("**/api/v1/study/notes?source=**",r => r.fulfill({status:503,json:{}}));
  await page.reload();
  await expect(line(page)).toContainText("Couldn’t check");
  await expect(editor(page)).toHaveText(original.markdown);
  await page.unroute("**/api/v1/study/notes?source=**");
  const check = Promise.withResolvers<void>();
  await page.route("**/api/v1/study/notes?source=**", async r => {
    await check.promise;
    return r.fulfill({json:{note:original}});
  });
  await retry(page).click();
  await expect.poll(() => spinning(page)).toBe(true);
  check.resolve();
  await expect(line(page)).toContainText("Synced to Google Drive");
  expect(await spinning(page)).toBe(false);
});

test("an old save response never marks the next edit synced", async ({page}) => {
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  const versions: string[] = [];
  await page.route("**/api/v1/study/notes",async r => {
    const draft = r.request().postDataJSON();
    versions.push(draft.revision);
    if (versions.length === 1) await wait;
    const version = 4 + versions.length;
    return r.fulfill({json:{note:{...original,markdown:draft.markdown,version,revision:"r"+version}}});
  });
  await page.goto(app);
  await editor(page).fill("In flight");
  await expect(line(page)).toContainText("Syncing");
  await editor(page).fill("A newer edit");
  await expect(line(page)).toContainText("Sync pending");
  expect(await spinning(page)).toBe(false);
  release();
  await expect(line(page)).toContainText("Synced to Google Drive");
  expect(versions).toEqual(["r4","r5"]);
  await expect(editor(page)).toHaveText("A newer edit");
});

test("a failed local write keeps text in the editor and retries the original note", async ({page}) => {
  const uploads: string[] = [];
  await page.route("**/api/v1/study/notes", r => {
    const draft = r.request().postDataJSON();
    uploads.push(draft.source_key);
    return r.fulfill({json:{note:{...original,markdown:draft.markdown,version:5,revision:"r5"}}});
  });
  await page.goto(app);
  await expect(editor(page)).toHaveText(original.markdown);
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function(value, ...args) {
      if (this.name === "notes" && value.markdown === "Local write failed" && value.dirty) {
        IDBObjectStore.prototype.put = put;
        throw new DOMException("Storage is full", "QuotaExceededError");
      }
      return put.call(this, value, ...args);
    };
  });
  await editor(page).fill("Local write failed");
  await expect(line(page)).toContainText("Unsaved changes");
  await page.getByRole("button",{name:"All notes",exact:true}).click();
  await expect(editor(page)).toHaveText("Local write failed");
  expect(uploads).toHaveLength(0);
  await page.getByRole("button",{name:"Save note",exact:true}).click();
  await expect(line(page)).toContainText("Synced to Google Drive");
  expect(uploads).toEqual([key]);
});

test("a tab closing during an upload preserves the newer offline edit and its base", async ({context,page}) => {
  let saved = original;
  let finish!: () => void;
  const held = new Promise<void>(resolve => { finish = resolve; });
  await context.route("**/api/v1/study/notes**",async r => {
    if (r.request().method() !== "PUT") return r.fulfill({json:{note:saved}});
    const draft = r.request().postDataJSON();
    if (draft.revision !== saved.revision)
      return r.fulfill({status:409,json:{error:"This note changed elsewhere."}});
    const version = saved.version + 1;
    saved = {...saved,markdown:draft.markdown,revision:"r"+version,version};
    if (version === 5) await held;
    await r.fulfill({json:{note:saved}}).catch(() => {});
  });
  await page.goto(app);
  await editor(page).fill("Confirmed remotely");
  await expect.poll(() => saved.version).toBe(5);
  await editor(page).fill("Edited while saving");
  await expect(line(page)).toContainText("Sync pending");
  await page.close();
  finish();
  const reopened = await context.newPage();
  await reopened.goto(app);
  await expect(editor(reopened)).toHaveText("Edited while saving");
  await expect(line(reopened)).toContainText("Synced to Google Drive");
  expect(saved.markdown).toBe("Edited while saving");
  expect(saved.version).toBe(6);
});

test("a stale list cannot replace the latest acknowledged Drive version",async ({page}) => {
  await page.route("**/api/v1/study/notes", r => r.fulfill({json:{note:{
    ...original,markdown:r.request().postDataJSON().markdown,version:5,revision:"r5",
  }}}));
  await page.goto(app);
  await editor(page).fill("Newer body");
  await expect(line(page)).toContainText("Synced to Google Drive");
  await page.goto("/notebook");
  await expect(page.locator(".notebook-tile-preview")).toContainText("Newer body");
  await page.reload();
  await expect(page.locator(".notebook-tile-preview")).toContainText("Newer body");
});

test("a stalled upload times out and releases the queue for manual retry", async ({page}) => {
  await page.addInitScript(() => {
    const timeout = AbortSignal.timeout.bind(AbortSignal);
    const fetch = window.fetch.bind(window);
    let held = false;
    window.fetch = (input,init) => {
      if (!held && init?.method === "PUT" && String(input).endsWith("/study/notes")) {
        held = true;
        return new Promise<Response>((_,reject) => {
          init.signal?.addEventListener("abort",() => reject(init.signal?.reason));
        });
      }
      return fetch(input,init);
    };
    AbortSignal.timeout = ms => timeout(ms === 45000 && !held ? 500 : ms);
  });
  await page.route("**/api/v1/study/notes",r => r.fulfill({json:{note:{
    ...original,version:5,revision:"r5",markdown:r.request().postDataJSON().markdown,
  }}}));
  await page.goto(app);
  await editor(page).fill("Retry this note");
  await expect(line(page)).toContainText("Retrying");
  await retry(page).click();
  await expect(line(page)).toContainText("Synced to Google Drive");
  await expect(editor(page)).toHaveText("Retry this note");
});

test("returning to a rejected note keeps the reason visible until it is corrected",async ({page}) => {
  await page.route("**/api/v1/study/notes",r => {
    const draft = r.request().postDataJSON();
    if (draft.title === "Duplicate")
      return r.fulfill({status:409,json:{error:"You already have a note with this title."}});
    return r.fulfill({json:{note:{...original,version:5,revision:"r5",title:draft.title}}});
  });
  await page.goto(app);
  const title = page.getByRole("textbox",{name:"Title",exact:true});
  await title.fill("Duplicate");
  await expect(line(page)).toContainText("already have a note");
  await page.getByRole("button",{name:"New note",exact:true}).click();
  await expect(line(page)).toHaveCount(0);
  await page.getByRole("button",{name:"Duplicate",exact:true}).click();
  await expect(line(page)).toContainText("already have a note");
  await title.fill("Renamed");
  await expect(line(page)).toContainText("Synced to Google Drive");
});

for (const path of ["/notebook", "/notebook/app"]) {
  test("opening tags and editing a title reuse synced cards on " + path, async ({page}) => {
    const scans: string[] = [];
    const referring = {...original, source_key:"general:referring", title:"References", tags:["Research"],
      driveFileUrl:"https://drive.google.com/file/d/referring/view", markdown:"[[Test note]]"};
    let cards = 0;
    await page.route("**/api/v1/notebook/cards",r => {
      cards++;
      return r.fulfill({json:{keys:[key,referring.source_key],notes:[original,referring]}});
    });
    await page.route(/\/api\/v1\/notebook\/(tags|backlinks|links)\b/, r => {
      scans.push(r.request().url());
      return r.fulfill({status:504});
    });
    await page.route("**/api/v1/study/notes", r => r.fulfill({json:{note:{
      ...original, ...r.request().postDataJSON(), version:5, revision:"r5",
    }}}));
    await page.goto(path + link);
    const backlinks = page.getByRole("navigation",{name:"Backlinks"});
    await expect(backlinks.getByRole("button")).toHaveText("References");
    await editor(page).press("ControlOrMeta+End");
    await editor(page).pressSequentially(" [[ref");
    await expect(page.locator(".cm-tooltip-autocomplete")).toContainText("References");
    await editor(page).press("Escape");
    await page.getByLabel("Edit note tags").click();
    const tags = page.getByLabel("Tags separated by spaces");
    await tags.fill("rese");
    await expect(page.getByRole("option",{name:"Research"})).toBeVisible();
    await tags.press("Enter");
    await tags.press("Tab");
    await page.getByRole("textbox",{name:"Title",exact:true}).fill("A different title");
    await expect(backlinks).toHaveCount(0);
    await expect(line(page)).toContainText("Synced to Google Drive");
    expect(scans).toEqual([]);
    expect(cards).toBe(1);
  });
}

test("a failed Drive status read and a busy write recover without a false conflict", async ({page}) => {
  let checks = 0;
  const attempts: string[] = [];
  await page.route("**/api/v1/notebook/drive", r => ++checks === 1
    ? r.fulfill({status:500,body:"<html>Gateway error</html>"})
    : r.fulfill({json:{configured:true,connected:true,migrated:true}}));
  await page.route("**/api/v1/study/notes", r => {
    const {markdown} = r.request().postDataJSON();
    attempts.push(markdown);
    if (attempts.length === 1)
      return r.fulfill({status:503,json:{error:"Another notebook operation is in progress. Please retry."}});
    return r.fulfill({json:{note:{...original,markdown,version:5,revision:"r5"}}});
  });
  await page.goto(app);
  await editor(page).fill("Retained while busy");
  await expect(line(page)).toContainText("Retrying");
  await expect(line(page).locator("time")).toHaveCount(0);
  await expect.poll(() => checks).toBe(2);
  await expect(line(page)).toContainText("Synced to Google Drive", {timeout:9000});
  await expect(page.getByRole("button",{name:"Keep this version"})).toHaveCount(0);
  expect(attempts).toEqual(["Retained while busy","Retained while busy"]);
});
