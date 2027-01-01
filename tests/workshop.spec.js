import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
const file = (name, text) => ({
  name,
  mimeType: "text/plain",
  buffer: Buffer.from(text),
});
test.beforeEach(async ({ page, context }) => {
  await context.setOffline(true);
  await page.goto(pathToFileURL("regex-theatre.html").href);
});
test("local files, line and whole-file scans, filters and safe export", async ({
  page,
}, testInfo) => {
  await page.fill("#pattern", "ERROR");
  await page.click("[data-mode=files]");
  await page.setInputFiles("#fileInput", [
    file("=unsafe.log", "INFO hello\r\nERROR bad\nERROR next"),
    file("b.log", "WARN hi"),
  ]);
  await page.click("#runFiles");
  await expect(page.locator("#fileStatus")).toContainText("2 of 2");
  await expect(page.locator("#fileResults tbody tr")).toHaveCount(2);
  await expect(page.locator("#fileResults")).toContainText("ERROR bad");
  await page.selectOption("#fileResults select:first-of-type", {
    label: "Non-matches",
  });
  await expect(page.locator("#fileResults")).toContainText("WARN hi");
  const download = page.waitForEvent("download");
  await page.locator("#fileResults .primary").click();
  const output = testInfo.outputPath("file.csv");
  await (await download).saveAs(output);
  expect(await readFile(output, "utf8")).toContain("'=unsafe.log");
  await page.selectOption("#fileMode", "whole");
  await page.click("#runFiles");
  await expect(page.locator("#fileResults tbody tr")).toHaveCount(2);
  await page.click("#clearFiles");
  await expect(page.locator("#fileResults")).toBeEmpty();
});
test("file scan cancellation, timeout recovery and invalid file limits", async ({
  page,
}) => {
  await page.click("[data-mode=files]");
  await page.setInputFiles(
    "#fileInput",
    Array.from({ length: 11 }, (_, i) => file(i + ".txt", "a")),
  );
  await expect(page.locator("#fileStatus")).toContainText("10 files");
  await page.fill("#pattern", "(a+)+$");
  await page.setInputFiles(
    "#fileInput",
    file("sample.txt", "a".repeat(45) + "!"),
  );
  await page.click("#runFiles");
  await page.click("#cancelFiles");
  await expect(page.locator("#fileStatus")).toContainText("Canceled");
  await page.click("#runFiles");
  await expect(page.locator("#fileList")).toContainText("Timed out");
  await page.fill("#pattern", "a+");
  await page.click("#runFiles");
  await expect(page.locator("#fileStatus")).toContainText("1 of 1");
});
test("capture table locates sorted matches and exports null groups", async ({
  page,
}, testInfo) => {
  await page.fill("#pattern", "(?<key>[A-Z])(?<value>\\d+)?");
  await page.fill("#subject", "Z2 A");
  await expect(page.locator("#count")).toHaveText("2");
  await page.click("#captures");
  const modal = page.locator("#workshop");
  await expect(modal).toContainText("Unmatched");
  await modal.locator('[title="Sort by $1 · key"]').click();
  await expect(modal.locator("tbody tr").first()).toContainText("Unmatched");
  await modal.getByLabel("Export format").selectOption("JSON");
  const download = page.waitForEvent("download");
  await modal.locator(".primary").click();
  const out = testInfo.outputPath("capture.json");
  await (await download).saveAs(out);
  expect(JSON.parse(await readFile(out, "utf8"))[0]["$2 · value"]).toBeNull();
  await modal.locator("tbody tr").first().locator("button").first().click();
  expect(
    await page
      .locator("#subject")
      .evaluate((s) => s.value.slice(s.selectionStart, s.selectionEnd)),
  ).toBe("A");
});
test("commands, recipes, mobile and clearing a dirty session", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 840 });
  await page.keyboard.press("Control+k");
  await page.fill("#workshopBody input", "recipes");
  await page.keyboard.press("Enter");
  await expect(page.locator(".recipeChoices button")).toHaveCount(40);
  await page.fill("#workshopBody input", "IPv4");
  await page.locator(".recipeDetail").getByText("Test Suite").click();
  await expect(page.locator("#suiteStatus")).toContainText("2 of 2");
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(375);
  await page.fill("#pattern", "private-data");
  page.once("dialog", (d) => d.accept());
  await Promise.all([page.waitForEvent("load"), page.click("#clearSession")]);
  await expect(page.locator("#pattern")).not.toHaveValue("private-data");
  await expect(page.locator(".caseRow")).toHaveCount(0);
  await page.click("#historyButton");
  await expect(page.locator("#capacity")).toHaveText("0 of 10");
  await expect(page.locator("#draftList")).not.toContainText("private-data");
});
test("checks linter impact without changing the original pattern", async ({
  page,
}) => {
  await page.fill("#pattern", "^[A-z]+$");
  await page.fill("#subject", "a_b");
  await page.click("#lintToggle");
  await page.getByText("Check impact", { exact: true }).click();
  await expect(page.locator(".impact")).toContainText(
    "Match positions or counts change",
  );
  await expect(page.locator("#pattern")).toHaveValue("^[A-z]+$");
});
test("recipe comparison preserves A and uses recipe flags on B", async ({
  page,
}) => {
  await page.fill("#pattern", "abc");
  await page.click("#toolsToggle");
  await page.click("#recipes");
  await page.fill("#workshopBody input", "Unicode letters");
  await page
    .locator(".recipeDetail")
    .getByText("Compare", { exact: true })
    .click();
  await expect(page.locator("#pattern")).toHaveValue("abc");
  await expect(page.locator("#patternB")).toHaveValue("^\\p{Letter}+$");
  await expect(page.locator("#flagsB")).toHaveValue("u");
});
test("file data stays out of offline downloads and draft exports", async ({
  page,
}, testInfo) => {
  await page.click("[data-mode=files]");
  await page.setInputFiles(
    "#fileInput",
    file("private-name.log", "confidential-payload"),
  );
  await page.fill("#pattern", ".+");
  await page.click("#runFiles");
  await expect(page.locator("#fileResults")).toContainText(
    "confidential-payload",
  );
  for (const id of ["download", "exportDraft"]) {
    if (id === "exportDraft") await page.click("#historyButton");
    const wait = page.waitForEvent("download");
    await page.click("#" + id);
    const dest = testInfo.outputPath(id);
    await (await wait).saveAs(dest);
    const text = await readFile(dest, "utf8");
    expect(text).not.toContain("confidential-payload");
    expect(text).not.toContain("private-name.log");
  }
});
