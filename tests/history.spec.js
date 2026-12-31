import { test, expect } from "@playwright/test";
import { pathToFileURL } from "node:url";

test.beforeEach(async ({ page, context }) => {
  await context.setOffline(true);
  await page.goto(pathToFileURL("regex-theatre.html").href);
  await expect(page.locator("mark")).toHaveCount(3);
  await page.evaluate(() =>
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (t) => {
          window.copied = JSON.parse(t);
        },
      },
    }),
  );
});
async function example(page, name) {
  await page.click("#examples");
  await page.getByText(name, { exact: true }).click();
}
test("copy previous and any earlier draft without interrupting Trace", async ({
  page,
}) => {
  await page.fill("#subject", "draft one");
  await example(page, "Optional plural");
  await page.fill("#subject", "draft two");
  await example(page, "Dates");
  await page.click("#openTrace");
  await page.click("#nextMatch");
  const before = await page.locator("#guide").textContent();
  const subject = await page.inputValue("#subject");
  const shortcut = page.locator("#copyPrevious");
  await shortcut.scrollIntoViewIfNeeded();
  const bounds = await shortcut.boundingBox();
  const stage = await page.locator("#openTrace").boundingBox();
  await shortcut.click();
  await expect(page.locator("#copyStatus")).toContainText("Copied draft #");
  expect(await page.locator("#openTrace").boundingBox()).toEqual(stage);
  expect(await shortcut.boundingBox()).toMatchObject({
    x: bounds.x,
    width: bounds.width,
  });
  expect(await page.evaluate(() => window.copied.subject)).toBe("draft two");
  await page.click("#historyButton");
  const first = page.locator("#draftList li").last();
  await first.getByText("Copy", { exact: true }).click();
  expect(await page.evaluate(() => window.copied.subject)).toBe("draft one");
  await page.keyboard.press("Escape");
  await expect(page.locator("#guide")).toHaveText(before);
  await expect(page.locator("#subject")).toHaveValue(subject);
  await page.click("#historyButton");
  await first.getByText("Restore").click();
  await expect(page.locator("#subject")).toHaveValue("draft one");
  await page.click("#restore");
  await expect(page.locator("#subject")).toHaveValue(subject);
  await expect(page.locator("#historyCount")).toHaveText("2");
});
test("manual snapshots include all editors and are independent of later edits", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 650 });
  await page.click("[data-mode=replace]");
  await page.fill("#template", "replacement");
  await page.click("[data-mode=investigate]");
  await page.click("#compareToggle");
  await page.fill("#patternB", "comparison");
  await page.click("#closeCompare");
  await page.click("[data-mode=suite]");
  await page.click("#addCase");
  await page.fill("#cases textarea", "case one");
  await page.click("#historyButton");
  await page.click("#keepDraft");
  await page.click("#keepDraft");
  await expect(page.locator("#draftList li")).toHaveCount(1);
  await page.click("#closeHistory");
  await page.fill("#cases textarea", "case two");
  await page.click("#copyPrevious");
  const draft = await page.evaluate(() => window.copied);
  expect(draft.replacement).toBe("replacement");
  expect(draft.comparison.pattern).toBe("comparison");
  expect(draft.cases[0].input).toBe("case one");
  await expect(page.locator("#cases textarea")).toHaveValue("case two");
  await page.click("#restore");
  await expect(page.locator("#cases textarea")).toHaveValue("case one");
  await page.click("#restore");
  await expect(page.locator("#cases textarea")).toHaveValue("case two");
});
test("capacity requires consent and canceled eviction keeps all drafts", async ({
  page,
}) => {
  for (let i = 0; i < 10; i++) {
    await page.fill("#subject", "version " + i);
    await page.click("#historyButton");
    await page.click("#keepDraft");
    await page.click("#closeHistory");
  }
  await page.fill("#subject", "other");
  page.once("dialog", (d) => d.dismiss());
  await example(page, "Dates");
  await expect(page.locator("#subject")).toHaveValue("other");
  await page.click("#historyButton");
  await expect(page.locator("#draftList li").last()).toContainText("version 0");
  page.once("dialog", (d) => d.accept());
  await page.click("#keepDraft");
  await expect(page.locator("#draftList li")).toHaveCount(10);
  await expect(page.locator("#draftList li").last()).toContainText("version 1");
  await expect(page.locator("#draftList li").first()).toContainText("other");
});
test("tools dismiss to the trigger and return focus after closing a tool", async ({
  page,
}) => {
  await page.click("#toolsToggle");
  await page.keyboard.press("Escape");
  await expect(page.locator("#toolsToggle")).toBeFocused();
  await page.click("#toolsToggle");
  await page.click("#library");
  await expect(page.locator("#coach")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#toolsToggle")).toBeFocused();
  await expect(page.locator("#toolsList")).toBeHidden();
});
test("denied clipboard keeps draft JSON available for manual copying", async ({
  page,
}) => {
  await page.evaluate(() => {
    navigator.clipboard.writeText = async () => {
      throw Error("denied");
    };
  });
  await page.fill("#subject", "<script>private</script>");
  await example(page, "Dates");
  const active = await page.inputValue("#subject");
  await page.click("#historyButton");
  await page.locator(".draftActions button").first().click();
  const json = await page.locator("dialog[open] article").textContent();
  expect(JSON.parse(json).subject).toBe("<script>private</script>");
  await page.keyboard.press("Escape");
  await expect(page.locator("#draftHistory")).toBeVisible();
  await page.click("#closeHistory");
  await expect(page.locator("#subject")).toHaveValue(active);
});
test("older unsaved drafts keep the refresh warning until the last one is discarded", async ({
  page,
}) => {
  await page.fill("#subject", "one");
  await example(page, "Dates");
  await page.fill("#subject", "two");
  await example(page, "Optional plural");
  await page.click("#historyButton");
  page.on("dialog", (d) => d.accept());
  const warned = () =>
    page.evaluate(
      () =>
        !window.dispatchEvent(new Event("beforeunload", { cancelable: true })),
    );
  const discard = page.locator(".draftActions button:last-child").first();
  await discard.click();
  expect(await warned()).toBe(true);
  await discard.click();
  expect(await warned()).toBe(false);
  await page.click("#closeHistory");
  await expect(page.locator("#recovery")).toBeHidden();
});
test("two kept versions skip the current one and preview replacement changes", async ({
  page,
}) => {
  await page.click("[data-mode=replace]");
  for (const value of ["one", "two"]) {
    await page.fill("#template", value);
    await page.click("#historyButton");
    await page.click("#keepDraft");
    await page.click("#closeHistory");
  }
  await page.click("#copyPrevious");
  expect(await page.evaluate(() => window.copied.replacement)).toBe("one");
  await expect(page.locator("#template")).toHaveValue("two");
  await page.click("#historyButton");
  const older = page.locator("#draftList li").last();
  await expect(older).toContainText("Replace with one");
  await older.locator("summary").click();
  await expect(older.locator("pre")).toContainText('"replacement": "one"');
  await page.click("#closeHistory");
  await page.click("#restore");
  await expect(page.locator("#template")).toHaveValue("one");
  await page.click("#restore");
  await expect(page.locator("#template")).toHaveValue("two");
});
test("suite import warns before skipping draft fields", async ({ page }) => {
  await page.fill("#subject", "before");
  await page.click("#copyWork");
  const draft = await page.evaluate(() => window.copied);
  await page.fill("#subject", "after");
  await page.click("[data-mode=suite]");
  await page.setInputFiles("#suiteFile", {
    name: "draft.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(draft)),
  });
  await expect(page.locator("#importSummary")).toContainText(
    "pattern, flags and cases",
  );
  await page.click("#cancelImport");
  await expect(page.locator("#subject")).toHaveValue("after");
});
