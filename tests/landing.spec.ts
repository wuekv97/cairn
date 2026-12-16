import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

for (const [width, height] of [
  [1440, 900],
  [390, 844],
]) {
  test("The alpine home, rate planner and direct navigation at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await expect(page).toHaveTitle("Cairn");
    await expect(page.locator(".figures dd").first()).toContainText("%");
    await page.evaluate(() => document.fonts.ready);
    await page.getByRole("button", { name: "Pause landscape" }).click();
    await expect(page.locator(".cloud").first()).toHaveCSS("animation-play-state", "paused");
    const wing = page.locator(".wing-strip").first();
    await expect(wing).toHaveCSS("animation-play-state", "paused");
    const poses = await wing.evaluate((strip) => {
      const beat = strip.getAnimations()[0];
      const timing = beat.effect!.getTiming();
      // Sample all six wing poses at their actual on-screen scale.
      const offsets = [0, 0.035, 0.09, 0.11, 0.13, 0.15];
      return offsets.map((fraction) => {
        beat.currentTime = (timing.delay ?? 0) + Number(timing.duration) * (1 + fraction);
        const frame = strip.getBoundingClientRect();
        const view = strip.closest("svg")!.getBoundingClientRect();
        return Math.round((view.x - frame.x) / view.width);
      });
    });
    expect(poses).toEqual([0, 1, 2, 3, 4, 5]);
    await page.getByRole("button", { name: "Play landscape" }).click();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(page.locator(".cloud").first()).toHaveCSS("animation-name", "none");
    await expect(wing).toHaveCSS("animation-name", "none");
    for (const selector of [".stones", ".pixel", ".lettering svg", ".cloud", ".bird svg"]) {
      const size = await page
        .locator(selector)
        .first()
        .evaluate((el) => {
          const sprite = el as SVGSVGElement;
          const rect = sprite.getBoundingClientRect();
          return [
            rect.width / sprite.viewBox.baseVal.width,
            rect.height / sprite.viewBox.baseVal.height,
          ];
        });
      expect(size[0]).toBeGreaterThanOrEqual(1);
      expect(size).toEqual([Math.round(size[0]), Math.round(size[0])]);
    }
    await expect(page.locator(".motion")).not.toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toEqual(width);
    if (process.env.CAPTURE === "1") {
      await page.mouse.move(0, 0);
      await page.screenshot({ path: "portfolio-assets/landing-" + width + ".png" });
    }
    await page.getByRole("link", { name: "How it works" }).last().click();
    await page.getByRole("button", { name: "Borrow", exact: true }).click();
    const outcome = page.locator(".result");
    await expect(outcome).toContainText("interest paid");
    await page.getByLabel("Amount").fill("0.0000001");
    await expect(page.getByRole("alert")).toBeVisible();
    await page.getByLabel("Amount").fill("100");
    await expect(outcome).toContainText("$6.80");
    await page.getByRole("button", { name: "30 days" }).click();
    await expect(outcome).toContainText("$0.55");
    await page.getByRole("button", { name: "Can I use real funds?" }).click();
    await expect(page.getByText(/freely mintable test assets/)).toBeVisible();
    const report = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(report.violations.map((v) => [v.id, v.nodes[0].html, v.nodes[0].failureSummary])).toEqual([]);
    await page.getByRole("banner").getByRole("button", { name: "Launch app" }).click();
    await expect(page).toHaveURL("/#/overview");
    await page.getByRole("button", { name: "Supply", exact: true }).click();
    await page.getByRole("button", { name: "Use local wallet" }).click();
    await expect(page.getByRole("dialog")).toHaveAccessibleName("Supply USDC");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Cairn home" }).click();
    await expect(page.locator("#market")).toBeVisible();
    await page.goBack();
    await expect(page).toHaveTitle("Overview · Cairn");
    await expect(page.getByRole("heading", { name: "Market overview" })).toBeVisible();
  });
}
test("Inspect history and explore the rate kink without changing the pool", async ({ page }) => {
  await page.goto("/#/overview");
  await page.getByRole("button", { name: "Anvil network details" }).click();
  await expect(page.getByRole("dialog")).toContainText("Simulated");
  await page.keyboard.press("Escape");
  await page.getByLabel("Chart metric").selectOption("supply");
  await page.getByRole("button", { name: "3D" }).click();
  const inspect = page.getByRole("slider", { name: /Inspect total supplied/i });
  await inspect.press("Home");
  await expect(page.locator(".quote")).toContainText("UTC");
  await page.getByLabel("Chart metric").selectOption("cash");
  await expect(page.getByRole("slider")).toHaveAccessibleName("Inspect available liquidity");
  await page.getByRole("button", { name: "Rate model" }).click();
  const model = page.getByRole("dialog");
  const slider = model.getByRole("slider");
  await slider.press("End");
  await expect(model.locator("dd").last()).toHaveText("68.00%");
  await slider.press("Home");
  await expect(model.locator("dd").last()).toHaveText("2.00%");
  await expect(model.locator("dd").first()).toHaveText("0.00%");
  await slider.press("ArrowRight");
  await expect(model.locator("dd").first()).toHaveText("0.0002%");
  await model.getByRole("button", { name: /Use current/ }).click();
  await expect(model.locator("dd").last()).toHaveText("6.80%");
  await page.keyboard.press("Escape");
  await expect(model).not.toBeVisible();
});
