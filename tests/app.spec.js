import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
test("web editor, local processing, controls and timeout", async ({
  page,
  context,
}) => {
  const requests = [];
  page.on("request", (r) => {
    if (/^https?:/.test(r.url())) requests.push(r.url());
  });
  await page.goto("/");
  await expect(page.locator("mark")).toHaveCount(3);
  await context.setOffline(true);
  await page.locator("#expand").click();
  await expect(page.locator("details[open]")).toHaveCount(3);
  await page.locator("#examples").click();
  await page.getByText("Dates", { exact: true }).click();
  await expect(page.locator(".capture").first()).toContainText("year");
  await page.locator("#flags").click();
  await page.locator("[data-flag=g]").click();
  await expect(page.locator("#count")).toHaveText("1");
  await page.keyboard.press("Escape");
  await page.locator("#pattern").fill("[");
  await expect(page.locator("#error")).toContainText("Invalid");
  await page.locator("#subject").fill("a".repeat(48) + "!");
  await page.locator("#pattern").fill("(a+)+$");
  await expect(page.locator("#error")).toContainText("750 ms");
  await page.locator("#pattern").fill("a+");
  await expect(page.locator("mark")).toHaveCount(1);
  await page.locator("#clear").click();
  await expect(page.locator("#subject")).toHaveValue("");
  await page.locator("#theme").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(
    await page.evaluate(() => [
      localStorage.length,
      sessionStorage.length,
      document.cookie,
    ]),
  ).toEqual([0, 0, ""]);
  expect(requests).toEqual(["http://127.0.0.1:4180/"]);
});
test("download opens offline without user data", async ({
  page,
  context,
}, testInfo) => {
  await page.goto("/");
  await page.locator("#subject").fill("private-input");
  await page.locator("#pattern").fill("private-pattern");
  const downloading = page.waitForEvent("download");
  await page.locator("#download").click();
  const file = testInfo.outputPath("download.html");
  await (await downloading).saveAs(file);
  expect(await readFile(file, "utf8")).not.toContain("private-");
  await context.setOffline(true);
  await page.setViewportSize({ width: 375, height: 800 });
  await page.emulateMedia({ colorScheme: "dark" });
  for (const path of ["regex-theatre.html", file]) {
    await page.goto(pathToFileURL(path).href);
    await expect(page.locator("mark")).toHaveCount(3);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(375);
    await page.click("#railToggle");
    await expect(page.locator("#tracks .repeat").first()).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(375);
    await page.click("#follow");
    await expect(page.locator("#railHint")).toContainText("Try");
    await page.click("#railNext");
    await expect(page.locator("#tracks .now").first()).toBeVisible();
    await page.click("#railToggle");
    await page.click("#matchesTab");
    await page.fill("#subject", "no address");
    await expect(page.locator(".reason")).toContainText('Expected "@"');
    await page.fill("#subject", "hello@demo.org bad");
    await expect(page.locator("#explain")).toBeVisible();
    await page
      .locator("#subject")
      .evaluate((el) => el.setSelectionRange(15, 18));
    await page.click("#explain");
    await expect(page.locator(".scope")).toContainText("position 15");
    await expect(page.locator(".reason")).toContainText("end of input");
    await page.locator("#subject").fill("one@two.net");
    await expect(page.locator("mark")).toHaveText("one@two.net");
    await page.click("#traceTab");
    await expect(page.locator("#event")).toHaveText("Try");
    await page.locator("#timeline").press("End");
    await expect(page.locator("#event")).toHaveText("Complete");
    await page.fill("#subject", "$aa");
    await page.fill("#pattern", "(?<=\\$)(?<letter>a)\\k<letter>");
    await expect(page.locator("#fragment")).toHaveText(
      "(?<=\\$)(?<letter>a)\\k<letter>",
    );
    await page.locator("#tokens .token").first().click();
    await expect(page.locator("#checkLabel")).toContainText(
      "Positive lookbehind",
    );
    await expect(page.locator("#tape .saved small")).toHaveText("0");
    await page.click("#skipCheck");
    await expect(page.locator("#event")).toHaveText("Failed");
    await page.click("#next");
    await page.click("#next");
    await page.click("#next");
    await expect(page.locator("#highlights .cursor")).toHaveText("$");
    await expect(page.locator("#tape .pointer small")).toHaveText("0");
    await expect(page.locator("#tape .saved small")).toHaveText("1");
    await page.click("#skipCheck");
    await expect(page.locator("#event")).toHaveText("Passed");
    await page.locator("#tokens .token").last().click();
    await expect(page.locator("#event")).toHaveText("Compare");
    await expect(page.locator("#highlights .reference-source")).toHaveText("a");
    await expect(page.locator("#tape .compared small")).toHaveText("2");
    await expect(page.locator("#guide")).toContainText("letter");
    await page.click("#technical summary");
    await expect(page.locator("#metrics")).toContainText("Comparison 2–3");
    await expect(page.locator("#highlights")).toHaveText("$aa");
    await page.click("#performanceTab");
    await page.fill("#subject", "aaaaa!");
    await page.fill("#pattern", "(a+)+$");
    await expect(page.locator(".hotspot")).toHaveCount(2);
    await page.getByRole("button", { name: "Compare patterns" }).click();
    await expect(page.locator("#performance table")).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(375);
  }
});

