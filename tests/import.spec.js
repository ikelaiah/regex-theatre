import { test, expect } from "@playwright/test";
import { pathToFileURL } from "node:url";
import { readFile } from "node:fs/promises";
const url = pathToFileURL("regex-theatre.html").href;
const draft = {
  version: 1,
  pattern: "ID-(\\d+)",
  flags: "gi",
  subject: "ID-12\nid-34 🦊",
  replacement: "ticket $1\n",
  comparison: { pattern: "id-\\d{2}", flags: "gim" },
  cases: [
    { input: "ID-123", kind: "capture", group: "1", value: "123" },
    { input: "No IDs", kind: "none", group: "", value: "" },
  ],
};
const file = (data) => ({
  name: "show.json",
  mimeType: "application/json",
  buffer: Buffer.from(JSON.stringify(data)),
});
test.beforeEach(async ({ page, context }) => {
  await context.setOffline(true);
  await page.goto(url);
  await expect(page.locator("mark")).toHaveCount(3);
});
async function start(page) {
  await page.click("#historyButton");
  await page.click("#importDraft");
}
async function exported(page) {
  await page.click("#historyButton");
  const download = page.waitForEvent("download");
  await page.click("#exportDraft");
  const path = await (await download).path();
  await page.click("#closeHistory");
  return JSON.parse(await readFile(path, "utf8"));
}
test("paste restores all fields and keeps the prior unsaved work reversible", async ({
  page,
}) => {
  await page.fill("#subject", "original");
  await start(page);
  await page.fill("#draftText", JSON.stringify(draft));
  await page.click("#reviewJSON");
  await expect(page.locator("#subject")).toHaveValue("original");
  await expect(page.locator("#importFields")).toContainText("ticket $1");
  await page.click("#backImport");
  await expect(page.locator("#draftText")).toHaveValue(JSON.stringify(draft));
  await page.click("#reviewJSON");
  await page.click("#confirmImport");
  const status = await page.locator("#copyStatus").boundingBox();
  const history = await page.locator("#historyButton").boundingBox();
  expect(status.y).toBeGreaterThanOrEqual(history.y + history.height);
  await expect(page.locator("#count")).toHaveText("2");
  expect(await exported(page)).toEqual(draft);
  await page.click("#restore");
  await expect(page.locator("#subject")).toHaveValue("original");
  await page.click("#restore");
  expect(await exported(page)).toEqual(draft);
});
test("download round trip in fresh offline tab restores replacement, comparison, tests", async ({
  page,
  context,
}) => {
  await start(page);
  await page.setInputFiles("#draftFile", file(draft));
  await page.click("#confirmImport");
  const data = await exported(page);
  const fresh = await context.newPage();
  await fresh.setViewportSize({ width: 320, height: 650 });
  await fresh.goto(url);
  await start(fresh);
  await fresh.setInputFiles("#draftFile", file(data));
  await fresh.click("#confirmImport");
  await expect(fresh.locator("#subject")).toHaveValue(draft.subject);
  await fresh.click("[data-mode=replace]");
  await expect(fresh.locator("#template")).toHaveValue(draft.replacement);
  await expect(fresh.locator("#output")).toContainText("ticket 12");
  await fresh.click("[data-mode=suite]");
  await expect(fresh.locator("#suiteStatus")).toHaveText("2 of 2 passed");
  await fresh.click("#compareToggle");
  await expect(fresh.locator("#patternB")).toHaveValue(
    draft.comparison.pattern,
  );
  await expect(fresh.locator("#flagsB")).toHaveValue("gim");
  expect(await exported(fresh)).toEqual(draft);
  expect(
    await fresh.evaluate(() => [localStorage.length, sessionStorage.length]),
  ).toEqual([0, 0]);
});
for (const full of [true, false])
  test(
    "suite import " + (full ? "all fields" : "suite only"),
    async ({ page }) => {
      await page.fill("#subject", "retained");
      await page.click("[data-mode=suite]");
      await page.setInputFiles("#suiteFile", file(draft));
      await page.click(full ? "#confirmImport" : "#onlySuite");
      await expect(page.locator("#suiteStatus")).toHaveText("2 of 2 passed");
      await expect(page.locator("#subject")).toHaveValue(
        full ? draft.subject : "retained",
      );
      await expect(page.locator("#template")).toHaveValue(
        full ? draft.replacement : "",
      );
    },
  );
