# Regex Theatre

Open [regex-theatre.html](regex-theatre.html) in a modern browser with JavaScript enabled. The file works offline and contains the fonts, parser, icons and worker. For a static website, serve the same file as index.html.

Enter a JavaScript pattern without delimiters. Use the flags dropdown to change matching behavior. Select a row in **Pattern breakdown** to select the corresponding source. Expand matches to inspect numbered or named captures. Positions are zero-based UTF-16 offsets with an exclusive end. The app uses the indices flag internally for every run. Search Examples by name or learning goal. Loading a sample replaces both editors. Use **Restore previous work** to return to your draft, including flags, replacement, comparison and cases. **Undo restore** switches back. Browsing samples without editing keeps the original draft. Use **Copy previous** to copy the most recent draft that differs from the current editors without switching. Select **Why does ID-12 fail?** in Examples for a guided mismatch. Expand long runs of literal characters to inspect individual tokens. **Undo clear** restores a cleared test string until you edit it again. Select **Trace pattern** on the stage to open the player at the current expression. The email and date patterns illustrate syntax and do not validate addresses or calendar dates.

## Working with real inputs

Press **Ctrl+K** or **Cmd+K** to search commands. Try **Search recipes → Logs → Level and message**. Choose **Investigate** to try the example, **Compare** to stage the recipe against your expression, or use its examples in the test suite. The library includes 40 recipes with limitations and sample inputs.

- **Capture table** shows numbered and named groups side by side. Filter and sort results, select a match number to locate it in the test string, or copy a value or column. The table uses the live match limits and retains up to four million UTF-16 units.
- **Load local files** accepts up to 10 UTF-8 text files, 10 MB each and 25 MB combined. Line mode runs the expression separately on each line. Whole-file mode lets matches cross line breaks. Enable `g` to find every match per line or file. Line numbers start at 1 and offsets start at 0. Matching line counts use the starting line of each match.
- Each file runs in a worker with a 750 ms execution budget, a 50,000-match limit and a 200,000-line limit in line mode. Canceling discards partial results. Each file retains up to 1,000 matching rows and 1,000 nonmatching rows within a shared budget of 500,000 UTF-16 units for values and previews. Check limit notices before interpreting counts.
- CSV, TSV and JSON exports include filtered, retained rows across pages. Spreadsheet exports prefix potential formulas with an apostrophe. JSON preserves original values and distinguishes unmatched groups (`null`) from empty matches (`""`).
- File selections and scan results stay in memory and are excluded from draft exports. **Clear all session data** resets the tab after confirmation. Downloads and clipboard contents remain under your control.

## Reviewing a pattern before shipping

Try **Test Suite → Try an order ID example**, then edit the pattern to `^(?:ORD|INV|PO)-(?<id>\d{4})$`. Open **Coverage** and select `PO` in the source, railroad or branch list. **Generate edge cases** prioritizes examples for that path. Check the suggested expectation before adding a case. Run coverage again to see which cases used each branch.

- **Coverage** measures alternatives and quantifiers on successful simulated paths. An attempted branch can fail or be discarded during backtracking. The counts show actual repetition numbers, including zero. A failing test can still exercise a path if its input matched. Trace checks each completed simulation against the browser’s match and capture positions. Skipped simulations are listed and unconfirmed paths are marked unknown. Coverage cannot establish that every possible input is handled.
- **Generate cases** samples individual bounds, alternate branches, removed and repeated separators, case changes, line breaks, whitespace, full-width digits and invisible characters. Candidate values are deterministic and capped at 32 inputs of 256 UTF-16 units each. The browser supplies the observed outcome. You decide which inputs should match.
- **Tools → Refactoring suggestions** opens the Linter. Rule-based simplifications include ASCII digit classes, common repetition bounds and simple literal alternatives. **Check impact** compares matches, captures, replacement output and suite outcomes. **Try in Compare** stages an edit in B. Review behavior-sensitive changes carefully, especially capture numbering. The examples alone cannot establish equivalence.
- **Tools → Investigation report** previews Markdown or a standalone, script-free HTML file. Pick sections before downloading. Markdown includes a text representation of the railroad. HTML includes an inline SVG diagram when available. An open comparison includes Pattern B and the changed suite outcomes. Input strings, capture values and case contents require explicit opt-in. File scans are excluded. Review the pattern, explanation, comparison and diagram for embedded secrets before sharing.

