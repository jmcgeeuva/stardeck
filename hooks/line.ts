// The one line above the prompt, as colored runs. Pure: a snapshot and the
// time in, runs out, so it can be tested and drawn on any surface.

import type { Git, Limit, Snap } from '../types'

export const C = {
  base: '#8a7f99', // plum-grey: labels, calm values
  value: '#cfc3d6', // soft values
  amber: '#f0b46a', // lamp amber: look at this
  sage: '#9fbf9a', // healthy
  rose: '#e0807a', // act now
  faint: '#4a4058', // separators, empty meter cells
  strip: '#211b29', // the desktop strip
}

export type Run = { text: string; color: string; bold?: boolean }
type Level = 0 | 1 | 2 // calm, look, act
type Part = { runs: Run[]; level: Level; drop: number; git?: 'full' | 'compact' } // higher drop leaves first when narrow

const STEPS = '▁▂▃▄▅▆▇█'

export function meter(pct: number, cells = 8): Run[] {
  const filled = Math.round((Math.max(0, Math.min(100, pct)) / 100) * cells)
  const runs: Run[] = []
  for (let i = 0; i < cells; i++) {
    const glyph = STEPS[Math.min(STEPS.length - 1, Math.floor((i / (cells - 1)) * (STEPS.length - 1)))]!
    const zone = i / cells
    const color = i >= filled ? C.faint : zone < 0.5 ? C.sage : zone < 0.8 ? C.amber : C.rose
    const last = runs[runs.length - 1]
    if (last && last.color === color) last.text += glyph
    else runs.push({ text: glyph, color })
  }
  return runs
}

export const k = (tokens: number): string =>
  tokens >= 1_000_000 ? `${(tokens / 1_000_000).toFixed(tokens >= 10_000_000 ? 0 : 1)}M` : tokens >= 1000 ? `${Math.round(tokens / 1000)}k` : `${tokens}`

