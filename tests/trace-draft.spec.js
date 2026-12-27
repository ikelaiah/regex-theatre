import { test, expect } from "@playwright/test";
import { pathToFileURL } from "node:url";

test.beforeEach(async ({ page, context }) => {
  await context.setOffline(true);
  await page.goto(pathToFileURL("regex-theatre.html").href);
  await expect(page.locator("mark")).toHaveCount(3);
});

test("Next match pauses, visits each success and follows seeking", async ({
  page,
}) => {
  await page.click("#openTrace");
  await page.click("#play");
  const jump = page.locator("#nextMatch");
  for (let n = 1; n <= 3; n++) {
    await jump.click();
    await expect(page.locator("#play")).toHaveAttribute("aria-label", "Play");
    await expect(page.locator("#event")).toHaveText("Match");
    await expect(page.locator("#guide")).toContainText("Match " + n + " found");
  }
  await expect(jump).toBeDisabled();
  await page.press("#timeline", "Home");
  await expect(jump).toBeEnabled();
  await page.click("#jump");
  await expect(page.locator("#event")).toContainText("Backtrack");
  await jump.click();
  await expect(page.locator("#guide")).toContainText("Match 1 found");
});

test("mobile jump handles no matches, empty matches and non-global mode", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 650 });
  await page.fill("#subject", "aa");
  await page.fill("#pattern", "z");
  await page.click("#openTrace");
  const jump = page.locator("#nextMatch");
  await expect(jump).toBeVisible();
  await expect(jump).toBeDisabled();
  await page.fill("#pattern", "(?=a)");
  await jump.click();
  await expect(page.locator("#guide")).toContainText(
    "position 0 (empty match). Cursor at 0",
  );
  await jump.click();
  await expect(page.locator("#guide")).toContainText(
    "position 1 (empty match). Cursor at 1",
  );
  await expect(jump).toBeDisabled();
  await page.click("#flags");
  await page.click("[data-flag=g]");
  await page.keyboard.press("Escape");
  await jump.click();
  await expect(jump).toBeDisabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
});

async function reload(page, cancel = false) {
  if (cancel) {
    const dialog = page.waitForEvent("dialog", { timeout: 4000 });
    await page.evaluate(() => {
      setTimeout(() => location.reload(), 0);
    });
    const d = await dialog;
    await d.dismiss();
    return [d.type()];
  }
  const prompts = [];
  const accept = async (d) => {
    prompts.push(d.type());
    await d.accept();
  };
  page.on("dialog", accept);
  await page.reload();
  page.off("dialog", accept);
  return prompts;
}

test("a real reload can be canceled or accepted, including with a hidden draft", async ({
  page,
}) => {
  await page.click("#pattern");
  await page.fill("#pattern", "abc");
  await page.fill("#subject", "abcdef");
  expect(await reload(page, true)).toEqual(["beforeunload"]);
  await expect(page.locator("#pattern")).toHaveValue("abc");
  await expect(page.locator("#subject")).toHaveValue("abcdef");
  await page.click("#examples");
  await page.getByText("Dates", { exact: true }).click();
  expect(await reload(page, true)).toEqual(["beforeunload"]);
  await page.click("#restore");
  await expect(page.locator("#subject")).toHaveValue("abcdef");
  expect(await reload(page)).toEqual(["beforeunload"]);
  await expect(page.locator("mark")).toHaveCount(3);
});

test("browsing, stepping and undoing an edit leave a clean page", async ({
  page,
}) => {
  await page.click("#examples");
  await page.getByText("Dates", { exact: true }).click();
  await page.click("#openTrace");
  await page.click("#nextMatch");
  await page.click("#clear");
  await page.click("#undoClear");
  expect(await reload(page)).toEqual([]);
});

test("only data included in a suite export is marked clean", async ({
  page,
}) => {
  await page.click("[data-mode=suite]");
  await page.click("#addCase");
  await page.fill("#cases textarea", "a");
  expect(await reload(page, true)).toEqual(["beforeunload"]);
  await Promise.all([
    page.waitForEvent("download"),
    page.click("#exportSuite"),
  ]);
  expect(await reload(page)).toEqual([]);
  await page.fill("#subject", "keep me");
  await page.click("[data-mode=suite]");
  await page.click("#suiteSample");
  await Promise.all([
    page.waitForEvent("download"),
    page.click("#exportSuite"),
  ]);
  expect(await reload(page, true)).toEqual(["beforeunload"]);
});

test("browsing preserves the original draft with other edited fields", async ({
  page,
}) => {
  await page.fill("#pattern", "my pattern");
  await page.click("[data-mode=replace]");
  await page.fill("#template", "my replacement");
  for (const name of ["Dates", "Hex colors"]) {
    await page.click("#examples");
    await page.getByText(name, { exact: true }).click();
  }
  await page.click("#restore");
  await expect(page.locator("#pattern")).toHaveValue("my pattern");
  await expect(page.locator("#template")).toHaveValue("my replacement");
  expect(await reload(page, true)).toEqual(["beforeunload"]);
});

test("keyboard stepping remains available after the final match jump", async ({
  page,
}) => {
  await page.click("#examples");
  await page.getByText("Missing digits", { exact: true }).click();
  await page.click("#openTrace");
  await expect(page.locator("#nextMatch")).toBeVisible();
  await page.press("#nextMatch", "Enter");
  await expect(page.locator("#nextMatch")).toBeDisabled();
  const timeline = page.locator("#timeline");
  await expect(timeline).toBeFocused();
  const at = Number(await timeline.inputValue());
  await page.keyboard.press("ArrowRight");
  await expect(timeline).toHaveValue(String(at + 1));
});