These commands are also available through **Ctrl+K** or **Cmd+K**. New analyses use the same local workers and 750 ms execution budget. Close the dialog to cancel. If a large suite times out, retry with fewer or shorter inputs.

## Draft history

Open **History → Keep current draft** before experimenting. Loading an example also keeps the work you leave, and browsing unedited examples preserves the original draft. History holds up to ten versions in this tab. If it fills up, you can cancel or approve removing the oldest draft. **Discard** asks before deleting a version.

- **Copy** copies that draft’s pattern, flags, test string, replacement, comparison and cases as JSON. It leaves the active editors and Trace position alone. Choose **View all fields** to see all fields.
- **Restore** opens the selected version and puts the current one at the front of the list. **Undo restore** switches back.
- Reloading or closing the tab clears all drafts. Use **History → Export draft** to download the current work as a local JSON file. This includes the entire test string, replacement, comparison pattern and flags, pattern A and flags, and all test cases with their expectations. Keep sensitive files private.
- Use **History → Import draft** to choose a JSON file or paste copied JSON and select **Review JSON**. Select **Restore full draft** to apply all fields. The work you leave remains available through **Restore previous work**. Canceling or rejecting an invalid file leaves the editors alone.
- The version 1 draft format accepts earlier copies from Regex Theatre. History also recognizes suite-only files or pasted suites. Unfinished comparison flags are preserved and comparison pauses until you correct them. Draft files can be up to 16 MB. Drafts contain the editor data, excluding history, playback position and theme.

After you edit a draft, the browser can warn before a refresh, navigation or tab close. This includes work behind **Restore previous work**. The browser controls the prompt and may suppress it, especially on mobile. Drafts are never written to browser storage. Export JSON covers the suite, pattern and flags only. Use **Export draft** to keep all editor data.

## Investigate changes

- **Compare** highlights removed and inserted characters in patterns and flags. The test string drives match, capture, simulated step and backtrack comparisons. When a suite is present, the report distinguishes new or lost matches from fixed tests or regressions. Only the supplied inputs are checked. Large edits may appear as a single changed block.
- **Show invisible characters** opens a separate, selectable view of the test string. Select a character or move with the left and right arrows to inspect its code point, regex escape and UTF-16 offset. Pages contain up to 200 code points. Browsers normalize line endings in textareas. When clipboard text includes carriage returns, the inspector shows the original paste until the next text edit. Matching still uses the normalized text.
- **Pattern breakdown → Plain English** describes the expression and flags. Choose a sentence to select its source, or select a pattern token to highlight its explanation. **Copy Markdown** includes the pattern and flags. The explanation describes syntax and cannot predict every matching path.
- **History → Pattern versions** records up to 50 pattern and flag versions in memory and supports 20 bookmarks. Rapid typing is grouped. Restore, undo, redo, compare any two nonempty patterns or clear history. Disable recording to erase versions and bookmarks. Reloading starts a fresh session. Pattern versions exclude test strings and suites. Full drafts can include both.
- **Learn** has six exercises from PIN matching to reducing backtracking. Select a challenge and load its starter, then edit the pattern to pass the visible tests. Select a case to investigate it. Hints and a worked solution are available on demand. Practice uses separate cases and shares the active expression and test string.

Use the header’s focus button for a simplified editor. **Alt+F** toggles focus mode, **Escape** exits, **Alt+P** focuses the expression, **Alt+I** toggles the character inspector, **Alt+H** opens Versions, and **Alt+Z / Alt+Y** step through versions. Browser or operating system shortcuts may take priority.

## Pattern tools

- **Linter** checks the syntax tree for suspicious ranges, duplicate class members, misplaced anchors, repetition, capture and performance issues. Select a highlighted range or choose **Try in Compare** to stage an edit in Pattern B. Try `^[A-z]+$` against `a_b`. Use **Check impact** to compare matches, captures, replacement output and suite outcomes for a suggested edit. Agreement on these inputs cannot prove equivalence. Shared advice is grouped once with separate locations and actions. The first 30 hints are shown. A clean report cannot guarantee correctness or speed.
- **Tools → Pattern builder** and **Reference** preview a token when selected. Builder highlights the proposed change in the full expression before insertion. Use ↑ or ↓ to browse, then Tab to reach **Insert** at the cursor. Select text first to wrap it in a group, class, lookaround or quantified group. Unicode properties enable `u` when neither Unicode flag is active.
- **Tools → Reference** searches examples, flags and pitfalls. Select an entry to inspect two sample inputs. **Try it** loads the example after confirmation.
- **Test Suite → Generate cases** samples up to 32 inputs of at most 256 UTF-16 units in a worker with a 750 ms execution limit. Filter by the observed result, use **Select visible** to pick all filtered rows that fit, and review expected outcomes before adding cases. Filters keep selections across groups. **Clear all** clears the selection. Sampling can miss valid paths, particularly for assertions, Unicode sets and long repetitions.
- **Tools → Export code** creates JavaScript or TypeScript snippets for matching, whole-input validation, captures, finding all matches, replacement and Node unit tests. The test export includes suite data. Other exports include your current test string. Check for sensitive text before copying. Exported programs run outside the app’s time and match limits.

