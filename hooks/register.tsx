import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, SessionPromptCache, SessionRateLimit } from 'claude-code'

import type { Snap } from '../types'
import { buildDeck } from './deck'
import { buildLine } from './line'

// Canary: the final answer of each turn should open with the phrase declared by a
// `CANARY: <phrase>` line in the user's global CLAUDE.md. With no such line the
// canary is grey and checks nothing. Only the yes/no result is kept; the answer
// text and the file are never stored or sent (the phrase itself is kept in memory).
let canaryPhrase: string | null = null

// Imports are dynamic and inside the try so a runtime that blocks node:* modules
// only turns the canary grey instead of stopping the whole plugin from loading.
async function loadCanaryPhrase(): Promise<string | null> {
  try {
    const { readFileSync } = await import('node:fs')
    const { homedir } = await import('node:os')
    const { join } = await import('node:path')
    const dir = process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude')
    const m = /^[ \t]*CANARY:[ \t]*(.+?)[ \t]*$/m.exec(readFileSync(join(dir, 'CLAUDE.md'), 'utf8'))
    return m ? m[1] : null
  } catch {
    return null
  }
}

const snapAtom = atom({ plugin: 'stardeck', key: 'snap' } as const, null)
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

// ---------- hooks ----------

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    // A reload (or a restart) starts this module over: pick up what was last
    // shown, so the last turn's tokens and the limits survive it.
    canaryPhrase = await loadCanaryPhrase()
    const kept = await read($, snapAtom)
    if (kept) {
      Object.assign(snap, kept, { isWorking: false, thisTurn: null, thisTurnCached: null })
    }
    snap.canaryOff = canaryPhrase === null
    if (snap.canaryOff) snap.canaryDead = false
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
      const { Box, Svg } = $.ui.resolve(e)
      // Keep every part; the drawing scales down to the slot it is given.
      const deck = buildDeck(live, now, Math.max(1100, e.props.bodyColumns * 9))
      return (
        <Box>
          <Svg source={deck.svg} alt={deck.alt} />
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