test("guided playback, seeking, capture details and assertions", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await context.setOffline(true);
  await page.click("#traceTab");
  await expect(page.locator("#position")).toContainText("Step 1 of");
  await page.click("#examples");
  await page.getByText("Greedy backtracking").click();
  await page.click("#jump");
  await expect(page.locator("#event")).toContainText("Backtrack");
  await expect(page.locator(".pointer small")).toHaveText("2");
  await expect(page.locator(".token.current code")).toHaveText("+");
  await expect(page.locator(".cursor")).toHaveText("a");
  const step = await page.locator("#timeline").inputValue();
  await page.click("#prev");
  await page.click("#next");
  await expect(page.locator("#timeline")).toHaveValue(step);
  await page.locator("#timeline").press("End");
  await expect(page.locator("#event")).toHaveText("Match");
  await page.click("#restart");
  await page.selectOption("#speed", "4");
  await page.click("#play");
  await expect(page.locator("#timeline")).not.toHaveValue("0");
  await page.click("#play");
  await expect(page.locator("#play")).toHaveAttribute("aria-label", "Play");
  await page.fill("#pattern", "(a+)b");
  await expect(page.locator("#fragment")).toHaveText("(a+)b");
  await page.locator("#timeline").press("End");
  await page.click("#technical summary");
  await expect(page.locator("#metrics")).toContainText('Group 1 · 0–3 "aaa"');
  await page.fill("#pattern", "(?=a)a");
  await expect(page.locator("#fragment")).toHaveText("(?=a)a");
  await page.click("#next");
  await expect(page.locator("#checkLabel")).toContainText("Positive lookahead");
  await page.click("#skipCheck");
  await expect(page.locator("#event")).toHaveText("Passed");
  await page.fill("#pattern", "(?!a)a");
  await expect(page.locator("#fragment")).toHaveText("(?!a)a");
  await page.click("#next");
  await page.click("#skipCheck");
  await expect(page.locator("#event")).toHaveText("Failed");
  await page.fill("#pattern", "(?=a)a");
  await page.click("#matchesTab");
  await expect(page.locator("mark")).toHaveText("a");
});

