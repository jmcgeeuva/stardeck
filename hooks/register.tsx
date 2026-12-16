import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, SessionPromptCache, SessionRateLimit } from 'claude-code'

import type { Snap } from '../types'
import { buildDeck } from './deck'
import { buildLine } from './line'

// Canary: the final answer of each turn should open with the canary phrase. The phrase
// is the one set by clicking the bird (kept in the plugin store), else the plugin's
// `canaryPhrase` setting. Empty means off (grey). Only the yes/no result is kept; the
// answer text is never stored or sent.
let canaryPhrase: string | null = null
let settingPhrase = ''

const asPhrase = (v: string): string | null => (v.trim() === '' ? null : v)

const snapAtom = atom({ plugin: 'stardeck', key: 'snap' } as const, null)
// Bumped only when the phrase is saved or turned off, to rebuild the pane's text box.
const paneAtom = atom({ plugin: 'stardeck', key: 'pane' } as const, 0)
const tickAtom = atom({ plugin: 'stardeck', key: 'tick' } as const, 0)

// ---------- live numbers (module state; a reload starts them over) ----------

const snap: Snap = {
  limits: [],
  hitAt: null,
  ctxPct: null,
  ctxTokens: null,
  ctxWindow: null,
  cacheWarm: null,
  cacheExpiresAt: null,
  recacheTokens: null,
  lastTurn: null,
  thisTurn: null,
  lastTurnCached: null,
  thisTurnCached: null,
  isWorking: false,
  canaryDead: false,
  canaryOff: true,
  running: 0,
  git: null,
}
const samples: { t: number; pct: number }[] = []
let lastJson = ''

async function publish($: EngineInterface) {
  const json = JSON.stringify(snap)
  if (json === lastJson) return
  lastJson = json
  const copy: Snap = JSON.parse(json)
  await update($, snapAtom, () => copy)
}

let paceKind = ''

function takeUsage(now: number, limits: SessionRateLimit[], context: { tokens?: number; window: number; percent?: number }, cache?: SessionPromptCache) {
  // A response without a reading (a small helper request) keeps the last one.
  if (limits.length > 0) {
    snap.limits = limits.map(l => ({ kind: l.kind, pct: l.percentUsed, resetsAt: l.resetsAt ? Date.parse(l.resetsAt) : null }))
  }
  if (context.percent !== undefined) snap.ctxPct = context.percent
  if (context.tokens !== undefined) snap.ctxTokens = context.tokens
  snap.ctxWindow = context.window
  if (cache) {
    snap.cacheWarm = cache.isWarm
    snap.cacheExpiresAt = cache.expiresAt ?? null
    snap.recacheTokens = cache.recacheTokens ?? null
  }

  // Pace: how fast the main window (5-hour if the plan has one, else weekly) is filling.
  const main = snap.limits.find(l => l.kind === 'five_hour') ?? snap.limits.find(l => l.kind === 'seven_day')
  if (!main) {
    snap.hitAt = null
    return
  }
  if (main.kind !== paceKind) {
    paceKind = main.kind
    samples.length = 0
  }
  const isWeek = main.kind === 'seven_day'
  const keepMs = isWeek ? 12 * 3600_000 : 45 * 60_000
  const minSpan = isWeek ? 30 * 60_000 : 5 * 60_000
  const last = samples[samples.length - 1]
  if (!last || last.pct !== main.pct) samples.push({ t: now, pct: main.pct })
  while (samples.length > 1 && now - samples[0]!.t > keepMs) samples.shift()
  const first = samples[0]!
  const span = now - first.t
  const rise = main.pct - first.pct
  snap.hitAt = span >= minSpan && rise > 0 && main.pct < 100 ? now + ((100 - main.pct) / rise) * span : null
}

async function refreshUsage($: EngineInterface) {
  const [usage, now] = await Promise.all([$.session.usage(), $.clock.now()])
  takeUsage(now, usage.rateLimits, usage.context, usage.promptCache)
}

// Clicking the deck opens a small pane that shows the phrase in use and takes a new one
// (Enter saves; empty or "Turn off" switches the canary off).
const CANARY_PANE = 'canary'

async function openCanaryPane($: EngineInterface) {
  await $.ui.open({ id: CANARY_PANE, title: 'Canary phrase' })
}

async function saveCanary($: EngineInterface, value: string, keepOpen = false) {
  await $.store.set('canaryPhrase', value)
  canaryPhrase = asPhrase(value)
  snap.canaryOff = canaryPhrase === null
  snap.canaryDead = false
  await publish($)
  // Redraw the pane, whose text box is rebuilt (so it shows the empty default after a turn-off).
  await update($, paneAtom, n => (n + 1) % 1_000_000)
  if (keepOpen) {
    $.ui.toast('Canary turned off. Reload plugins or start a new session to be sure it applies.')
    return
  }
  await $.ui.close({ id: CANARY_PANE })
  $.ui.toast('Canary phrase saved. Reload plugins or start a new session to be sure it applies.')
}

// ---------- hooks ----------