test("invalid or incomplete imports never mutate editors or history", async ({
  page,
}) => {
  await page.fill("#subject", "untouched");
  await start(page);
  for (const data of [
    "{",
    JSON.stringify({ ...draft, comparison: null }),
    JSON.stringify({ ...draft, cases: [{}] }),
    JSON.stringify({ ...draft, subject: 123 }),
    JSON.stringify({ version: 2, pattern: "a", flags: "", cases: [] }),
  ]) {
    await page.fill("#draftText", data);
    await page.click("#reviewJSON");
    await expect(page.locator("#importError")).not.toBeEmpty();
    await expect(page.locator("#confirmImport")).toBeHidden();
  }
  await page.setInputFiles(
    "#draftFile",
    file({ ...draft, subject: "<img src=x onerror=alert(1)>" }),
  );
  await expect(page.locator("#importFields img")).toHaveCount(0);
  await page.click("#cancelImport");
  await page.click("#closeHistory");
  await expect(page.locator("#subject")).toHaveValue("untouched");
  await expect(page.locator("#historyCount")).toBeEmpty();
});

test("unfinished comparison flags round trip without running until repaired", async ({
  page,
}) => {
  await page.click("#compareToggle");
  await page.fill("#patternB", "[a-z]");
  await page.fill("#flagsB", "gg");
  const data = await exported(page);
  await page.fill("#flagsB", "g");
  await start(page);
  await page.setInputFiles("#draftFile", file(data));
  await expect(page.locator("#importScope")).toContainText("Fix Flags B");
  await page.click("#confirmImport");
  await expect(page.locator("#flagsB")).toHaveValue("gg");
  await expect(page.locator("#comparisonReport")).toContainText("Fix Flags B");
  await expect(page.locator("#swapPatterns")).toBeDisabled();
  await page.fill("#flagsB", "g");
  await expect(page.locator("#swapPatterns")).toBeEnabled();
  await expect(page.locator("#comparisonReport table").first()).toBeVisible();
});

test("review accepts pasted suites and shows each case and expectation", async ({
  page,
}) => {
  const suite = {
    version: 1,
    pattern: draft.pattern,
    flags: draft.flags,
    cases: draft.cases,
  };
  await page.fill("#subject", "unchanged");
  await start(page);
  await page.fill("#draftText", JSON.stringify(suite));
  await page.click("#reviewJSON");
  await page.locator("#importFields summary").click();
  await expect(page.locator("#importFields")).toContainText("Capture 1");
  await page.click("#onlySuite");
  await expect(page.locator("#suiteStatus")).toHaveText("2 of 2 passed");
  await expect(page.locator("#subject")).toHaveValue("unchanged");
});
test("long values are expandable and hidden fields are cleared on cancel", async ({
  page,
}) => {
  await start(page);
  const subject = "a".repeat(150) + " last";
  await page.setInputFiles(
    "#draftFile",
    file({
      ...draft,
      subject,
      replacement: "Empty",
      comparison: { pattern: "", flags: "" },
    }),
  );
  await page.getByRole("button", { name: "Show all · Test string" }).click();
  await expect(page.locator("#importFields")).toContainText(subject);
  await expect(page.locator("#importFields em")).toHaveText("(empty)");
  await page.keyboard.press("Escape");
  await expect(page.locator("#importFields")).toBeEmpty();
  await expect(page.locator("#draftHistory")).toBeVisible();
});
test("browsing a lesson after import keeps the imported draft and the former workspace", async ({
  page,
}) => {
  await page.fill("#subject", "previous edits");
  await start(page);
  await page.setInputFiles("#draftFile", file(draft));
  await page.click("#confirmImport");
  await page.click("#examples");
  await page.getByText("Dates", { exact: true }).click();
  await page.click("#restore");
  await expect(page.locator("#subject")).toHaveValue(draft.subject);
  await page.click("#historyButton");
  await expect(page.locator("#draftList")).toContainText("previous edits");
});
test("review is the confirmation for replacing a suite, including on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click("[data-mode=suite]");
  await page.click("#suiteSample");
  await page.setInputFiles("#suiteFile", file(draft));
  await page.click("#onlySuite");
  await expect(page.locator("#suiteStatus")).toHaveText("2 of 2 passed");
  await page.click("#restore");
  await expect(page.locator(".caseRow")).toHaveCount(6);
});

test("inspecting B preserves a clean draft and exports edits in their original slots", async ({
  page,
}) => {
  const input = { ...draft, subject: draft.cases[0].input };
  await start(page);
  await page.fill("#draftText", JSON.stringify(input));
  await page.click("#reviewJSON");
  await page.click("#confirmImport");
  await page.click("[data-mode=suite]");
  await page.click("#compareToggle");
  await page.locator(".caseRow").first().getByText("Investigate B").click();
  await expect(page.locator("#draftNotice")).toBeHidden();
  expect(await exported(page)).toEqual(input);
  await page.fill("#pattern", "changed");
  await expect(page.locator("#draftNotice")).toBeVisible();
  expect(await exported(page)).toEqual({
    ...input,
    comparison: { ...input.comparison, pattern: "changed" },
  });
  await page.click("#returnSuite");
  await expect(page.locator("#pattern")).toHaveValue(input.pattern);
  await expect(page.locator("#patternB")).toHaveValue("changed");
});
