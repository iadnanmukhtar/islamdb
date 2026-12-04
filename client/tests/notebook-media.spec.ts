import { expect, test } from "@playwright/test";

const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aO1sAAAAASUVORK5CYII=", "base64");
const drive = (id: string) => "https://drive.google.com/file/d/" + id + "/view#notebook-attachment";

test("paste, pick and drop attachments and edit their Markdown in place", async ({page}) => {
  const uploads: string[] = [];
  await page.route("**/api/v1/notebook/media?**", async route => {
    const name = new URL(route.request().url()).searchParams.get("name")!;
    uploads.push(name);
    expect(route.request().headers()["content-type"]).toBe("application/octet-stream");
    expect(route.request().postDataBuffer()?.length).toBeGreaterThan(0);
    await route.fulfill({json: {url: drive(name.startsWith("image") ? "pic" : "doc"), image: name.startsWith("image")}});
  });
  await page.route("**/api/v1/notebook/media/pic", route => route.fulfill({body: png, contentType:"image/png"}));
  await page.goto("/notebook?title=Attachments");
  const dialog = page.getByRole("dialog", {name:"Personal note"});
  await dialog.getByRole("button", {name:"Beta editor"}).click();
  const editor = dialog.getByRole("textbox", {name:"Live Markdown note"});
  await editor.evaluate(el => {
    const data = new DataTransfer();
    data.items.add(new File(["clipboard image"], "image.png", {type:"image/png"}));
    el.dispatchEvent(new ClipboardEvent("paste", {bubbles:true, cancelable:true, clipboardData:data}));
  });
  const image = editor.getByRole("img", {name:"image.png"});
  await expect(image).toHaveJSProperty("naturalWidth",1);
  await image.click();
  await expect(editor).toContainText("![image.png](" + drive("pic") + ")");
  await editor.fill("![image.png|50%x48px](" + drive("pic") + ")\nEnd");
  await expect(image).toHaveCSS("height","48px");
  await expect(image).toHaveAttribute("style",/width: 50%/);
  const chooser = page.waitForEvent("filechooser");
  await dialog.getByRole("button",{name:"Attach file",exact:true}).click();
  await (await chooser).setFiles({name:"Research notes.pdf", mimeType:"application/pdf",buffer:Buffer.from("file")});
  const tile = editor.getByRole("link",{name:"Research notes.pdf"});
  await expect(tile).toHaveCSS("display","inline-flex");
  await tile.click();
  await expect(editor).toContainText("[Research notes.pdf](" + drive("doc") + ")");
  await editor.evaluate(el => {
    const rect = el.getBoundingClientRect();
    const data = new DataTransfer();
    data.items.add(new File(["dropped file"], "drop.txt", {type:"text/plain"}));
    el.dispatchEvent(new DragEvent("drop",{dataTransfer:data,bubbles:true,cancelable:true,clientX:rect.left+3,clientY:rect.top+2}));
  });
  await expect(editor.getByRole("link",{name:"drop.txt"})).toBeVisible();
  const imageChooser = page.waitForEvent("filechooser");
  await dialog.getByRole("button",{name:"Upload image",exact:true}).click();
  await (await imageChooser).setFiles({name:"image-two.png",mimeType:"image/png",buffer:png});
  await expect(editor.getByRole("img",{name:"image-two.png"})).toHaveJSProperty("naturalWidth",1);
  await dialog.getByRole("button",{name:"Preview note",exact:true}).click();
  const preview = dialog.getByLabel("Note preview", {exact:true});
  await expect(preview.getByRole("img",{name:"image.png",exact:true})).toHaveCSS("height","48px");
  await expect(preview.getByRole("img",{name:"image-two.png"})).toHaveJSProperty("naturalWidth",1);
  await expect(preview.getByRole("link",{name:"Research notes.pdf"})).toHaveAttribute("href",drive("doc"));
  expect(uploads).toEqual(["image.png","Research notes.pdf","drop.txt","image-two.png"]);
});
