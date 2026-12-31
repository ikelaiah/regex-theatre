import { test, expect } from "@playwright/test";
import { pathToFileURL } from "node:url";

test.beforeEach(async ({ page, context }) => {
  await context.setOffline(true);
  await page.goto(pathToFileURL("regex-theatre.html").href);
  await expect(page.locator("mark")).toHaveCount(3);
});

async function example(page, name) {
  await page.click("#examples");
  await page.getByText(name, { exact: true }).click();
}
test("partial ID lesson opens from Trace and clears on edit", async ({
  page,
}) => {
  await page.click("#openTrace");
  await example(page, "Missing digits");
  await expect(page.locator("#matchesTab")).toHaveAttribute(
    "aria-selected",
    "true",
  );
  const lesson = page.getByText("Why ID-12 fails");
  await expect(lesson).toBeVisible();
  await expect(page.locator(".reason")).toContainText("2 of 4");
  await page.fill("#subject", "ID-1234 and ID-1234");
  await expect(page.locator("#count")).toHaveText("2");
  await expect(lesson).toHaveCount(0);
});
test("wrapped phone editor exposes clipped suffix and updates errors", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await example(page, "Wrong date separator");
  await page.click("#overflowHint");
  const editor = page.locator("#wholePattern");
  await expect(editor).toHaveValue(await page.inputValue("#pattern"));
  await editor.fill("(");
  await expect(page.locator("#wideError")).toContainText("Invalid pattern");
  await editor.fill("cat\ndog");
  await page.click("#donePattern");
  await expect(page.locator("#pattern")).toHaveValue("cat\\ndog");
  await expect(page.locator("#count")).toHaveText("0");
});
test("checking, invalid, empty and no hits have distinct states", async ({
  page,
}) => {
  await page.click("#openTrace");
  expect(
    await page.locator("#pattern").evaluate((el) => {
      el.value = "(";
      el.dispatchEvent(new Event("input"));
      return document.querySelector("#count").textContent;
    }),
  ).toBe("…");
  await expect(page.locator("#count")).toHaveText("—");
  await expect(page.locator("#traceTab")).toBeDisabled();
  await expect(page.locator("#openTrace")).toBeDisabled();
  await page.press("#matchesTab", "ArrowRight");
  await expect(page.locator("#performanceTab")).toBeFocused();
  await page.click("#error button");
  expect(
    await page
      .locator("#pattern")
      .evaluate((el) => el.selectionEnd - el.selectionStart),
  ).toBe(1);
  await page.fill("#pattern", "");
  await expect(page.locator("#error")).toContainText("Enter a pattern");
  await page.fill("#pattern", "zzzzzz");
  await expect(page.locator("#count")).toHaveText("0");
  await expect(page.locator("#openTrace")).toBeEnabled();
});
test("Trace describes the cursor separately from consumed characters", async ({
  page,
}) => {
  await example(page, "Optional plural");
  await page.click("#openTrace");
  await page.click("#nextMatch");
  await expect(page.locator("#guide")).toContainText(
    "positions 0–2. Cursor at 3.",
  );
});
test("dirty notice and clipboard include work excluded by download", async ({
  page,
}) => {
  await page.evaluate(() =>
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (text) => {
          window.clip = text;
        },
      },
    }),
  );
  await page.fill("#subject", "private example 9832");
  await expect(page.locator("#draftBar")).toContainText(
    "App download excludes edits",
  );
  await page.click("#copyWork");
  await expect(page.locator("#copyStatus")).toHaveText(
    "Copied current work as JSON.",
  );
  await page.fill("#subject", "new draft");
  await expect(page.locator("#copyStatus")).toBeEmpty();
  expect(await page.evaluate(() => JSON.parse(window.clip))).toMatchObject({
    subject: "private example 9832",
    replacement: await page.inputValue("#template"),
    comparison: { pattern: await page.inputValue("#patternB") },
  });
});

test("sample does not offer to copy the wrong draft", async ({ page }) => {
  await page.fill("#subject", "my work");
  await example(page, "Optional plural");
  await expect(page.locator("#draftMessage")).toContainText("History");
  await expect(page.locator("#copyWork")).toBeHidden();
  await page.fill("#subject", "edited example");
  await expect(page.locator("#draftMessage")).toContainText(
    "here and in History",
  );
  await page.click("#restore");
  await expect(page.locator("#subject")).toHaveValue("my work");
  await expect(page.locator("#copyWork")).toBeVisible();
});
test("edited lessons preserve the original draft and discard can be canceled", async ({
  page,
}) => {
  await page.fill("#subject", "original draft");
  await example(page, "Missing digits");
  await page.fill("#subject", "edited sample");
  const prompts = [];
  page.on("dialog", async (d) => {
    prompts.push(d.message());
    await d.dismiss();
  });
  await example(page, "Optional plural");
  await expect(page.locator("#samples")).toBeHidden();
  await expect(page.locator("#examples")).toBeFocused();
  await page.click("#historyButton");
  const original = page
    .locator("#draftList li")
    .filter({ hasText: "original draft" });
  await original.getByText("Discard").click();
  expect(prompts).toHaveLength(1);
  await original.getByText("Restore").click();
  await expect(page.locator("#subject")).toHaveValue("original draft");
});
test("guided shortcut focuses the diagnosis and explains exact repeats", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click("#examples");
  await page.click("#tryLesson");
  await expect(page.getByText("Why ID-12 fails")).toBeFocused();
  await expect(page.locator("#tokens")).toContainText("Exactly 4");
  await expect(page.locator("#tokens")).not.toContainText("greedy");
  const view = page.getByText("View in Trace", { exact: true });
  expect((await view.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await view.click();
  await expect(page.locator("#guide")).toContainText("Expected a digit");
});
test("long literal runs expand and select the right character", async ({
  page,
}) => {
  await page.fill("#pattern", "(" + "a".repeat(225) + ")");
  await expect(page.locator(".reason")).toBeVisible();
  await expect(page.locator(".literalRun")).not.toHaveAttribute("open");
  await page.locator(".literalRun summary").click();
  const last = page.locator(".literalRun button").last();
  await last.click();
  expect(
    await page.locator("#pattern").evaluate((el) => el.selectionStart),
  ).toBe(225);
});
test("lesson prompt is searchable by the failing ID", async ({ page }) => {
  await page.click("#examples");
  await page.fill("#sampleSearch", "ID-12");
  await page.press("#sampleSearch", "Enter");
  await expect(page.getByText("Why ID-12 fails")).toBeFocused();
});
