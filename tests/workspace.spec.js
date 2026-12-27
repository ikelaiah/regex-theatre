import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

test.beforeEach(async ({ page, context }) => {
  await context.setOffline(true);
  await page.goto(pathToFileURL("regex-theatre.html").href);
});

test("replacement preview, tokens, deletion and clean standalone download", async ({
  page,
}, testInfo) => {
  await page.click("[data-mode=replace]");
  await page.click("#replaceSample");
  await expect(page.locator("#output")).toHaveText("Jane Smith\nSam Chen");
  await expect(page.locator("#output mark")).toHaveCount(2);
  await page.fill("#template", "private-data<$2>");
  await expect(page.locator("#output")).toContainText("private-data<Jane>");
  const download = page.waitForEvent("download");
  await page.click("#download");
  const file = testInfo.outputPath("fresh.html");
  await (await download).saveAs(file);
  expect(await readFile(file, "utf8")).not.toContain("private-data");
  await page.fill("#template", "");
  await expect(page.locator("#output")).toHaveText("");
  await page.locator("#substitutions button").first().click();
  await expect(page.locator("#output")).toHaveText("Smith, Jane\nChen, Sam");
  await page.goto(pathToFileURL(file).href);
  await page.click("[data-mode=replace]");
  await expect(page.locator("#template")).toHaveValue("");
  await page.click("#replaceSample");
  await expect(page.locator("#output")).toContainText("Jane Smith");
});
test("case editing, live results, debugging and Trace", async ({ page }) => {
  await page.click("[data-mode=suite]");
  await page.click("#suiteSample");
  await expect(page.locator("#suiteStatus")).toHaveText(
    "1 failed · 5 of 6 passed",
  );
  const last = page.locator(".caseRow").last();
  await last.getByText("Investigate").click();
  await expect(page.locator("#subject")).toHaveValue("ORD-12345");
  await expect(page.locator(".reason")).toBeVisible();
  await page.click("[data-mode=suite]");
  await last.getByText("Trace").click();
  await expect(page.locator("#timeline")).toBeVisible();
  await page.click("[data-mode=suite]");
  await last.locator("textarea").first().fill("ORD-1234");
  await expect(page.locator("#suiteStatus")).toHaveText("6 of 6 passed");
  await last.getByText("Duplicate").click();
  await expect(page.locator("#suiteStatus")).toHaveText("7 of 7 passed");
  await last.getByText("Remove").click();
  await page.click("#addCase");
  await last.locator("select").selectOption("none");
  await expect(page.locator("#suiteStatus")).toHaveText("7 of 7 passed");
  await page.fill("#pattern", "^x$");
  await expect(page.locator("#suiteStatus")).toHaveText(
    "5 failed · 2 of 7 passed",
  );
});
test("JSON round trip and safe invalid import", async ({ page }, testInfo) => {
  await page.click("[data-mode=suite]");
  await page.click("#suiteSample");
  const wait = page.waitForEvent("download");
  await page.click("#exportSuite");
  const file = testInfo.outputPath("suite.json");
  await (await wait).saveAs(file);
  const data = JSON.parse(await readFile(file, "utf8"));
  expect(data.cases).toHaveLength(6);
  expect(data).not.toHaveProperty("subject");
  await page.reload();
  await page.click("[data-mode=suite]");
  await expect(page.locator(".caseRow")).toHaveCount(0);
  await page.setInputFiles("#suiteFile", file);
  await expect(page.locator("#suiteStatus")).toHaveText(
    "1 failed · 5 of 6 passed",
  );
  await page.setInputFiles("#suiteFile", {
    name: "broken.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"version":1}'),
  });
  await expect(page.locator("#fileMessage")).toContainText("Import failed");
  await expect(page.locator(".caseRow")).toHaveCount(6);
  expect(
    await page.evaluate(() => [localStorage.length, sessionStorage.length]),
  ).toEqual([0, 0]);
});
test("compare the same cases with both patterns and swap on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 830 });
  await page.click("[data-mode=suite]");
  await page.click("#suiteSample");
  await page.click("#compareToggle");
  await page.fill("#patternB", String.raw`^ORD-(?<id>\d{4,5})$`);
  await page.fill("#compareSubject", "ORD-12345");
  await expect(page.locator("#comparisonCases")).toContainText(
    "B · 6 of 6 passed",
  );
  await expect(page.locator("#comparisonReport")).toContainText(
    "positions differ",
  );
  await expect(page.locator("#comparisonReport")).toContainText("ORD-12345");
  await page.click("#swapPatterns");
  await expect(page.locator("#suiteStatus")).toContainText(
    "B · 1 failed · 5 of 6 passed",
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    375,
  );
  await page.fill("#patternB", "[");
  await expect(page.locator("#comparisonReport")).toContainText("Invalid");
});
test("compare from Performance, change flags and inspect capture differences", async ({
  page,
}) => {
  await page.click("#performanceTab");
  await page.getByText("Compare with another expression").click();
  await page.click("#compareSample");
  await expect(page.locator("#comparisonReport")).toContainText(
    "positions differ",
  );
  await page.fill("#flagsB", "");
  await expect(page.locator("#comparisonReport")).toContainText(
    "captures agree",
  );
  await page.fill("#patternB", String.raw`\d{4}-\d{2}-\d{2}`);
  await expect(page.locator("#comparisonReport")).toContainText(
    "captures differ",
  );
  await expect(page.locator("#comparisonReport")).toContainText("Group 1");
});