## Replace

Choose **Replace → Try a name swap**. The test string highlights each original match. The output highlights the replacement text. Edit the replacement, insert a token at the cursor, or clear the field to delete matches. Enable `g` to replace all occurrences. **Copy output** copies plain text.

Substitutions follow JavaScript string replacement rules. For example, `$&` inserts the full match, `$1` inserts capture 1, `$<first>` inserts the named capture and `$$` inserts a dollar sign. Line breaks are literal. The app never evaluates a replacement as code. It checks the expansion size before verifying the preview against native `String.replace`. The replacement accepts up to 4,096 UTF-16 code units. The preview stops at 250,000 output units or the match collection limit.

Replacement preview explains references to absent capture groups. JavaScript may keep a token as literal text or substitute an empty string.

Choose **Debug replacement** to step through the template for each match. Hover or focus a token to highlight its source. The after view shows the complete output with the selected expansion highlighted. ∅ marks an empty span. Expand the changes list to review each substitution. The debugger displays up to 1,000 steps. **Add output test** takes a snapshot of the template, input and expected output. Review the expectation before relying on it.

## Test Suite

Try **Test Suite → Try an order ID example**. The last case intentionally fails. Choose **Jump to first failure** to reach it. Choose **Investigate** on that row to see why, or **Trace** to follow the attempt. Choose **Return to suite** to restore the original test string and focus the same case. If you edit the borrowed input, your edit stays active and the previous input is available in History. Change `{4}` to `{4,5}` in the expression. All six cases should pass.

| Expectation | What passes |
| --- | --- |
| Match | At least one match anywhere in the input |
| No match | No match in the input |
| First match | The first matched substring equals the expected text exactly |
| Match count | The number of matches equals the expected whole number. Use `g` to search for more than one. |
| Replacement output | Applying the case’s own replacement template produces exactly the expected string. Empty output is valid. |
| Capture | The first match has the specified numbered or named group with the exact expected text. An unmatched group differs from an empty string. |

Use **Add case** or **Add current test string** to build a suite. Each case has its own input. **Undo removal** restores a deleted row and its expectation in place, until the suite is replaced or the tab closes. Edits rerun the suite using the shared pattern and flags. Switching expectation types preserves the text you entered for each type while editing the case. JSON exports include only the active expectation. A case with incomplete counts does not pass. A worker timeout stops the batch. Suites support up to 100 cases with 10,000 UTF-16 units each for input and expected text.

**Export JSON** explicitly downloads a local file containing pattern A, its flags and the cases. **Import JSON** accepts version 1 suite files up to 2 MB and validates them before replacing the suite. For full drafts, choose **Restore full draft** or **Suite only**. Replacement output cases add a required per-case `template` field of up to 4,096 UTF-16 units. Earlier version 1 files still load. Suite only leaves the current test string, comparison and replacement unchanged. The app never automatically saves edits. Keep exported files private if the inputs are sensitive.

## Compare

Choose **Compare** in Investigate or Test Suite, or **Compare with another expression** in Performance. The shared editor is pattern A. Enter pattern B and its flags separately. **Try a date example** shows how changing the separator changes match positions and captures. **Swap A and B** exchanges the patterns and flags. In Test Suite, choose **Investigate A**, **Trace A**, **Investigate B** or **Trace B** under the corresponding outcome. Inspection shows the active expression, case number, expectation and original result. **Return to suite** keeps edits on the chosen side, reopens Compare and refocuses the same case. On phones, copy actions are in History during inspection. Use the pinned **Suite tools** shortcut to return to export and generation controls.

