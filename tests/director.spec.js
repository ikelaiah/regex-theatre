import { test, expect } from "@playwright/test";
import { pathToFileURL } from "node:url";
test.beforeEach(async ({ page, context }) => {
  await context.setOffline(true);
  await page.goto(pathToFileURL("regex-theatre.html").href);
});
test("plain English links phrases to source and inspects hidden characters offline", async ({
  page,
}) => {
  await page.fill("#pattern", "^(?<id>\\d{4})$");
  await page.click("#plainToggle");
  await page
    .locator("#phrases button")
    .filter({ hasText: "save the text as id" })
    .click();
  expect(
    await page
      .locator("#pattern")
      .evaluate((e) => e.value.slice(e.selectionStart, e.selectionEnd)),
  ).toBe("(?<id>\\d{4})");
  await page.fill("#subject", "😀\u200b\t \n\ufeff\u00a0");
  await page.click("#invisibleToggle");
  await page.locator("#glyphs button").filter({ hasText: "ZWSP" }).click();
  await expect(page.locator("#charDetail")).toContainText(
    "U+200B · \\u200B · UTF-16 offset 2",
  );
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#charDetail")).toContainText("Horizontal tab");
  await page.fill("#subject", "A".repeat(200) + "\ufeff");
  await page.click("#charNext");
  await expect(page.locator("#glyphs")).toHaveText("BOM");
  await page.click("#collapsePanel");
  await expect(page.locator("#plain")).toBeHidden();
});
test("history restores flags, keeps bookmarks, compares and clears", async ({
  page,
}) => {
  await page.fill("#pattern", "first");
  await page.click("#historyButton");
  await page.click("#versionsButton");
  await page.click("#bookmark");
  await page.click("#closeVersions");
  await page.click("#flags");
  await page.click("[data-flag=i]");
  await page.keyboard.press("Escape");
  await page.fill("#pattern", "second");
  await page.keyboard.press("Alt+h");
  await page.click("#undoVersion");
  await expect(page.locator("#pattern")).toHaveValue("first");
  await page.click("#undoVersion");
  await expect(page.locator("#flags code")).toHaveText("g");
  await page.click("#redoVersion");
  await expect(page.locator("#flags code")).toHaveText("gi");
  await page.selectOption("#versionA", "0");
  await page.click("#compareVersions");
  await expect(page.locator("#pattern")).toHaveValue("first");
  await expect(page.locator("#patternB")).toHaveValue("second");
  await expect(page.locator("#flagsB")).toHaveValue("gi");
  await page.click("#historyButton");
  await page.click("#versionsButton");
  await page.click("#clearVersions");
  await expect(page.locator("#versionList")).not.toContainText("first");
  await page.uncheck("#tracking");
  await page.click("#closeVersions");
  await page.fill("#pattern", "private");
  await page.click("#historyButton");
  await page.click("#versionsButton");
  await expect(page.locator("#versionList")).toHaveText("History is off.");
  await page.reload();
  await page.click("#historyButton");
  await page.click("#versionsButton");
  await expect(page.locator("#versionList")).not.toContainText("private");
});
test("visual diff shows regressions and newly accepted inputs", async ({
  page,
}) => {
  await page.click("[data-mode=suite]");
  await page.click("#suiteSample");
  await page.click("#compareToggle");
  await page.fill("#patternB", "^ORD-(?<id>\\d{4,5})$");
  await expect(page.locator("#patternDiff ins")).toHaveText(",5");
  await expect(page.locator("#suiteDiff")).toContainText("New match · Fixed");
  await page.click("#swapPatterns");
  await expect(page.locator("#suiteDiff")).toContainText(
    "Lost match · Regression",
  );
  await expect(page.locator("#patternDiff del")).toHaveText(",5");
});
test("Learn runs separate cases on mobile and focus exits via Escape", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 840 });
  await page.click("[data-mode=suite]");
  await page.click("#suiteSample");
  await page.click("[data-mode=learn]");
  await page.click("#startLesson");
  await page.click("#hint");
  await expect(page.locator("#lessonHints")).toContainText("Anchor");
  await page.click("#reveal");
  await page.click("#useSolution");
  await expect(page.locator("#lessonStatus")).toContainText("Complete");
  await page.selectOption("#lessonPicker", "5");
  await page.click("#startLesson");
  await expect(page.locator("#lessonStatus")).toContainText(
    "Nested repetition remains",
  );
  await page.click("#reveal");
  await page.click("#useSolution");
  await expect(page.locator("#lessonStatus")).toContainText("Complete");
  expect(
    await page.evaluate(() => document.body.scrollWidth <= innerWidth),
  ).toBe(true);
  await page.click("[data-mode=suite]");
  await expect(page.locator(".caseRow")).toHaveCount(6);
  await page.click("#focusMode");
  await expect(page.locator("#modes")).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(page.locator("#modes")).toBeVisible();
});
