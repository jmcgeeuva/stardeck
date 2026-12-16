# stardeck

A cozy space theme for [Claude Code](https://claude.com/claude-code). A plum-and-amber starfield sits behind the conversation, and a small hi-fi deck above the prompt shows the few numbers worth watching while you work.

![stardeck: a plum starfield with shooting stars, and the deck above the prompt](assets/preview.gif)

## The deck

![the deck](assets/deck.svg)

From left to right:

- **Health light.** Sage when all is well, amber when something needs a look, rose when it needs you now.
- **Background tasks.** A small `⏵N` chip while shells or agents run in the background.
- **Usage limit ring.** How much of your plan's limit is used (the 5-hour window when your plan has one, else the weekly one), when it resets, and a warning with the time you'd hit it if your current pace gets there first.
- **Context ring.** How full the conversation's context is. From 70% it switches to how many tokens are left.
- **Prompt-cache timer.** A countdown, in glowing amber digits, of how long the conversation stays cached. Reply before it runs out and the next turn reuses the cache. When it goes cold in a big conversation, the deck says how many tokens the next turn will re-send.
- **Turn tokens.** Tokens used this turn (while Claude works) or last turn, with a bar for how much of it came from the cache.
- **Git.** Branch, plus chips for commits not pushed or not pulled, added, changed and deleted files, conflicts, stashes, and branches never pushed. Shown in folders that are git repositories.

The rings and bars go sage, then amber, then rose as things fill up. When the deck doesn't fit, it drops the turn tokens first, then git, then the timer; the limit and context rings always stay. In a terminal the same numbers show as one quiet line of text.

## The rest of the theme

- A lamp-warm plum palette for the whole app, in dark and light mode.
- A deep-space backdrop on the desktop app: soft rose and violet nebula at the edges, and stars, a few of them twinkling slowly. Now and then a shooting star crosses near an edge: three faint streaks on cycles of 37, 53 and 71 seconds, each visible for about a second. The middle stays dark so text reads easily. It is cheap to draw (no blur; only opacity and position animate) and rests when your system asks for reduced motion.
- A welcome line and an empty-prompt hint to match. No sounds.

## What it runs, reads and sends

stardeck sends nothing anywhere: it makes no network requests, and it has no analytics or telemetry.

- **Reads from Claude Code itself:** your plan's usage limits, how full the context is, the prompt-cache state, and token counts for each model request, through the plugin API. It also asks Claude Code how many subagents are running.
- **Runs `git`, read-only, in the folder Claude Code is working in:** `git status --porcelain=v2 --branch --show-stash`, `git remote`, `git symbolic-ref --short refs/remotes/origin/HEAD`, `git for-each-ref` on your local branches, and `git rev-list --count` for up to six branches with no upstream. None of these change anything or contact a remote. Each has a 5-second timeout, and they run when a session starts, every 30 seconds, after each turn, and after Claude edits a file.
- **Keeps:** the last numbers it showed, in the session's plugin state, so the deck survives a reload. Nothing is written to disk by the plugin, and nothing outlives the session.
- **Changes:** the app's colors, the desktop backdrop, the welcome line and the empty-prompt hint. It doesn't touch your settings, permissions or files.

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install stardeck --marketplace orzanai/stardeck
```

Answer `y` to add the marketplace, then press Enter to install for your user. It is active right away, and in every session you start after.

From a shell:

```bash
claude plugin install stardeck --marketplace orzanai/stardeck
```

In the Claude desktop app, where `/plugin` does not run: click **+** next to the prompt box, then **Plugins**, **Add marketplace** with `orzanai/stardeck`, then **Add plugin**. A mod installed from a terminal also loads in the desktop app's Code sessions.

To remove it: `claude plugin uninstall stardeck`.

## Develop

```bash
git clone https://github.com/orzanai/stardeck
claude --plugin-dir ./stardeck      # run it from the folder
claude plugin test ./stardeck       # tests
claude plugin validate ./stardeck   # what the engine will load or refuse
```

- `hooks/register.tsx`: the theme, the live numbers and what is drawn where.
- `hooks/deck.ts`: the deck, drawn as SVG.
- `hooks/line.ts`: the one-line terminal version, and git status parsing.
- `hooks/scene.ts`: the starfield backdrop.
- `hooks/make-colors.js`: Claude Code's theme helper, copied in unchanged from its mod kit; it turns a few colors into a full palette.

## License

MIT, except `hooks/make-colors.js` and `hooks/make-colors.d.ts`, which come from Claude Code's mod kit.

---

## Fork notes: `display-only` branch

Fork of `orzanai/stardeck` v0.1.3 at commit `75ecca26a82fe00becda345552d07433a90c4c40`. Local review and edits are in commit `dd72932` (the notes below were added after it). The upstream sections above still describe the original plugin, including features this branch removed.

### SkillSpector report on the original (before)

`skillspector scan <repo> --no-llm` (v2.13.9) on `75ecca2`:

- Score 34/100, severity MEDIUM, recommendation CAUTION.
- 14 issues, all HIGH, all rule SC3 "Obfuscated Code" at 60% confidence, in seven places in `hooks/make-colors.js` (lines 618, 620, 701-705).
- Two analyzers degraded (`bundled_execution_surface`, `static_patterns_tool_misuse`), plus parser-limit notices.

### Changes

- Removed `hooks/make-colors.js` and `hooks/make-colors.d.ts` (vendored theme helper) and the theme override that used it.
- Removed `hooks/scene.ts` and the desktop starfield backdrop.
- Removed the welcome-line and placeholder text rewrites.
- Removed the `git` subprocess calls (status, remote, symbolic-ref, for-each-ref, rev-list) and the agent list polling.
- Removed the `tool.call` hooks (Edit/Write/Bash/TaskStop) and the `prompt.submit` hook that tracked background shells.
- Removed `assets/preview.gif` and the scene-size test; updated the `plugin.json` description.
- Kept: the usage, context and prompt-cache gauges, turn tokens, and the `session.start`, `session.measure`, `turn.*` and `ui.render` (AbovePrompt) hooks, with a 1s countdown timer and a 30s usage refresh.
- Added placeholder slots in `hooks/deck.ts`, so a new tab's deck is the same size before the first reply (it otherwise grows when the first data arrives). Gauges that have no data yet show as empty slots.
- The git and running-count display code in `hooks/line.ts` and `hooks/deck.ts` is dead, because those fields are now always empty.

### Why

- The SC3 findings were in the vendored color tables, long hex strings that read as encoded payloads. Most likely false positives, but they can't be cleared without reading them, and they only served the theme override. Removing the theme removed the file and the findings.
- The other removals are not SkillSpector fixes. They make the plugin display-only: no theme, backdrop or text changes, no subprocesses, and no hooks on tool calls or prompts.

### SkillSpector report on this branch (after)

`skillspector scan . --no-llm`: score 0/100, severity LOW, recommendation CAUTION. No SC3 findings. The same two analyzers are still degraded. The plugin was not compiled or unit-tested here; it was tested live against `/usage` and `/context`.

### SkillSpector report after the canary changes

`skillspector scan <export of HEAD> --no-llm` (v2.13.9), on `ac75190`: score 22/100, severity MEDIUM, recommendation CAUTION. One finding: HIGH AS1 "Agent Config Directory Access" at `README.md:130`, a false positive, because that line only names `~/.claude/settings.json` as the place for the optional `canaryPhrase` option; the plugin never reads or writes it. No findings in the plugin code. Four analyzers degraded, plus parse-limit notices for `hooks/deck.ts`, `hooks/line.ts` and `hooks/register.tsx`.

Scan an export (`git archive HEAD`), not the working folder: the engine writes `.claude-plugin/types/` there (git-ignored, not part of the repo), and scanning it scores 100/100 CRITICAL from the engine's own type files.

### Updates

Nothing updates automatically. Upstream changes must be merged into this fork, reviewed and rescanned.

### Canary icon (added on this branch)

A bird icon at the end of the deck (and a short mark in the terminal line). Yellow while the session is following the rule that every final answer starts with the phrase set by the user: clicking the deck opens a small pane to type it, or it comes from the plugin's `canaryPhrase` setting. When a main-loop `turn.complete` has a non-empty answer that does not start with it, the icon turns red with a ring and a slash, the LED turns red, and it stays that way for the session (start a new tab).

Data access note: this reads the final answer text of each turn in the `turn.complete` hook, only to compare its first characters. Only a true/false flag is kept; the text is not stored, logged or sent anywhere. Aborted, error and refused turns and empty answers are ignored, and subagent turns are skipped.

#### What the canary is for

It is a drift detector, named after the canary in a coal mine. Long sessions, context compaction and summaries can silently drop standing instructions. This fork uses one such instruction as the probe: the user's global `CLAUDE.md` tells the model to start every reply with a fixed phrase, and the canary checks that it still does. If the phrase disappears, the model has probably lost that file's instructions, which is a signal to start a fresh session before trusting anything else it says it is following.

- **Yellow bird:** every main-loop final answer so far has started with the phrase.
- **Red ringed and struck-through bird, red LED:** at least one answer did not. It stays red for the rest of the session, because one miss is enough to show the instructions were lost at some point.
- **Grey bird (terminal: `🐤 off`):** no canary is declared, so nothing is checked.
- **Setting the phrase:** click the deck (desktop), type a phrase in the pane and press Enter. **Turn off** clears it and resets the text box to its empty default. The phrase is kept in the plugin store, so it persists across sessions and takes precedence over the setting below. Saving shows a toast: reload plugins or start a new session to be sure it applies (the phrase already applies in the current session). Put a matching instruction in your global `~/.claude/CLAUDE.md` so the model uses it (for example, "Start every reply with `Jonathan,`").
- **Default:** off. A new user sees the grey bird until a phrase is added. The plugin's `canaryPhrase` option (empty by default) can supply one instead, in `~/.claude/settings.json`:

  ```json
  "pluginConfigs": { "stardeck@stardeck": { "options": { "canaryPhrase": "Jonathan," } } }
  ```

- **No file reads:** the plugin never reads `CLAUDE.md`. A hooks module may not use Node modules, and reading the file through `$.fs` stopped the deck from showing in the desktop app. A reload of the plugin clears a red state, so the check starts again with whatever phrase is set.
- **Terminal:** the `🐤 off` mark is text only and cannot be clicked; set the phrase from the desktop deck or the option.
- **Not possible:** a plugin cannot run `/reload-plugins` for you; the desktop app refuses it ("isn't available over a remote connection").
- **Tested live:** the red state was confirmed by sending one reply that deliberately did not start with the phrase.
- **Limits:** it checks one phrase, so it shows that one rule is being followed, not that all rules are. Turns with an empty answer, or that were aborted, errored or refused, are ignored, and so are subagent turns. A user-requested one-off exception, like the test above, trips it too.
