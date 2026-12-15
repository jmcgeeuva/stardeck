import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, SessionPromptCache, SessionRateLimit, ThemeSetArgs } from 'claude-code'

import type { Git, Snap } from '../types'
import { buildDeck } from './deck'
import { buildLine, C, parseStatus } from './line'
import { makeColors } from './make-colors.js'
import { SCENE } from './scene'

const snapAtom = atom({ plugin: 'stardeck', key: 'snap' } as const, null)
const tickAtom = atom({ plugin: 'stardeck', key: 'tick' } as const, 0)
const shellsAtom = atom({ plugin: 'stardeck', key: 'shells' } as const, [])

// ---------- look ----------

// Deep plum space with lamp-amber accents; a lavender dusk by day.
const { theme, problems } = makeColors({
  label: 'Stardeck',
  roles: { accent: '#c9874a', danger: '#c8566a', success: '#6f9f74', warning: '#c08a2e', pro: '#8a6fb8' },
  light: {
    gray: {
      anchors: {
        'surface-0': '#ebe2df',
        'surface-1': '#f1eae7',
        'surface-2': '#f7f2f0',
        'text-primary': '#2a2230',
        'text-secondary': '#4d4257',
        'text-muted': '#625670',
      },
    },
  },
  dark: {
    gray: {
      anchors: {
        'surface-0': '#17131c',
        'surface-1': '#1e1924',
        'surface-2': '#252029',
        'surface-3': '#2c2631',
        'text-primary': '#ede6f0',
        'text-secondary': '#cfc3d6',
        'text-muted': '#a99db3',
      },
    },
  },
})

const LOOK: ThemeSetArgs = {
  colors: theme,
  backdrop: { scene: 'deep-space', glass: { blur: 0, opacity: 0.86 } },
}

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
  running: 0,
  git: null,
}
const samples: { t: number; pct: number }[] = []
let agentsRunning = 0
let lastJson = ''
let defaultBranch: string | null = null
let hasRemote: boolean | null = null
let isGitBusy = false

