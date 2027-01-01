import { test, expect } from "@playwright/test";
test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("mark")).toHaveCount(3);
});
test("case inspection borrows the input, keeps a checkpoint and returns to the failure", async ({
  page,
}) => {
  await page.fill("#subject", "custom work");
  await page.click("[data-mode=suite]");
  await page.click("#suiteSample");
  await expect(page.locator("#suiteStatus")).toHaveAttribute(
    "data-state",
    "warning",
  );
  await page.click("#firstFailure");
  const row = page.locator(".caseRow").last();
  await expect(row.locator("textarea")).toBeFocused();
  for (const action of ["Investigate", "Trace"]) {
    await row.getByText(action).click();
    await expect(page.locator("#subject")).toHaveValue("ORD-12345");
    await expect(page.locator("#restore")).toBeVisible();
    await page.click("#returnSuite");
    await expect(page.locator("#subject")).toHaveValue("custom work");
    await expect(row.locator("textarea")).toBeFocused();
  }
  await row.getByText("Investigate").click();
  await page.fill("#subject", "new edit");
  await page.click("#returnSuite");
  await expect(page.locator("#subject")).toHaveValue("new edit");
});
test("case removal retains position, capture expectation and focus", async ({
  page,
}) => {
  await page.click("[data-mode=suite]");
  await page.click("#suiteSample");
  const row = page.locator(".caseRow").nth(2);
  await row.getByText("Remove").click();
  await expect(row.locator("textarea").first()).toBeFocused();
  await page.click("#undoRemoval");
  await expect(row.locator("select")).toHaveValue("capture");
  await expect(row.locator("input")).toHaveValue("id");
  await expect(row.locator("textarea").last()).toHaveValue("0072");
  await expect(row.locator("textarea").first()).toBeFocused();
});
for (const field of ["patternB", "flagsB"])
  test("closed Compare protects " + field, async ({ page }) => {
    await page.fill("#pattern", "^[A-z]+$");
    await page.click("#compareToggle");
    const value = field === "patternB" ? "custom" : "im";
    await page.fill("#" + field, value);
    await page.click("#closeCompare");
    await page.click("#lintToggle");
    const stage = page.getByText("Try in Compare");
    page.once("dialog", (d) => d.dismiss());
    await stage.click();
    await expect(page.locator("#" + field)).toHaveValue(value);
    await expect(page.locator("#comparison")).toBeHidden();
    page.once("dialog", (d) => d.accept());
    await stage.click();
    await expect(page.locator("#patternB")).toHaveValue("^[A-Za-z]+$");
    await page.click("#restore");
    await expect(page.locator("#" + field)).toHaveValue(value);
  });
test("catalog arrows preview, Tab reaches the selected action", async ({
  page,
}) => {
  for (const tool of ["builder", "library"]) {
    await page.click("#toolsToggle");
    await page.click("#" + tool);
    const entries = page.locator(".catalog button");
    await entries.first().click();
    await page.keyboard.press("ArrowDown");
    await expect(entries.nth(1)).toBeFocused();
    const chosen = await page.locator(".lesson h3").innerText();
    await page.keyboard.press("Tab");
    await expect(page.locator(".lesson .primary")).toBeFocused();
    await expect(page.locator(".lesson h3")).toHaveText(chosen);
    await page.keyboard.press("Escape");
  }
});
test("expanded diagram cycles keyboard focus and returns on Escape", async ({
  page,
}) => {
  await page.fill("#pattern", "(cat|dog)s?");
  await page.click("#railToggle");
  await expect(page.locator("#tracks svg")).toBeVisible();
  await page.click("#large");
  for (let i = 0; i < 27; i++) {
    await page.keyboard.press(i < 20 ? "Tab" : "Shift+Tab");
    expect(
      await page.evaluate(
        () => !!document.activeElement.closest("#expandedDiagram"),
      ),
    ).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(page.locator("#large")).toBeFocused();
});
test("narrow screen keeps flags visible and exposes longer comparisons", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 650 });
  await page.click("#flags");
  expect((await page.locator("#options").boundingBox()).x).toBeGreaterThan(0);
  await page.keyboard.press("Escape");
  await page.click("[data-mode=suite]");
  await page.click("#suiteSample");
  await page.click("#compareToggle");
  await page.click("#compareSample");
  await expect(page.locator("#suiteContext")).toBeVisible();
  await expect(page.locator("#fullB")).toHaveText(
    await page.inputValue("#patternB"),
  );
  await page.click("#showReport");
  await expect(page.locator("#showReport")).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  await page.fill("#flagsB", "ii");
  await expect(page.locator("#comparisonCases")).toContainText("Check Flags B");
  await expect(page.locator("#comparisonCases")).toHaveAttribute(
    "data-state",
    "warning",
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
});

