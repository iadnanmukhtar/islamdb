import { expect, test } from "@playwright/test";

// A seekable recording lets Chrome deliver real media events at each repeat.
function silentRecording(seconds: number) {
  const samples = 8000 * seconds;
  const wav = Buffer.alloc(44 + samples, 128);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + samples, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(8000, 28);
  wav.writeUInt16LE(1, 32);
  wav.writeUInt16LE(8, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(samples, 40);
  return "data:audio/wav;base64," + wav.toString("base64");
}

for (const study of [false, true]) {
  test("Loop follows the recited ayah in " + (study ? "Study" : "the Mushaf"), async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 650 });
    await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
    const url = silentRecording(4);
    await page.route("**/quran-audio/passage?**", route => route.fulfill({ json: {
      audio: [1, 2, 3].map((ayah, i) => ({
        verseKey: "1:" + ayah, url, startMs: 200 + 1000 * i, endMs: 1200 + 1000 * i,
      })),
    }}));
    await page.goto(study ? "/quran/1/1" : "/quran/page/1?ayah=1:3", {waitUntil: "networkidle"});
    await page.getByRole("button", {name: study ? "Play subsection" : "Play page", exact: true}).first().click();
    await page.getByRole("button", {name: "Repeat Quran passage"}).click();
    const active = (ayah: number) => page.locator(study
      ? `.quran-study-translation-verse[data-study-ayah="1:${ayah}"].ayah-hover-pair`
      : `.quran-mushaf-word[data-ayah="1:${ayah}"].quran-study-selected`).first();
    for (const ayah of [2, 3, 1, 2]) {
      await expect(active(ayah)).toBeVisible();
      await expect.poll(() => active(ayah).evaluate(el => {
        const top = el.getBoundingClientRect().top;
        const header = document.querySelector(".unlocked-header")!.getBoundingClientRect();
        return top >= header.bottom && top < innerHeight;
      })).toBe(true);
      if (ayah === 3) await page.evaluate(() => window.scrollBy(0, 350));
    }
  });
}