async function publish($: EngineInterface) {
  const shells = await read($, shellsAtom)
  snap.running = agentsRunning + shells.length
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

async function git($: EngineInterface, argv: string[]): Promise<string | null> {
  try {
    const r = await $.process.run(['git', ...argv], { timeoutMs: 5000 })
    return r.exitCode === 0 ? r.stdout : null
  } catch {
    return null
  }
}

async function refreshGit($: EngineInterface) {
  if (isGitBusy) return
  isGitBusy = true
  try {
    const status = await git($, ['status', '--porcelain=v2', '--branch', '--show-stash'])
    if (status === null) {
      snap.git = null
      return
    }
    if (hasRemote === null) {
      const remotes = await git($, ['remote'])
      hasRemote = remotes !== null && remotes.trim() !== ''
    }
    if (defaultBranch === null) {
      const head = await git($, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'])
      defaultBranch = head ? head.trim().replace(/^origin\//, '') : 'main'
    }
    const base = parseStatus(status)
    let unpushed = 0
    const refs = await git($, ['for-each-ref', '--format=%(refname:short)%09%(upstream:short)%09%(upstream:track)', 'refs/heads'])
    if (refs) {
      const orphans: string[] = []
      for (const line of refs.split('\n').filter(Boolean)) {
        const [name, upstream, track] = line.split('\t')
        if (!name || name === base.branch || name === defaultBranch) continue
        if (upstream) {
          if (track?.includes('ahead')) unpushed++
        } else {
          orphans.push(name)
        }
      }
      for (const name of orphans.slice(0, 6)) {
        const count = await git($, ['rev-list', '--count', `${defaultBranch}..${name}`])
        if (count && Number(count.trim()) > 0) unpushed++
      }
    }
    // With no remote there is nowhere to push: say nothing about pushing.
    const next: Git = hasRemote
      ? { ...base, isDefault: base.branch === defaultBranch, unpushedBranches: unpushed }
      : { ...base, hasUpstream: true, isDefault: true, unpushedBranches: 0 }
    snap.git = next
  } finally {
    isGitBusy = false
  }
}

async function refreshAgents($: EngineInterface) {
  try {
    const agents = await $.agent.list()
    agentsRunning = agents.filter(a => a.status === 'running' || a.status === 'pending' || a.status === 'waiting').length
  } catch {
    agentsRunning = 0
  }
}

// ---------- hooks ----------

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    // A reload (or a restart) starts this module over: pick up what was last
    // shown, so the last turn's tokens and the limits survive it.
    const kept = await read($, snapAtom)
    if (kept) {
      Object.assign(snap, kept, { isWorking: false, thisTurn: null, thisTurnCached: null })
      lastJson = JSON.stringify(snap)
    }
    const unpainted = problems.find(line => line.startsWith("Desktop won't paint"))
    if (unpainted !== undefined) $.ui.log(unpainted)
    await $.theme.set(LOOK)

    void (async () => {
      await Promise.all([refreshUsage($), refreshGit($), refreshAgents($)])
      await publish($)
    })().catch(() => {})

    // The cache countdown ticks once a second, only while it is counting.
    $.clock.every(1000, () => {
      if (snap.cacheWarm && snap.cacheExpiresAt !== null) {
        void update($, tickAtom, n => (n + 1) % 1_000_000)
      }
    })
    $.clock.every(5000, () => {
      void refreshAgents($).then(() => publish($)).catch(() => {})
    })
    $.clock.every(30_000, () => {
      void Promise.all([refreshUsage($), refreshGit($)]).then(() => publish($)).catch(() => {})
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
    snap.isWorking = false
    if (snap.thisTurn) {
      snap.lastTurn = snap.thisTurn
      snap.lastTurnCached = snap.thisTurnCached
    }
    snap.thisTurn = null
    snap.thisTurnCached = null
    await Promise.all([refreshUsage($).catch(() => {}), refreshGit($)])
    await publish($)
    return next(e)
  })

  // Files changed: look at git again.
  on('tool.call', { tool: ['Edit', 'Write', 'NotebookEdit'] }, async ($, e, next) => {
    const result = await next(e)
    void refreshGit($).then(() => publish($)).catch(() => {})
    return result
  })

  // Background shells: counted while they run.
  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    const result = await next(e)
    const out = 'result' in result ? (result.result as { backgroundTaskId?: string } | undefined) : undefined
    const id = out?.backgroundTaskId
    if (id) {
      await update($, shellsAtom, list => [...list.filter(x => x !== id), id].slice(-20))
      await publish($)
    }
    return result
  })

  on('tool.call', { tool: 'TaskStop' }, async ($, e, next) => {
    const result = await next(e)
    const id = e.task_id ?? e.shell_id
    if (id) {
      await update($, shellsAtom, list => list.filter(x => x !== id))
      await publish($)
    }
    return result
  })

  on('prompt.submit', async ($, e, next) => {
    if (e.origin.kind === 'task-notification') {
      const text = e.text
      await update($, shellsAtom, list => list.filter(id => !text.includes(id)))
      await publish($)
    }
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

  on('ui.render', { component: 'Placeholder' }, ($, e, next) =>
    next({ ...e, props: { ...e.props, text: 'stars are out, what are we making?' } }),
  )

  on('ui.render', { component: 'Welcome' }, async ($, e, next) => {
    const { Box, Text } = $.ui.resolve(e)
    return (
      <Box flexDirection="column">
        {await next(e)}
        <Text color={C.amber}> ◐ late session · the stars are out</Text>
      </Box>
    )
  })

  on('ui.render', { component: 'Backdrop' }, ($, e, next) => {
    if (e.surface !== 'desktop' && e.surface !== 'mobile') return next(e)
    const { Svg } = $.ui.resolve(e)
    return <Svg source={SCENE} alt="Deep space in plum and amber: soft nebula and slowly twinkling stars" />
  })
}