test("performance warnings, trace navigation, comparison and limits", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await context.setOffline(true);
  await page.fill("#subject", "aaaaa!");
  await page.fill("#pattern", "(a+)+$");
  await expect(page.locator("#warnings")).toHaveText("1");
  await page.click("#performanceTab");
  await expect(page.locator(".finding strong")).toHaveText("Nested repetition");
  await page.locator(".view").first().click();
  await expect(page.locator("#event")).toContainText("Backtrack");
  await page.click("#performanceTab");
  await page.fill("#subject", "aaaa");
  await page.fill("#pattern", "(a|aa)+$");
  await page.getByRole("button", { name: "Compare patterns" }).click();
  await expect(page.locator("#performance")).toContainText("captures differ");
  await expect(page.locator("#pattern")).toHaveValue("(a|aa)+$");
  await page.getByRole("button", { name: "Use suggestion" }).click();
  await expect(page.locator("#pattern")).toHaveValue("(a+)$");
  await expect(page.locator("#warnings")).toBeHidden();
  await page.fill("#pattern", "(a+)+$");
  await page.fill("#subject", "a".repeat(13) + "!");
  await expect(page.locator("#performance")).toContainText(
    "partial and unverified",
  );
  await expect(page.locator(".view")).toHaveCount(0);
  await page.fill("#subject", "a".repeat(48) + "!");
  await expect(page.locator("#error")).toContainText("750 ms");
  await expect(page.locator(".finding strong")).toHaveText("Nested repetition");
  await page.fill("#pattern", "[");
  await expect(page.locator("#warnings")).toBeHidden();
  await expect(page.locator("#performance")).toContainText("Invalid");
});

test("explains the best failure, alternate branches and a selected start in context", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await context.setOffline(true);
  await page.fill("#pattern", "^\\d{4}-\\d{2}-\\d{2}$");
  await page.fill("#subject", "2026/03/15");
  await expect(page.locator(".reason")).toContainText(
    'Expected "-" but found "/"',
  );
  await expect(page.locator("#highlights .miss")).toHaveText("/");
  await page.click(".tokenLink");
  expect(
    await page
      .locator("#pattern")
      .evaluate((e) => e.value.slice(e.selectionStart, e.selectionEnd)),
  ).toBe("-");
  await page.click(".whyActions .outline");
  await expect(page.locator("#event")).toHaveText("Mismatch");
  await expect(page.locator("#fragment")).toHaveText("-");
  await page.click("#matchesTab");
  await page.fill("#pattern", "ab|ac");
  await page.fill("#subject", "ax");
  await page.click(".otherToggle");
  await page.locator(".otherChoice").first().click();
  await expect(page.locator(".reason")).toContainText('Expected "c"');
  await page.fill("#pattern", "^cat");
  await page.fill("#subject", "cat cat");
  await expect(page.locator("#explain")).toBeVisible();
  await page.locator("#subject").evaluate((el) => el.setSelectionRange(4, 7));
  await page.click("#explain");
  await expect(page.locator(".reason")).toContainText("start of the input");
  await page.click(".whyActions button:first-child");
  await expect(page.locator("#simulation")).toHaveText("Selection simulation");
  await expect(page.locator("#event")).toHaveText("Mismatch");
  await page.click("#matchesTab");
  await expect(page.locator("mark")).toHaveText("cat");
  await page.click(".dismiss");
  await page.click("#traceTab");
  await expect(page.locator("#simulation")).toHaveText("Simulation");
  // The whole-input worker replaces the selection trace asynchronously.
  await expect(page.locator("#timeline")).toBeVisible();
  await page.locator("#timeline").press("Home");
  await expect(page.locator("#guide")).toContainText("position 0");
  await page.click("#matchesTab");
  await page.fill("#pattern", "(a+)+$");
  await page.fill("#subject", "a".repeat(13) + "!");
  await expect(page.locator(".explanation")).toContainText(
    "Incomplete analysis",
  );
  await page.getByText("View Performance", { exact: true }).click();
  await expect(page.locator("#performance")).toBeVisible();
});