Staging a Linter suggestion over a different comparison asks before saving it in History and replacing it, even if Compare is closed. The test string drives the match, capture and simulated step metrics. Up to 50 differences are listed with zero-based, end-exclusive offsets. In Test Suite, both patterns also run against all cases. Case pass totals describe the suite separately from the single test string. Agreement on sampled inputs does not establish equivalence.

## Interactive railroad diagrams

Choose **Examples → Optional plural** and open **Railroad diagram** below the expression. Read `(cat|dog)s?` from Start to End. The tracks split for `cat` and `dog`, then rejoin before `s`. The upper track skips the optional letter. Loops show repetition counts. Dashed frames mark lookarounds, which check surrounding text without advancing the outer cursor.

Click a token or focus it and press Enter to select the corresponding source. Selecting a Pattern breakdown row reveals the token inside folded groups. Use the minus and plus controls inside a group to fold and reopen it. Long paths wrap between tokens. Drag the background or scroll to pan, click the zoom percentage to fit, and press Escape to leave the expanded view.

Turn on **Follow Trace** to step through the simulation. The active token and branch use the current step’s color. Teal outlines show previously accepted tokens in this attempt, including earlier paths that may have been abandoned. Try **Greedy backtracking** and **Next backtrack** to see where the engine gives back a repetition.

The structural view works independently of playback and can remain available when native matching times out. To keep rendering bounded, diagrams support up to 2,048 pattern code units, 450 elements and alternative separators combined, and 20 levels of nesting.

## Why didn’t it match?

Try **Examples → Wrong date separator**. When a valid pattern has no matches, **Matches** explains the failed check on a simulated path that consumed the most input. The preview marks the accepted prefix and failure position. **Highlight token** selects the pattern fragment. **View in Trace** opens the corresponding step. Expand **Other possible causes** when several checks could explain the result.

When other matches exist, try **Examples → Missing digits**. It automatically explains why `ID-12` fails. For other inputs, select text and choose **Explain selection**. The check starts exactly at the selected position, keeping the entire input available to anchors, boundaries and lookarounds. A match can end before or after the selection. This focused check can also find a match skipped by a non-global or non-overlapping search. Its trace is labeled **Selection simulation**. Leave Trace and reopen it to resume whole-input analysis.

Explanations describe a simulated attempt, and flag hints depend on what you intended. The app never edits your pattern automatically. When a worker times out or a trace exceeds its limits, **Incomplete analysis** links to Performance.

## Walk through a match

Select **Examples → Greedy backtracking**, open **Trace**, then choose **Next backtrack**. In `a+ab` against `aaab`, the greedy `a+` takes all three a characters. The next literal a fails at b. Returning the third a lets the final `ab` succeed.

**Next match** pauses at the next successful match in the current trace. It is disabled when no further match exists. Restart or scrub backward to revisit earlier matches. Positions start at zero. The highlighted range covers the matched characters and the cursor shows the engine position.

Use **Expand pattern** for a wrapping editor. Changes apply immediately. An ellipsis in the match count means checking is in progress. A dash means the pattern is empty or could not run. A zero means the pattern ran and found no matches.

Use play, pause, restart, speed, the step buttons or the timeline to explore. Focus the timeline and press the arrow keys for single steps or Home and End to jump. Select a token in the breakdown to visit its first recorded step when available. **Technical details** shows positions and captures. The square at the end of the strip marks the end of input. Editing either field cancels playback.

**Matches** uses the browser's native JavaScript engine. **Trace** is an educational simulation of depth-first matching. Browsers can optimize execution and do not expose their internal steps. The simulator checks all final match and capture ranges against the native result before showing playback. Step counts describe the simulation and cannot measure browser performance.

Trace supports literals, character classes, anchors, boundaries, groups, alternation and greedy or lazy repetition. Both positive and negative lookahead and lookbehind are supported, along with numbered and named backreferences. Local flag modifiers remain excluded. The separate trace worker stops after 750 ms and allows up to 1,024 pattern and 4,096 input UTF-16 code units, 64 captures and 4,000 events. Deep recursion, truncated native results or a disagreement also prevent playback. Native matches remain available independently.

### Lookarounds and backreferences

Select **Currency lookbehind** and open Trace. The dashed line marks the saved position while an arrow shows the direction of the check. Use **Skip check** to jump to its outcome. Nested checks have separate saved positions and skip targets. Positive assertions keep captures from their first successful path. Negative assertions succeed when their inner pattern fails. The outer cursor stays in place in both cases.

