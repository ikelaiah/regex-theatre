# Regex Theatre

Open [regex-theatre.html](regex-theatre.html) in a modern browser with JavaScript enabled. The file works offline and contains the fonts, parser, icons and worker. For a static website, serve the same file as index.html.

Enter a JavaScript pattern without delimiters. Use the flags dropdown to change matching behavior. Select a row in **Pattern breakdown** to select the corresponding source. Expand matches to inspect numbered or named captures. Positions are zero-based UTF-16 offsets with an exclusive end. The app uses the indices flag internally for every run. Examples replace both editors. The email and date patterns illustrate syntax and do not validate addresses or calendar dates.

## Interactive railroad diagrams

Choose **Examples → Optional plural** and open **Railroad diagram** below the expression. Read `(cat|dog)s?` from Start to End. The tracks split for `cat` and `dog`, then rejoin before `s`. The upper track skips the optional letter. Loops show repetition counts. Dashed frames mark lookarounds, which check surrounding text without advancing the outer cursor.

Click a token or focus it and press Enter to select the corresponding source. Selecting a Pattern breakdown row reveals the token inside folded groups. Use the minus and plus controls inside a group to fold and reopen it. Long paths wrap between tokens. Drag the background or scroll to pan, click the zoom percentage to fit, and press Escape to leave the expanded view.

Turn on **Follow Trace** to step through the simulation. The active token and branch use the current step’s color. Teal outlines show previously accepted tokens in this attempt, including earlier paths that may have been abandoned. Try **Greedy backtracking** and **Next backtrack** to see where the engine gives back a repetition.

The structural view works independently of playback and can remain available when native matching times out. To keep rendering bounded, diagrams support up to 2,048 pattern code units, 450 elements and alternative separators combined, and 20 levels of nesting.

## Why didn’t it match?

Try **Examples → Wrong date separator**. When a valid pattern has no matches, **Matches** explains the failed check on a simulated path that consumed the most input. The preview marks the accepted prefix and failure position. **Highlight token** selects the pattern fragment. **View in Trace** opens the corresponding step. Expand **Other possible causes** when several checks could explain the result.

When other matches exist, try **Examples → Missing digits**. Select `ID-12` in the test string and choose **Explain selection**. The check starts exactly at the selected position, keeping the entire input available to anchors, boundaries and lookarounds. A match can end before or after the selection. This focused check can also find a match skipped by a non-global or non-overlapping search. Its trace is labeled **Selection simulation**. Leave Trace and reopen it to resume whole-input analysis.

Explanations describe a simulated attempt, and flag hints depend on what you intended. The app never edits your pattern automatically. When a worker times out or a trace exceeds its limits, **Incomplete analysis** links to Performance.

## Walk through a match

Select **Examples → Greedy backtracking**, open **Trace**, then choose **Next backtrack**. In `a+ab` against `aaab`, the greedy `a+` takes all three a characters. The next literal a fails at b. Returning the third a lets the final `ab` succeed.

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

The production file makes no external requests and writes no application storage. Download offline saves a clean copy. Copy expression writes to the system clipboard on request. Browser features, extensions, clipboard history and device backups have their own privacy settings. Use a trusted offline browser for sensitive text.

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