export const register: Register = (on, options) => {
  settingPhrase = typeof options?.canaryPhrase === 'string' ? options.canaryPhrase : ''
  on('session.start', async ($, e, next) => {
    // A reload (or a restart) starts this module over: pick up what was last
    // shown, so the last turn's tokens and the limits survive it.
    const chosen = await $.store.get('canaryPhrase')
    canaryPhrase = asPhrase(typeof chosen === 'string' ? chosen : settingPhrase)
    const kept = await read($, snapAtom)
    if (kept) {
      Object.assign(snap, kept, { isWorking: false, thisTurn: null, thisTurnCached: null })
    }
    snap.canaryOff = canaryPhrase === null
    // The phrase may have changed since the stored state was written, so a reload starts the check afresh.
    snap.canaryDead = false
    lastJson = JSON.stringify(snap)

    void (async () => {
      await refreshUsage($)
      await publish($)
    })().catch(() => {})

    // The cache countdown ticks once a second, only while it is counting.
    $.clock.every(1000, () => {
      if (snap.cacheWarm && snap.cacheExpiresAt !== null) {
        void update($, tickAtom, n => (n + 1) % 1_000_000)
      }
    })
    $.clock.every(30_000, () => {
      void refreshUsage($).then(() => publish($)).catch(() => {})
    })

    return next(e)
  })

  // Limits, context and cache, pushed after each response.
  on('session.measure', async ($, e, next) => {
    takeUsage(await $.clock.now(), e.rateLimits, e.context, e.promptCache)
    await publish($)
    return next(e)
  })

  on('turn.start', async ($, e, next) => {
    if ((e as { agentId?: string }).agentId) return next(e)
    snap.isWorking = true
    snap.thisTurn = 0
    snap.thisTurnCached = 0
    await publish($)
    return next(e)
  })

  // Every model request of the turn: what it read and wrote.
  on('turn.step', async function* ($, e, next) {
    const result = yield* next(e)
    const u = result.usage
    if (u && !e.agentId) {
      snap.thisTurn = (snap.thisTurn ?? 0) + u.input_tokens + u.output_tokens + u.cache_read_input_tokens + u.cache_creation_input_tokens
      snap.thisTurnCached = (snap.thisTurnCached ?? 0) + u.cache_read_input_tokens
      await refreshUsage($).catch(() => {})
      await publish($)
    }
    return result
  })

  on('turn.complete', async ($, e, next) => {
    if (e.agentId) return next(e)
    if (canaryPhrase !== null && e.reason === 'answer' && e.answer.trim() !== '' && !e.answer.trimStart().startsWith(canaryPhrase)) snap.canaryDead = true
    snap.isWorking = false
    if (snap.thisTurn) {
      snap.lastTurn = snap.thisTurn
      snap.lastTurnCached = snap.thisTurnCached
    }
    snap.thisTurn = null
    snap.thisTurnCached = null
    await refreshUsage($).catch(() => {})
    await publish($)
    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: CANARY_PANE }, async ($, e) => {
    const { Box, Text, Input, Button } = $.ui.resolve(e)
    const tick = await read($, paneAtom) // a new key per change rebuilds the text box
    return (
      <Box flexDirection="column">
        <Text>{canaryPhrase === null ? 'The canary is off. Add a phrase (your name, for example) and tell Claude to start every reply with it, e.g. in your CLAUDE.md.' : `Replies should start with "${canaryPhrase}". Type a new phrase and press Enter to change it.`}</Text>
        <Input key={`phrase-${tick}`} value={canaryPhrase ?? ''} placeholder="Add a canary phrase here (your name, for example)" submitLabel="save" autoFocus onSubmit={v => void saveCanary($, v).catch(() => {})} />
        <Button key="off" onPress={() => void saveCanary($, '', true).catch(() => {})}>Turn off</Button>
      </Box>
    )
  })

  // The one line above the prompt.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey || e.props.isCollapsed) return next(e)
    const data = await read($, snapAtom)
    await read($, tickAtom) // redraw on each countdown tick
    if (data === null) return next(e)
    // The app knows best whether a turn is running.
    const live: Snap = { ...data, isWorking: e.props.isWorking }
    const now = await $.clock.now()
    // Desktop and mobile: the hi-fi deck, drawn.
    if (e.surface === 'desktop' || e.surface === 'mobile' || e.surface === 'vscode') {
      const { Box, Svg, Button } = $.ui.resolve(e)
      // Keep every part; the drawing scales down to the slot it is given.
      const deck = buildDeck(live, now, Math.max(1100, e.props.bodyColumns * 9))
      return (
        <Box>
          <Button key="canary" plain onPress={() => {
              // Not awaited: the press must finish at once, the dialog may stay open.
              void openCanaryPane($).catch(() => {})
            }}>
            <Svg source={deck.svg} alt={deck.alt} />
          </Button>
        </Box>
      )
    }

    // Terminal: the same numbers as one quiet line.
    const { Box, Text } = $.ui.resolve(e)
    const runs = buildLine(live, now, e.props.bodyColumns)
    return (
      <Box>
        <Text wrap="truncate-end">
          {runs.map((r, i) => (
            <Text key={`r${i}`} color={r.color} bold={r.bold}>
              {r.text}
            </Text>
          ))}
        </Text>
      </Box>
    )
  })
}
