import { test, expect } from "@playwright/test";
import { pathToFileURL } from "node:url";
import { readFile, copyFile } from "node:fs/promises";
test.beforeEach(async ({ page, context }) => {
  await context.setOffline(true);
  await page.goto(pathToFileURL("regex-theatre.html").href);
});
async function download(page) {
  const ready = page.waitForEvent("download");
  await page.getByText("Download report", { exact: true }).click();
  const path = await (await ready).path();
  return { path, data: await readFile(path, "utf8") };
}
test("suite coverage connects source, railroad, case numbers and generation", async ({
  page,
}) => {
  await page.click("[data-mode=suite]");
  await page.click("#suiteSample");
  await page.fill("#pattern", "^(?:ORD|INV|PO)-(?<id>\\d{4})$");
  await page.click("#coverage");
  await expect(page.locator(".cueList button")).toHaveCount(4);
  await page.locator(".cuePattern button").filter({ hasText: "ORD" }).click();
  await expect(page.locator(".cueDetail")).toContainText("Matched in 1");
  await page.locator(".cueRail .stop.missed").first().click();
  await expect(page.locator(".cueDetail")).toContainText("Attempted only");
  await page.locator(".cueList button").filter({ hasText: "PO" }).click();
  await page.getByText("Generate edge cases", { exact: true }).click();
  await expect(page.locator("#coachBody")).toContainText("PO-1111");
  await expect(page.locator("#coachBody")).toContainText("Full-width digits");
});
test("mobile replacement debugging, expected output and editable saved assertion", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.click("[data-mode=replace]");
  await page.click("#replaceSample");
  await page.click("#debugReplace");
  await expect(page.locator("#workshopBody mark").first()).toHaveText("Jane");
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.locator(".cueDetail").first()).toContainText("Literal");
  await page.getByLabel("Go to match").selectOption("Match 2");
  await expect(page.locator("#workshopBody mark").first()).toHaveText("Sam");
  expect(
    await page
      .locator("#workshop")
      .evaluate((n) => n.scrollWidth <= n.clientWidth),
  ).toBe(true);
  await page.getByText("Add output test").click();
  await expect(page.locator("#suiteStatus")).toContainText("1 of 1");
  await page.locator(".caseRow .expectFields textarea").first().fill("$1");
  await expect(page.locator("#suiteStatus")).toContainText("1 failed");
});
test("offline reports require opt-in and render hostile strings as text", async ({
  page,
  context,
}) => {
  await page.fill("#pattern", "(.+)");
  await page.fill(
    "#subject",
    "privateID ~~~~ </pre><script>window.bad=1</script>",
  );
  await page.click("#toolsToggle");
  await page.click("#report");
  await expect(page.locator(".reportPreview")).toContainText("Coverage");
  const md = await download(page);
  expect(md.data).not.toContain("privateID");
  expect(md.data).toContain("Start →");
  await page.getByLabel("Report format").selectOption("HTML");
  expect((await download(page)).data).not.toContain("privateID");
  await page.getByLabel("Private inputs and values").check();
  const html = await download(page);
  expect(html.data).toContain("privateID");
  const tab = await context.newPage();
  await copyFile(html.path, html.path + ".html");
  await tab.goto(pathToFileURL(html.path + ".html").href);
  await expect(tab.locator("svg")).toHaveCount(1);
  await expect(tab.locator("body")).toContainText("privateID");
  await expect(tab.locator("script")).toHaveCount(0);
  expect(html.data).not.toContain("<script>");
  expect(html.data).toContain("<svg");
});
test("refactoring checks preserve A and stage a reviewed edit in B", async ({
  page,
}) => {
  await page.fill("#pattern", "cat|car");
  await page.fill("#subject", "cat car");
  await page.click("#lintToggle");
  await expect(page.locator(".impact")).toContainText("Verified by rule");
  await page.getByText("Check impact", { exact: true }).click();
  await expect(page.locator(".impact")).toContainText(
    "No differences observed",
  );
  await page.getByText("Try in Compare", { exact: true }).click();
  await expect(page.locator("#patternB")).toHaveValue("ca[tr]");
  await expect(page.locator("#pattern")).toHaveValue("cat|car");
});
