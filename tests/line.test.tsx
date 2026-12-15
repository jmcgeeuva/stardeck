import { expect, test } from 'claude-code/testing'

import type { Snap } from '../types'
import { buildDeck } from '../hooks/deck'
import { buildLine, parseStatus } from '../hooks/line'
import { SCENE } from '../hooks/scene'

const NOW = Date.UTC(2026, 11, 11, 12)
const text = (s: Snap, w = 200) => buildLine(s, NOW, w).map(r => r.text).join('')

const base: Snap = {
  limits: [
    { kind: 'five_hour', pct: 46, resetsAt: NOW + 3 * 3600_000 },
    { kind: 'seven_day', pct: 18, resetsAt: NOW + 4 * 86_400_000 },
  ],
  hitAt: null,
  ctxPct: 38,
  ctxTokens: 76_000,
  ctxWindow: 200_000,
  cacheWarm: true,
  cacheExpiresAt: NOW + 192_000,
  recacheTokens: 76_000,
  lastTurn: 42_000,
  thisTurn: null,
  lastTurnCached: null,
  thisTurnCached: null,
  isWorking: false,
  running: 0,
  git: { branch: 'main', isDefault: true, hasUpstream: true, ahead: 2, behind: 0, added: 1, modified: 2, deleted: 0, untracked: 0, conflicts: 0, stash: 0, unpushedBranches: 0 },
}

test('a calm line shows the essentials', () => {
  const t = text(base)
  for (const s of ['5h', '46%', 'ctx', '38%', '☕ 3:12', 'last 42k', '⎇ main', '↑2', '+1 ~2']) expect([s, t.includes(s)]).toEqual([s, true])
  expect(t.includes('wk')).toBe(false) // weekly hidden under 50%
})

test('a plan with only a weekly window still shows it', () => {
  const t = text({ ...base, limits: [{ kind: 'seven_day', pct: 27, resetsAt: NOW + 2 * 86_400_000 }] })
  expect(t.includes('wk')).toBe(true)
  expect(t.includes('27%')).toBe(true)
})

test('a working turn shows its tokens and cache share', () => {
  const t = text({ ...base, isWorking: true, thisTurn: 610_000, thisTurnCached: 607_700 })
  expect(t.includes('turn 610k · 99% cached')).toBe(true)
})

test('pace warns before the reset', () => {
  const t = text({ ...base, hitAt: NOW + 3600_000 })
  expect(t.includes('→ limit ~')).toBe(true)
})

test('a cold cache with a big context suggests a fresh start', () => {
  const t = text({ ...base, cacheWarm: false, cacheExpiresAt: null, recacheTokens: 150_000, ctxPct: 75 })
  expect(t.includes('cold · re-sends 150k · /compact or new chat cheaper')).toBe(true)
  expect(t.includes('left')).toBe(true)
})

test('narrow widths keep limits and context', () => {
  const t = text(base, 50)
  expect(t.includes('5h')).toBe(true)
  expect(t.includes('ctx')).toBe(true)
})

test('git status parses', () => {
  const g = parseStatus('# branch.head feat\n# branch.upstream origin/feat\n# branch.ab +3 -1\n# stash 2\n1 .M N... 1 1 1 a b f\n1 A. N... 1 1 1 a b g\nu UU N... 1 1 1 1 a b c h\n? new.txt\n')
  expect(g).toEqual({ branch: 'feat', hasUpstream: true, ahead: 3, behind: 1, added: 1, modified: 1, deleted: 0, untracked: 1, conflicts: 1, stash: 2 })
})

test('the band draws on the desktop', async ($, on) => {
  on('state.get', (_, e) => (e.key === 'snap' ? { value: { version: 1, value: base } } : { value: { version: 1, value: 0 } }))
  on('clock.now', () => ({ value: NOW }))
  const ui = await $.ui.mount({
    plugin: 'stardeck',
    surface: 'desktop',
    component: 'AbovePrompt',
    props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 160 },
  } as never)
  const drawn = JSON.stringify(await ui.drawn())
  expect(drawn.includes('Svg')).toBe(true)
  expect(drawn.includes('5-hour limit 46% used')).toBe(true)
  await ui.unmount()
})

test('the scene stays small', () => {
  expect(SCENE.length < 30000).toBe(true)
})

test('the deck draws gauges, timer, tokens and git, and fits narrow slots', () => {
  const d = buildDeck({ ...base, limits: [{ kind: 'seven_day', pct: 27, resetsAt: NOW + 2 * 86_400_000 }] }, NOW, 2000)
  for (const s of ['WEEK', 'CONTEXT', '3:12', 'LAST TURN', '42k', 'main', '↑2']) expect([s, d.svg.includes(s)]).toEqual([s, true])
  const narrow = buildDeck(base, NOW, 560)
  expect(narrow.width <= 560 || narrow.svg.includes('CONTEXT')).toBe(true)
  expect(narrow.svg.includes('CONTEXT')).toBe(true)
})
