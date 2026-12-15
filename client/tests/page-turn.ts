import { expect, type Page } from "@playwright/test";

export async function openMushafPage(page: Page, path: string) {
  await page.goto(path);
  // The server renders the opener before the client wires up page turns.
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
}

export async function expectPageTurn(page:Page, direction:"left"|"right", single = false) {
  const frame = await page.waitForFunction(() => {
    const layer = document.querySelector<HTMLElement>("[data-page-turn]");
    if (!layer) return;
    const animations = layer.getAnimations({subtree:true}).filter(a => a.effect instanceof KeyframeEffect);
    if (animations.length < 2) return;
    return {
      direction:layer.dataset.pageTurn,
      single:layer.hasAttribute("data-single"),
      interactive:!layer.inert || !!layer.querySelector("[id]"),
      steps:animations.map(a => {
        const effect = a.effect as KeyframeEffect;
        const {delay, duration} = effect.getTiming();
        return {delay, duration, frames:effect.getKeyframes().map(f => f.transform)};
      }),
    };
  });
  const motion = await frame.jsonValue();
  expect(motion.direction).toBe(direction);
  expect(motion.single).toBe(single);
  expect(motion.interactive).toBe(false);
  const [lift, land] = motion.steps;
  expect(lift.delay).toBe(0);
  expect(land.delay).toBe(lift.duration);
  expect(Number(land.duration) + land.delay).toBe(420);
  expect(lift.frames[1]).toContain(direction === "right" ? "rotateY(88deg)" : "rotateY(-88deg)");
  expect(land.frames[0]).toContain(direction === "right" ? "rotateY(-88deg)" : "rotateY(88deg)");
  await expect(page.locator("[data-page-turn]")).toHaveCount(0);
}