test("expectation selection stays focused and retains independent values through redraw", async ({
  page,
}) => {
  await page.click("[data-mode=suite]");
  await page.click("#suiteSample");
  const row = page.locator(".caseRow").nth(2),
    select = row.locator("select");
  await select.focus();
  await select.press("ArrowUp");
  await expect(select).toBeFocused();
  await expect(select).toHaveValue("count");
  await row.getByRole("textbox", { name: "Count", exact: true }).fill("2");
  await select.selectOption("exact");
  await row.getByLabel("Expected text").fill("ORD-0072");
  await row.getByText("Duplicate").click();
  for (const target of [row, page.locator(".caseRow").nth(3)]) {
    await target.locator("select").selectOption("capture");
    await expect(target.getByLabel("Group")).toHaveValue("id");
    await expect(target.getByLabel("Expected text")).toHaveValue("0072");
    await target.locator("select").selectOption("count");
    await expect(
      target.getByRole("textbox", { name: "Count", exact: true }),
    ).toHaveValue("2");
  }
});
test("comparison inspection follows the chosen side, active flags and case, preserving A on return", async ({
  page,
}) => {
  await page.fill("#subject", "separate metrics");
  await page.click("[data-mode=suite]");
  await page.click("#suiteSample");
  await page.click("#compareToggle");
  await page.fill("#patternB", "^ord-99$");
  await page.fill("#flagsB", "i");
  await expect(page.locator("#comparisonReport")).toContainText(
    "separate metrics",
  );
  const first = page.locator(".caseRow").first();
  await expect(first.locator(".outcomes")).toContainText("B · Fail");
  const original = await page.inputValue("#pattern");
  for (const command of ["Trace B", "Investigate B", "Investigate A"]) {
    const b = command.endsWith("B");
    await first.getByRole("button", { name: command, exact: true }).click();
    await expect(page.locator("#caseTitle")).toHaveText(
      "Case 1 · Pattern " + (b ? "B" : "A"),
    );
    await expect(page.locator("#pattern")).toHaveValue(
      b ? "^ord-99$" : original,
    );
    await expect(page.locator("#caseDetails")).toContainText(
      b ? "0 matches" : "1 match",
    );
    await expect(page.locator("#casePattern")).toContainText(
      b ? "/^ord-99$/i" : original,
    );
    if (command === "Trace B")
      await expect(page.locator("#traceTab")).toHaveAttribute(
        "aria-selected",
        "true",
      );
    await page.click("#returnSuite");
    await expect(page.locator("#comparison")).toBeVisible();
    await expect(page.locator("#pattern")).toHaveValue(original);
    await expect(page.locator("#compareSubject")).toHaveValue(
      "separate metrics",
    );
    await expect(page.locator("#patternB")).toHaveValue("^ord-99$");
    await expect(first.locator("textarea")).toBeFocused();
  }
  await first.getByText("Investigate B").click();
  await page.fill("#pattern", "^ord-1024$");
  await page.click("#returnSuite");
  await expect(page.locator("#patternB")).toHaveValue("^ord-1024$");
  await expect(first.locator(".outcomes")).toContainText("B · Pass");
});
test("generator filters preserve picks and bulk actions respect the filter", async ({
  page,
}) => {
  await page.click("[data-mode=suite]");
  await page.click("#suiteSample");
  await page.click("#generate");
  const filter = page.getByLabel("Filter generated cases");
  await filter.selectOption("Matching");
  await page.getByText("Select visible").click();
  const matches = await page
    .locator(".candidate:visible :checked[type=checkbox]")
    .count();
  expect(matches).toBeGreaterThan(0);
  await filter.selectOption("Nonmatching");
  await expect(page.locator(".candidate:visible input:checked")).toHaveCount(0);
  await page.getByText("Select visible").click();
  expect(
    await page.locator(".candidate input:checked").count(),
  ).toBeGreaterThan(matches);
  await page.getByText("Clear all", { exact: true }).click();
  await expect(page.locator(".candidate input:checked")).toHaveCount(0);
});
test("missing captures explain literal replacement tokens", async ({
  page,
}) => {
  await page.fill("#pattern", "hello");
  await page.fill("#subject", "hello@example.com");
  await page.click("[data-mode=replace]");
  await page.fill("#template", "$1");
  await expect(page.locator("#output")).toHaveText("$1@example.com");
  await expect(page.locator("#replacementNote")).toContainText(
    "$1 stays literal",
  );
  await expect(page.locator("#substitutions")).toContainText("No captures");
  await page.fill("#pattern", "(hello)");
  await expect(page.locator("#replacementNote")).toBeHidden();
  await expect(page.locator("#output")).toHaveText("hello@example.com");
});
test("grouped lint retains each location, Builder shows the full insertion and flags stay compact", async ({
  page,
}) => {
  await page.click("#lintToggle");
  await expect(page.locator(".hint strong")).toHaveCount(1);
  await expect(page.locator(".hint .lintSpan")).toHaveCount(2);
  await page.click("#lintToggle");
  const width = (await page.locator("#flags").boundingBox()).width;
  await page.click("#flags");
  await page.click("[data-flag=g]");
  await expect(page.locator("#flags")).toHaveAccessibleName(/none/);
  expect(
    (await page.locator("#flags").boundingBox()).width,
  ).toBeLessThanOrEqual(width + 1);
  await page.keyboard.press("Escape");
  await page.fill("#pattern", "abcd");
  await page.locator("#pattern").evaluate((e) => e.setSelectionRange(1, 3));
  await page.click("#toolsToggle");
  await page.click("#builder");
  await page
    .locator(".catalog button")
    .filter({ hasText: "Non-capturing group" })
    .click();
  await expect(page.locator(".insertionPreview")).toHaveText("a(?:bc)d");
  await expect(page.locator(".insertionPreview mark")).toHaveText("(?:bc)");
});
test("phone suite summary remains reachable from the last case", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 650 });
  await page.click("[data-mode=suite]");
  await page.click("#suiteSample");
  await page.click("#firstFailure");
  await expect(page.locator("#suiteTop")).toBeInViewport();
  await expect(page.locator("#firstFailure")).toBeInViewport();
  await page.click("#suiteTop");
  await expect(page.locator("#exportSuite")).toBeInViewport();
  await expect(page.locator("#generate")).toBeInViewport();
});
