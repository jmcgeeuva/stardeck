<img src=".claude-plugin/icon.png" width="96" alt="stardeck icon">

# stardeck

A cozy space theme for [Claude Code](https://claude.com/claude-code). A plum-and-amber starfield sits behind the conversation, and a small hi-fi deck above the prompt shows the few numbers worth watching while you work.

![stardeck: a plum starfield with the deck above the prompt](assets/preview.svg)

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
- A deep-space backdrop on the desktop app: soft rose and violet nebula at the edges, and stars, a few of them twinkling slowly. The middle stays dark so text reads easily. It is cheap to draw (no blur, opacity-only animation) and rests when your system asks for reduced motion.
- A welcome line and an empty-prompt hint to match. No sounds.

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