export function clock(ms: number): string {
  const d = new Date(ms)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** A moment ahead: a time today, or a day and time further out. */
export function when(ms: number, now: number): string {
  return ms - now > 20 * 3600_000 ? `${DAYS[new Date(ms).getDay()]} ${clock(ms)}` : clock(ms)
}

export function countdown(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`
}

const label = (text: string): Run => ({ text, color: C.base })
const levelColor = (l: Level) => (l === 2 ? C.rose : l === 1 ? C.amber : C.value)

function limitPart(l: Limit, short: string, hitAt: number | null, now: number): Part {
  const pct = Math.round(l.pct)
  const warnPace = hitAt !== null && (l.resetsAt === null || hitAt < l.resetsAt)
  const level: Level = pct >= 90 ? 2 : pct >= 75 || warnPace ? 1 : 0
  const runs: Run[] = [label(`${short} `), ...meter(pct), { text: ` ${pct}%`, color: levelColor(level) }]
  if (warnPace && hitAt !== null) {
    runs.push({ text: ` → limit ~${when(hitAt, now)}`, color: C.amber })
  } else if (l.resetsAt !== null && l.resetsAt > now) {
    runs.push({ text: ` → ${when(l.resetsAt, now)}`, color: C.base })
  }
  return { runs, level, drop: 0 }
}

function gitPart(g: Git, compact: boolean): Part {
  const runs: Run[] = [label('⎇ '), { text: g.branch, color: C.value }]
  let level: Level = 0
  const add = (text: string, l: Level) => {
    runs.push({ text: ` ${text}`, color: l === 0 ? C.base : levelColor(l) })
    if (l > level) level = l
  }
  if (g.conflicts) add(`⚠ ${g.conflicts} conflict${g.conflicts > 1 ? 's' : ''}`, 2)
  if (g.ahead) add(`↑${g.ahead}`, g.isDefault || g.ahead >= 5 ? 1 : 0)
  if (g.behind) add(`↓${g.behind}`, 1)
  if (!compact) {
    const changed = [g.added + g.untracked ? `+${g.added + g.untracked}` : '', g.modified ? `~${g.modified}` : '', g.deleted ? `-${g.deleted}` : '']
      .filter(Boolean)
      .join(' ')
    if (changed) add(changed, 0)
    if (!g.hasUpstream && !g.isDefault) add('not pushed', 1)
    if (g.unpushedBranches) add(`${g.unpushedBranches} branch${g.unpushedBranches > 1 ? 'es' : ''} unpushed`, 1)
    if (g.stash) add(`stash ${g.stash}`, 0)
  }
  return { runs, level, drop: 2, git: compact ? 'compact' : 'full' }
}

export function buildLine(s: Snap, now: number, width: number): Run[] {
  const parts: Part[] = []

  const five = s.limits.find(l => l.kind === 'five_hour')
  const week = s.limits.find(l => l.kind === 'seven_day')
  // The main window always shows: 5-hour where the plan has one, else weekly.
  if (five) parts.push(limitPart(five, '5h', s.hitAt, now))
  if (week && !five) parts.push(limitPart(week, 'wk', s.hitAt, now))
  if (week && five && week.pct >= 50) parts.push({ ...limitPart(week, 'wk', null, now), drop: 3 })

  if (s.ctxPct !== null) {
    const pct = Math.round(s.ctxPct)
    const level: Level = pct >= 85 ? 2 : pct >= 70 ? 1 : 0
    const runs: Run[] = [label('ctx '), ...meter(pct, 6), { text: ` ${pct}%`, color: levelColor(level) }]
    if (pct >= 70 && s.ctxTokens !== null && s.ctxWindow !== null) {
      runs.push({ text: ` · ~${k(Math.max(0, s.ctxWindow - s.ctxTokens))} left`, color: levelColor(level) })
    }
    parts.push({ runs, level, drop: 0 })
  }

  if (s.cacheWarm !== null) {
    const left = s.cacheExpiresAt === null ? null : s.cacheExpiresAt - now
    const resend = s.recacheTokens ?? s.ctxTokens ?? 0
    const big = resend >= 80_000 || (s.ctxPct ?? 0) >= 40
    if (s.isWorking) {
      parts.push({ runs: [label('☕ '), { text: 'brewing', color: C.base }], level: 0, drop: 4 })
    } else if (s.cacheWarm && left !== null && left > 0) {
      const level: Level = left < 60_000 ? 1 : 0
      parts.push({ runs: [label('☕ '), { text: countdown(left), color: level ? C.amber : C.sage }], level, drop: 1 })
    } else if (big) {
      parts.push({
        runs: [label('☕ '), { text: `cold · re-sends ${k(resend)} · /compact or new chat cheaper`, color: C.amber }],
        level: 1,
        drop: 1,
      })
    } else {
      parts.push({ runs: [label('☕ '), { text: 'cold', color: C.base }], level: 0, drop: 4 })
    }
  }

  const tokens = (name: string, total: number, cached: number | null): Part => {
    const runs: Run[] = [label(`${name} `), { text: k(total), color: C.value }]
    if (cached && total > 0) runs.push({ text: ` · ${Math.floor((cached / total) * 100)}% cached`, color: C.base })
    return { runs, level: 0, drop: 3 }
  }
  if (s.isWorking && s.thisTurn) parts.push(tokens('turn', s.thisTurn, s.thisTurnCached))
  else if (s.lastTurn) parts.push(tokens('last', s.lastTurn, s.lastTurnCached))

  parts.push({
    runs: [{ text: s.canaryDead ? '⊘ canary dead · new tab' : s.canaryOff ? '🐤 off' : '🐤', color: s.canaryDead ? C.rose : s.canaryOff ? C.base : C.amber }],
    level: s.canaryDead ? 2 : 0,
    drop: 0,
  })

  if (s.running > 0) parts.push({ runs: [{ text: `⏵ ${s.running} running`, color: C.amber }], level: 0, drop: 2 })

  if (s.git) parts.push(gitPart(s.git, false))

  // Fit: drop the most droppable parts (git first shrinks to its compact form).
  const len = (ps: Part[]) => 2 + ps.reduce((n, p) => n + p.runs.reduce((m, r) => m + [...r.text].length, 0) + 3, 0)
  let fitted = parts
  while (len(fitted) > width && fitted.length > 1) {
    const gitIndex = fitted.findIndex(p => p.git === 'full')
    if (gitIndex >= 0 && s.git) {
      fitted = fitted.map((p, i) => (i === gitIndex ? gitPart(s.git!, true) : p))
      continue
    }
    const worst = fitted.reduce((w, p, i) => (p.drop > fitted[w]!.drop ? i : w), 0)
    if (fitted[worst]!.drop === 0) break
    fitted = fitted.filter((_, i) => i !== worst)
  }

  const mood = fitted.reduce<Level>((m, p) => (p.level > m ? p.level : m), 0)
  const out: Run[] = [{ text: '◐ ', color: mood === 2 ? C.rose : mood === 1 ? C.amber : C.sage }]
  fitted.forEach((p, i) => {
    if (i > 0) out.push({ text: '  ·  ', color: C.faint })
    out.push(...p.runs)
  })
  return out
}

// ---------- git ----------

/** Parses `git status --porcelain=v2 --branch --show-stash`. */
export function parseStatus(text: string): Omit<Git, 'isDefault' | 'unpushedBranches'> {
  const g = { branch: 'HEAD', hasUpstream: false, ahead: 0, behind: 0, added: 0, modified: 0, deleted: 0, untracked: 0, conflicts: 0, stash: 0 }
  for (const line of text.split('\n')) {
    if (line.startsWith('# branch.head ')) g.branch = line.slice(14).trim()
    else if (line.startsWith('# branch.upstream ')) g.hasUpstream = true
    else if (line.startsWith('# branch.ab ')) {
      const m = /\+(\d+) -(\d+)/.exec(line)
      if (m) {
        g.ahead = Number(m[1])
        g.behind = Number(m[2])
      }
    } else if (line.startsWith('# stash ')) g.stash = Number(line.slice(8)) || 0
    else if (line.startsWith('u ')) g.conflicts++
    else if (line.startsWith('? ')) g.untracked++
    else if (line.startsWith('1 ') || line.startsWith('2 ')) {
      const xy = line.slice(2, 4)
      if (xy.includes('A')) g.added++
      else if (xy.includes('D')) g.deleted++
      else g.modified++
    }
  }
  return g
}
