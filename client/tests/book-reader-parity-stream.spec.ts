import { expect, test } from "@playwright/test";

test("chapter-owned history passages join neighboring sections in source order", async ({ request }) => {
  const read = async (path: string) => {
    const response = await request.get("/api/v1/pages" + path);
    expect(response.ok()).toBe(true);
    return response.json();
  };
  const section = await read("/history/2/17");
  expect(section.items.at(-1).num).toBe("766");
  const middle = await read(section.next);
  expect(middle.items.map((r: {num: string}) => r.num)).toEqual(["767", "768"]);
  expect(middle.previous).toBe("/history/2/17");
  const next = await read(middle.next);
  expect(next.items[0].num).toBe("769");
  expect(next.previousStream).toBe(section.next);
  const detail = await read("/history:768");
  expect(detail.context[0].href).toBe(section.next);
  const small = await read(section.next + "&limit=1");
  expect((await read(small.next)).items[0].num).toBe("768");
});