Try **Repeated words** or **Paired quotes**. Select the backreference in Pattern breakdown to jump to its first comparison. The original capture is underlined in purple, and the compared text is outlined. Technical details shows both ranges and the outcome. A reference to an unmatched group succeeds without consuming text in JavaScript.

## Performance Inspector

Select **Examples → Nested repetition** and open **Performance**. Select a highlighted pattern fragment to locate it in the editor, or **View in Trace** to jump to the first simulated backtrack for a hotspot.

- The number on the tab counts structural warnings. Checks run before native matching so findings remain visible after a timeout. They cover common forms of nested repetition, literal alternatives with shared prefixes, adjacent identical repetitions, repeated nullable groups, leading wildcards and repeated backreferences. These heuristics can miss expensive patterns and flag harmless ones.
- Match time uses one existing native run on the current input, including collection of match ranges. It excludes parsing, worker startup and simulation. Browser optimizations and timer resolution affect the number. A timed-out worker yields no timing measurement.
- Opening Performance runs the bounded simulator. Hotspots rank the top five pattern offsets by simulated retries. Partial counts at the 4,000-step ceiling are marked with a plus sign and cannot open Trace.

Some findings offer **Compare patterns**. This runs a suggested alternative on the same text and flags and checks match and capture ranges. Try **Overlapping alternatives** to see identical full matches with different captures. A single input cannot prove equivalence or a speedup. Only **Use suggestion** changes the editor. The inspector never generates stress inputs or saves measurements.

## Privacy and limits

The production file makes no external requests and writes no application storage. Download app saves a clean copy without edits. Copy current work copies JSON with the expression, flags, subject, replacement, comparison and suite cases. Keep that text somewhere safe to refer to later. Import draft restores all copied fields. Copy expression and Copy output write to the system clipboard on request. Export JSON saves only the suite data described above. Browser features, extensions, clipboard history and device backups have their own privacy settings. Use a trusted offline browser for sensitive text.

Each worker has up to 5 seconds to start before it receives any input. The 750 ms execution limit starts when the browser sends the request to the ready worker. This applies separately to matching, diagnosis, tracing and each Performance Inspector operation. This helps with catastrophic backtracking but cannot guarantee a strict memory limit. Inputs accept up to 4,096 pattern and 100,000 subject UTF-16 code units. Output is capped at 500 matches or 10,000 ranges. Long captures are truncated for display. Syntax support depends on the browser and regexpp.

## Development

Use Node.js 24 and npm. Run these commands in the checkout.

```sh
npm ci
npm run dev
```

Vite uses a local development connection for live reload. The development download points to the last built standalone file. Run the following to type-check, rebuild both outputs, run unit tests and serve the production build locally.

```sh
npm run build
npm test
npm run preview -- --host 127.0.0.1
```

Edit the development template in `src/index.html`. The build writes identical copies to `dist/index.html`, `index.html` (GitHub Pages) and `regex-theatre.html` (offline download). Commit both root HTML files with source changes. Use the production build for offline and privacy checks.

Run browser tests after building with `npx playwright install chromium` followed by `npm run test:browser`. Alternatively set CHROMIUM_PATH to an existing compatible headless Chromium executable with local file access. Tests use a temporary local server on port 4180 and exercise both standalone files offline.

## GitHub Pages

Set **Settings → Pages → Build and deployment → Source** to **GitHub Actions**. Branch publishing runs separately and can publish untested files.

Every push to `main` runs [Build, test and deploy Pages](.github/workflows/pages.yml). It installs the locked dependencies with Node.js 24, builds the app, runs unit and Chromium tests, and checks that the production HTML matches the offline download. The browser tests load `dist/index.html` under `/regex-theatre/` with external requests blocked and verify the fonts, styles and live matches.

Only a successful build can deploy. The Pages artifact contains just the tested `index.html`. To retry manually, select the workflow in **Actions** and choose **Run workflow** on `main`.

## Release attachments

Run `npm run build` and commit `regex-theatre.html` with the source before tagging a release. When you publish a release on GitHub, **Attach standalone HTML** uploads the file from that exact tag and verifies the downloaded copy byte for byte.

For an existing release, open **Actions → Attach standalone HTML → Run workflow**, select `main` and enter the release tag, such as `v1.0.0`. Reruns verify existing files without overwriting them. If another workflow publishes with GitHub’s built-in `GITHUB_TOKEN`, dispatch this workflow explicitly because GitHub suppresses the resulting release event.
