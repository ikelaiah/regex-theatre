import { test, expect } from "@playwright/test";
import { pathToFileURL } from "node:url";
test.beforeEach(async ({ page, context }) => {
  await context.setOffline(true);
  await page.goto(pathToFileURL("regex-theatre.html").href);
});
test("linter selects the source and stages changes in Compare", async ({
  page,
}) => {
  await page.fill("#pattern", "^[A-z]+$");
  await page.click("#lintToggle");
  await expect(page.locator(".lintSpan")).toHaveText("A-z");
  await page.getByText("Select 2–5").click();
  expect(
    await page
      .locator("#pattern")
      .evaluate((e) => e.value.slice(e.selectionStart, e.selectionEnd)),
  ).toBe("A-z");
  await page.getByText("Try in Compare").click();
  await expect(page.locator("#patternB")).toHaveValue("^[A-Za-z]+$");
  await expect(page.locator("#pattern")).toHaveValue("^[A-z]+$");
  await page.click("#swapPatterns");
  await expect(page.locator("#pattern")).toHaveValue("^[A-Za-z]+$");
});
test("wrap selection, search reference and insert a Unicode property on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.fill("#pattern", "abcd");
  await page.locator("#pattern").evaluate((e) => e.setSelectionRange(1, 3));
  await page.click("#toolsToggle");
  await page.click("#builder");
  await page
    .locator(".catalog button")
    .filter({ hasText: "Non-capturing group" })
    .click();
  await expect(page.locator("#pattern")).toHaveValue("abcd");
  await page.locator(".lesson .primary").click();
  await expect(page.locator("#pattern")).toHaveValue("a(?:bc)d");
  await page.click("#toolsToggle");
  await page.click("#library");
  await page.fill("#coach input", "Unicode letter");
  await expect(page.locator(".lesson")).toContainText("雪");
  expect(
    await page
      .locator("#coach")
      .evaluate((e) => e.scrollWidth <= e.clientWidth),
  ).toBe(true);
  await page.getByText("Insert + enable u").click();
  await expect(page.locator("#pattern")).toHaveValue("a(?:bc)\\p{Letter}d");
  await expect(page.locator("#flags code")).toContainText("u");
});
test("review expected results, append selected cases, export TypeScript tests", async ({
  page,
}) => {
  await page.click("[data-mode=suite]");
  await page.click("#suiteSample");
  await page.click("#generate");
  const first = page.locator(".candidate label").first();
  await expect(first).toContainText("ORD-1111");
  await page
    .locator(".candidate select")
    .first()
    .selectOption({ label: "No match" });
  await page.getByText("Add selected (1)").click();
  await expect(page.locator("#suiteStatus")).toHaveText(
    "2 failed · 5 of 7 passed",
  );
  await page.click("#toolsToggle");
  await page.click("#exportCode");
  await page.getByLabel("Language", { exact: true }).selectOption("TypeScript");
  await expect(page.locator("#coach textarea")).toHaveValue(
    /input: string = "ORD-1111"/,
  );
  await expect(page.locator("#coach textarea")).toHaveValue(/Case 7 · none/);
});