test("railroad navigation, folding, zoom and trace backtracking", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await context.setOffline(true);
  await page.click("#railToggle");
  await page.fill("#subject", "dogs");
  await page.fill("#pattern", "(cat|dog)s?");
  const group = page.locator("[data-fold]");
  await expect(group).toHaveCount(1);
  await page.locator('[data-token="1-2"]').press("Enter");
  expect(
    await page
      .locator("#pattern")
      .evaluate((el) => [el.selectionStart, el.selectionEnd]),
  ).toEqual([1, 2]);
  await group.click();
  await expect(page.locator(".junction")).toHaveCount(0);
  await page.locator('#tokens [title="Select d in the expression"]').click();
  await expect(page.locator('[data-token="5-6"]')).toHaveClass(/picked/);
  const fitted = parseInt(await page.locator("#fit").innerText(), 10);
  await page.click("#zoomIn");
  await expect(page.locator("#fit")).toHaveText(fitted + 15 + "%");
  await page.click("#large");
  await page.keyboard.press("Escape");
  await expect(page.locator("#large")).toHaveAttribute("aria-pressed", "false");
  await page.click("#follow");
  await expect(page.locator("#jump")).toBeEnabled();
  await page.click("#jump");
  await expect(page.locator(".junction.now")).toBeVisible();
  await expect(page.locator(".wire.now")).toHaveCount(2);
  await page.fill("#subject", "aaab");
  await page.fill("#pattern", "a+ab");
  await expect(page.locator(".repeat")).toContainText("1 or more");
  await page.click("#jump");
  await expect(page.locator("#railHint")).toContainText("Backtrack");
  await expect(page.locator(".repeat.now")).toBeVisible();
  await expect(page.locator(".wire.now")).toHaveCount(1);
  await page.fill("#pattern", "[");
  await expect(page.locator("#railHint")).toContainText("Correct");
  await expect(page.locator("#tracks svg")).toHaveCount(0);
});

test("GitHub Pages entry loads fonts, styles and matching under the repository path", async ({
  page,
}) => {
  const url = "http://127.0.0.1:4180/regex-theatre/";
  const requests = [];
  await page.route("**/*", (route) => {
    const target = route.request().url();
    if (!target.startsWith("http")) return route.continue();
    requests.push(target);
    return target === url
      ? route.fulfill({ path: "dist/index.html", contentType: "text/html" })
      : route.abort();
  });
  await page.goto(url);
  await expect(page.locator("body")).toHaveCSS("font-family", /Inter/);
  await expect(page.locator("mark")).toHaveCount(3);
  expect(
    await page.evaluate(async () => {
      await document.fonts.ready;
      return [...document.fonts]
        .filter((font) => font.status === "loaded")
        .map((font) => font.family);
    }),
  ).toEqual(expect.arrayContaining(["Inter", "Plex", "Fraunces"]));
  await page.locator("#results summary").nth(1).hover();
  await expect(page.locator("mark.linked")).toHaveText("help@studio.io");
  await page.locator("#results summary").first().focus();
  await page.locator("#pattern").hover();
  await expect(page.locator("mark.linked")).toHaveText("hello@example.com");
  expect(requests).toEqual([url]);
});

test("offline comparisons keep their execution budget after slow worker startup", async ({
  page,
  context,
}) => {
  await context.setOffline(true);
  await page.addInitScript(() => {
    // Hold each worker's first message longer than the execution deadline.
    window.Worker = class extends Worker {
      constructor(...args) {
        super(...args);
        this.addEventListener(
          "message",
          (event) => {
            event.stopImmediatePropagation();
            setTimeout(
              () =>
                this.dispatchEvent(
                  new MessageEvent("message", { data: event.data }),
                ),
              900,
            );
          },
          { once: true },
        );
      }
    };
  });
  await page.goto(pathToFileURL("regex-theatre.html").href);
  await page.fill("#subject", "aaaa");
  await page.fill("#pattern", "(a|aa)+$");
  await page.click("#performanceTab");
  await page.getByRole("button", { name: "Compare patterns" }).click();
  const table = page.locator("#performance table");
  await expect(table).toBeVisible();
  await expect(
    table.locator("tr").filter({ hasText: "Steps" }).locator("td"),
  ).toHaveText([/^\d+$/, /^\d+$/]);
  await expect(page.locator("#performance")).not.toContainText("stopped after");
});
