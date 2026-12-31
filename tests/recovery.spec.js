import { test, expect } from "@playwright/test";
import { pathToFileURL } from "node:url";

test.beforeEach(async ({ page, context }) => {
  await context.setOffline(true);
  await page.goto(pathToFileURL("regex-theatre.html").href);
});

test("searching and browsing examples keeps one reversible local draft", async ({
  page,
}) => {
  await page.fill("#pattern", "🦊+");
  await page.fill("#subject", "fox\n🦊🦊");
  await page.click("#flags");
  await page.click("[data-flag=i]");
  await page.keyboard.press("Escape");
  await page.click("#examples");
  await page.fill("#sampleSearch", "nothinglikeit");
  await expect(page.locator("#noSamples")).toBeVisible();
  await page.fill("#sampleSearch", "greedy");
  await page.press("#sampleSearch", "Enter");
  await expect(page.locator("#pattern")).toHaveValue("a+ab");
  await page.click("#examples");
  await page.getByText("Dates", { exact: true }).click();
  await page.click("#restore");
  await expect(page.locator("#subject")).toHaveValue("fox\n🦊🦊");
  await expect(page.locator("#pattern")).toHaveValue("🦊+");
  await expect(page.locator("#flags code")).toHaveText("gi");
  await page.click("#restore");
  await expect(page.locator("#pattern")).toHaveValue(/year/);
  page.once("dialog", (dialog) => dialog.accept());
  await page.click("#historyButton");
  await page.locator(".draftActions button:last-child").first().click();
  await page.click("#closeHistory");
  await expect(page.locator("#restore")).toBeHidden();
});
test("clear supports both keyboard and visible undo", async ({ page }) => {
  const value = "custom\nمرحبا 🙂";
  await page.fill("#subject", value);
  await page.click("#clear");
  await page.keyboard.press("Control+z");
  await expect(page.locator("#subject")).toHaveValue(value);
  await page.click("#clear");
  await page.click("#undoClear");
  await expect(page.locator("#subject")).toHaveValue(value);
  await page.click("#clear");
  await page.fill("#subject", "new");
  await expect(page.locator("#undoClear")).toBeHidden();
});
test("recovery restores replacement, comparison and suite data", async ({
  page,
}) => {
  await page.click("[data-mode=replace]");
  await page.fill("#template", "$1!");
  await page.click("#replaceSample");
  await page.click("#restore");
  await expect(page.locator("#template")).toHaveValue("$1!");
  await page.click("[data-mode=investigate]");
  await page.click("#compareToggle");
  await page.fill("#patternB", "abc");
  await page.click("#compareSample");
  await page.click("#restore");
  await expect(page.locator("#patternB")).toHaveValue("abc");
  await page.click("#closeCompare");
  await page.click("[data-mode=suite]");
  await page.click("#addCase");
  await page.fill("#cases textarea", "saved case");
  const prompts = [];
  page.on("dialog", async (dialog) => {
    prompts.push(dialog.message());
    await dialog.accept();
  });
  await page.click("#suiteSample");
  expect(prompts).toHaveLength(1);
  await expect(page.locator(".caseRow")).toHaveCount(6);
  await page.click("#restore");
  await expect(page.locator(".caseRow")).toHaveCount(1);
  await expect(page.locator("#cases textarea")).toHaveValue("saved case");
});
test("invalid pattern identifies the unescaped opener and clears on repair", async ({
  page,
}) => {
  await expect(page.locator("#lintCount")).toHaveText("2 tips");
  await page.fill("#pattern", String.raw`\[[abc`);
  await expect(page.locator("#error")).toContainText("Add ]");
  await expect(page.locator("#error")).not.toContainText("/dg");
  await expect(page.locator("#pattern")).toHaveAttribute(
    "aria-describedby",
    "error",
  );
  await page.click("#error button");
  expect(
    await page.locator("#pattern").evaluate((el) => el.selectionStart),
  ).toBe(2);
  await page.fill("#pattern", "[abc]");
  await expect(page.locator("#pattern")).not.toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(page.locator("#error")).toBeEmpty();
});
test.describe("touch", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test("stage leads directly to working playback", async ({ page }) => {
    await page.tap("#openTrace");
    await expect(page.locator("#play")).toBeInViewport({ ratio: 1 });
    await expect(page.locator("#fragment")).toBeInViewport({ ratio: 1 });
    await page.tap("#play");
    await expect(page.locator("#position")).toContainText("Step 2 of");
    await page.tap("#play");
    await expect(page.locator("#play")).toHaveAttribute("aria-label", "Play");
    await page.tap("#matchesTab");
    await expect(page.locator("mark")).toHaveCount(3);
  });
});
