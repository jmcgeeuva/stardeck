// The hi-fi deck: the bar above the prompt drawn as a small amp display for
// the desktop and mobile apps. Pure: a snapshot and the time in, SVG out.

import type { Git, Snap } from '../types'
import { countdown, k, when } from './line'

const D = {
  panel0: '#231b2c',
  panel1: '#16111c',
  edge: '#3b3048',
  shine: '#ffffff',
  track: '#33293f',
  label: '#8a7f99',
  value: '#ece3f2',
  amber: '#f4b866',
  sage: '#9fd19a',
  rose: '#ef8a83',
  divider: '#2e2539',
  chip: '#2b2236',
}
const MONO = "ui-monospace, 'SF Mono', Menlo, monospace"
const SANS = "-apple-system, 'SF Pro Text', 'Helvetica Neue', sans-serif"

type Level = 0 | 1 | 2
const tone = (l: Level) => (l === 2 ? D.rose : l === 1 ? D.amber : D.sage)

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const H = 78
const MID = H / 2

type Section = { width: number; level: Level; draw: (x: number) => string; drop: number }

function text(x: number, y: number, body: string, size: number, fill: string, opts: { anchor?: string; weight?: number; mono?: boolean; spacing?: number } = {}) {
  return `<text x="${x}" y="${y}" font-family="${opts.mono ? MONO : SANS}" font-size="${size}" font-weight="${opts.weight ?? 500}" fill="${fill}" text-anchor="${opts.anchor ?? 'start'}"${opts.spacing ? ` letter-spacing="${opts.spacing}"` : ''}>${esc(body)}</text>`
}

/** A ring gauge with its value inside and a label and note beside it. */
function gauge(name: string, pct: number | null, level: Level, note: string, noteLevel: Level): Section {
  const r = 21
  const c = 2 * Math.PI * r
  const shown = Math.max(0, Math.min(100, pct ?? 0))
  return {
    width: 150,
    level,
    drop: 0,
    draw: x => {
      const cx = x + 30
      return [
        `<circle cx="${cx}" cy="${MID}" r="${r}" fill="none" stroke="${D.track}" stroke-width="5"/>`,
        `<circle cx="${cx}" cy="${MID}" r="${r}" fill="none" stroke="${tone(level)}" stroke-width="5" stroke-linecap="round" stroke-dasharray="${((shown / 100) * c).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 ${cx} ${MID})"/>`,
        text(cx, MID + 4.5, pct === null ? '–' : `${Math.round(pct)}`, 13, pct === null ? D.label : D.value, { anchor: 'middle', weight: 700, mono: true }),
        text(x + 62, MID - 6, name, 10, D.label, { weight: 600, spacing: 2 }),
        text(x + 62, MID + 11, note, 11.5, noteLevel ? tone(noteLevel) : D.value, { weight: 500 }),
      ].join('')
    },
  }
}

/** Empty slots keep the deck the same size before the first reply fills them in. */
function waiting(kind: 'cache' | 'tokens'): Section {
  return {
    width: 150,
    level: 0,
    drop: kind === 'cache' ? 1 : 3,
    draw: x =>
      kind === 'cache'
        ? [text(x + 34, MID + 3, '–:––', 22, D.track, { weight: 600, mono: true }), text(x + 34, MID + 26, 'cache –', 10.5, D.label, { weight: 500 })].join('')
        : [text(x, MID - 8, 'LAST TURN', 10, D.label, { weight: 600, spacing: 2 }), text(x, MID + 10, '–', 18, D.track, { weight: 700, mono: true })].join(''),
  }
}

function cache(s: Snap, now: number): Section | null {
  if (s.cacheWarm === null) return waiting('cache')
  const left = s.cacheExpiresAt === null ? null : s.cacheExpiresAt - now
  const resend = s.recacheTokens ?? s.ctxTokens ?? 0
  const big = resend >= 80_000 || (s.ctxPct ?? 0) >= 40
  const warm = s.cacheWarm && left !== null && left > 0
  const level: Level = s.isWorking ? 0 : warm ? (left! < 60_000 ? 1 : 0) : big ? 1 : 0
  const digits = s.isWorking ? '··:··' : warm ? countdown(left!) : 'cold'
  const caption = s.isWorking ? 'brewing' : warm ? 'cache warm' : big ? `re-sends ${k(resend)} · /compact cheaper` : 'cache cold'
  const ttl = left !== null && left > 30 * 60_000 ? 3_600_000 : 300_000
  const frac = warm ? Math.max(0, Math.min(1, left! / ttl)) : 0
  const glow = warm || s.isWorking ? D.amber : level ? D.amber : D.label
  const width = big && !warm && !s.isWorking ? 230 : 150
  return {
    width,
    level,
    drop: 1,
    draw: x => {
      // A little mug, steaming while the cache is warm.
      const mx = x + 4
      const mug = [
        `<rect x="${mx}" y="${MID - 12}" width="16" height="18" rx="3" fill="none" stroke="${glow}" stroke-width="2"/>`,
        `<path d="M${mx + 16} ${MID - 8}a5 5 0 0 1 0 10" fill="none" stroke="${glow}" stroke-width="2"/>`,
        warm || s.isWorking
          ? `<path d="M${mx + 5} ${MID - 16}c-3-4 3-6 0-10M${mx + 11} ${MID - 16}c-3-4 3-6 0-10" fill="none" stroke="${glow}" stroke-width="1.5" stroke-linecap="round" opacity="0.6"/>`
          : '',
      ].join('')
      const dx = x + 34
      return [
        mug,
        // a soft glow behind the digits, then the digits
        `<text x="${dx}" y="${MID + 3}" font-family="${MONO}" font-size="22" font-weight="600" fill="none" stroke="${glow}" stroke-width="4" opacity="0.18">${esc(digits)}</text>`,
        text(dx, MID + 3, digits, 22, glow, { weight: 600, mono: true }),
        `<rect x="${dx}" y="${MID + 10}" width="74" height="3" rx="1.5" fill="${D.track}"/>`,
        frac > 0 ? `<rect x="${dx}" y="${MID + 10}" width="${(74 * frac).toFixed(1)}" height="3" rx="1.5" fill="${glow}"/>` : '',
        text(dx, MID + 26, caption, 10.5, level ? D.amber : D.label, { weight: 500 }),
      ].join('')
    },
  }
}

function tokens(s: Snap): Section | null {
  const isLive = s.isWorking && !!s.thisTurn
  const total = isLive ? s.thisTurn! : s.lastTurn
  if (!total) return waiting('tokens')
  const cached = (isLive ? s.thisTurnCached : s.lastTurnCached) ?? 0
  const share = total > 0 ? cached / total : 0
  return {
    width: 150,
    level: 0,
    drop: 3,
    draw: x => {
      const bw = 112
      return [
        text(x, MID - 8, isLive ? 'THIS TURN' : 'LAST TURN', 10, D.label, { weight: 600, spacing: 2 }),
        text(x, MID + 10, k(total), 18, D.value, { weight: 700, mono: true }),
        `<rect x="${x}" y="${MID + 16}" width="${bw}" height="4" rx="2" fill="${D.amber}" opacity="0.85"/>`,
        `<rect x="${x}" y="${MID + 16}" width="${(bw * share).toFixed(1)}" height="4" rx="2" fill="${D.sage}" opacity="0.75"/>`,
        text(x + bw, MID + 10, `${Math.floor(share * 100)}% cached`, 10, D.label, { anchor: 'end', weight: 500 }),
      ].join('')
    },
  }
}

/** The canary: a yellow bird while the session follows the name rule; red, ringed and struck through once it stops. */
const RED = '#e5484d'

function canary(dead: boolean, off: boolean): Section {
  const fill = dead ? RED : off ? '#8b8b94' : '#f6cf4a'
  const wing = dead ? '#a8262b' : off ? '#6e6e77' : '#e0a92e'
  return {
    width: 56,
    level: dead ? 2 : 0,
    drop: 0,
    draw: x => {
      const cx = x + 28
      const bird = [
        `<polygon points="-10,1 -19,-3 -17,7" fill="${fill}"/>`,
        `<ellipse cx="0" cy="3" rx="11" ry="8" fill="${fill}"/>`,
        `<circle cx="8" cy="-5" r="6" fill="${fill}"/>`,
        `<polygon points="13,-6 19,-4 13,-3" fill="${D.amber}"/>`,
        `<ellipse cx="-1" cy="3" rx="6" ry="4" fill="${wing}"/>`,
        `<circle cx="10" cy="-6" r="1.2" fill="#2a2030"/>`,
        `<path d="M-2 10v4M3 10v4" stroke="${D.amber}" stroke-width="1.5" stroke-linecap="round"/>`,
      ].join('')
      const out = [`<g transform="translate(${cx} ${MID}) scale(0.85)">${bird}</g>`]
      if (dead) {
        out.push(`<circle cx="${cx}" cy="${MID}" r="23" fill="none" stroke="${RED}" stroke-width="3"/>`)
        out.push(`<line x1="${cx - 16}" y1="${MID - 16}" x2="${cx + 16}" y2="${MID + 16}" stroke="${RED}" stroke-width="3" stroke-linecap="round"/>`)
      }
      return out.join('')
    },
  }
}

function git(g: Git): Section {
  const chips: { label: string; level: Level }[] = []
  if (g.conflicts) chips.push({ label: `⚠ ${g.conflicts}`, level: 2 })
  if (g.ahead) chips.push({ label: `↑${g.ahead}`, level: g.isDefault || g.ahead >= 5 ? 1 : 0 })
  if (g.behind) chips.push({ label: `↓${g.behind}`, level: 1 })
  if (g.added + g.untracked) chips.push({ label: `+${g.added + g.untracked}`, level: 0 })
  if (g.modified) chips.push({ label: `~${g.modified}`, level: 0 })
  if (g.deleted) chips.push({ label: `-${g.deleted}`, level: 0 })
  if (!g.hasUpstream && !g.isDefault) chips.push({ label: 'not pushed', level: 1 })
  if (g.unpushedBranches) chips.push({ label: `${g.unpushedBranches} br unpushed`, level: 1 })
  if (g.stash) chips.push({ label: `stash ${g.stash}`, level: 0 })
  const widths = chips.map(c => 12 + [...c.label].length * 6.6)
  const branch = g.branch.length > 22 ? `${g.branch.slice(0, 21)}…` : g.branch
  const width = Math.max(40 + branch.length * 7.4, widths.reduce((a, b) => a + b + 5, 0)) + 6
  const level = chips.reduce<Level>((m, c) => (c.level > m ? c.level : m), 0)
  return {
    width,
    level,
    drop: 2,
    draw: x => {
      const out = [
        `<path d="M${x + 3} ${MID - 15}v12M${x + 11} ${MID - 15}c0 6-8 5-8 10" fill="none" stroke="${D.label}" stroke-width="1.6" stroke-linecap="round"/>`,
        `<circle cx="${x + 3}" cy="${MID - 1}" r="2" fill="${D.label}"/><circle cx="${x + 11}" cy="${MID - 16}" r="2" fill="${D.label}"/>`,
        text(x + 20, MID - 4, branch, 13, D.value, { weight: 600, mono: true }),
      ]
      let cx = x
      chips.forEach((c, i) => {
        const w = widths[i]!
        const color = c.level ? tone(c.level) : D.label
        out.push(`<rect x="${cx}" y="${MID + 5}" width="${w.toFixed(1)}" height="17" rx="8.5" fill="${D.chip}" stroke="${color}" stroke-opacity="0.45"/>`)
        out.push(text(cx + w / 2, MID + 17.5, c.label, 10.5, color, { anchor: 'middle', weight: 600, mono: true }))
        cx += w + 5
      })
      return out.join('')
    },
  }
}

export type Deck = { svg: string; width: number; height: number; alt: string }

export function buildDeck(s: Snap, now: number, maxWidth: number): Deck {
  const sections: Section[] = []
  const alt: string[] = []

  const five = s.limits.find(l => l.kind === 'five_hour')
  const week = s.limits.find(l => l.kind === 'seven_day')
  const main = five ?? week
  if (main) {
    const pct = main.pct
    const warnPace = s.hitAt !== null && (main.resetsAt === null || s.hitAt < main.resetsAt)
    const level: Level = pct >= 90 ? 2 : pct >= 75 || warnPace ? 1 : 0
    const note = warnPace ? `limit ~${when(s.hitAt!, now)}` : main.resetsAt ? `resets ${when(main.resetsAt, now)}` : ''
    sections.push(gauge(main === five ? '5-HOUR' : 'WEEK', pct, level, note, warnPace ? 1 : 0))
    alt.push(`${main === five ? '5-hour' : 'weekly'} limit ${Math.round(pct)}% used${note ? `, ${note}` : ''}`)
  }
  if (five && week && week.pct >= 50) {
    const level: Level = week.pct >= 90 ? 2 : week.pct >= 75 ? 1 : 0
    sections.push({ ...gauge('WEEK', week.pct, level, week.resetsAt ? `resets ${when(week.resetsAt, now)}` : '', 0), drop: 3 })
    alt.push(`weekly limit ${Math.round(week.pct)}%`)
  }
  if (!main) sections.push(gauge('5-HOUR', null, 0, 'after 1st reply', 0))
  if (s.ctxPct === null) sections.push(gauge('CONTEXT', null, 0, '', 0))
  if (s.ctxPct !== null) {
    const pct = s.ctxPct
    const level: Level = pct >= 85 ? 2 : pct >= 70 ? 1 : 0
    const left = s.ctxTokens !== null && s.ctxWindow !== null ? s.ctxWindow - s.ctxTokens : null
    const note = left === null ? '' : pct >= 70 ? `~${k(left)} left` : `${k(s.ctxTokens!)} / ${k(s.ctxWindow!)}`
    sections.push(gauge('CONTEXT', pct, level, note, level))
    alt.push(`context ${Math.round(pct)}% full`)
  }
  const c = cache(s, now)
  if (c) {
    sections.push(c)
    if (s.cacheWarm !== null) alt.push(s.isWorking ? 'cache: working' : s.cacheWarm ? `cache warm` : 'cache cold')
  }
  const t = tokens(s)
  if (t) {
    sections.push(t)
    if (s.isWorking ? s.thisTurn : s.lastTurn) alt.push(`${s.isWorking ? 'this turn' : 'last turn'} ${k((s.isWorking ? s.thisTurn : s.lastTurn) ?? 0)} tokens`)
  }
  sections.push(canary(s.canaryDead, s.canaryOff))
  alt.push(s.canaryDead ? 'canary dead: start a new tab' : s.canaryOff ? 'canary off: click the deck to set a phrase' : 'canary alive')
  if (s.git) {
    sections.push(git(s.git))
    alt.push(`git ${s.git.branch}`)
  }

  const pad = 18
  const gap = 26
  const ledW = 26
  const running = s.running > 0 ? 34 : 0
  const total = (list: Section[]) => pad * 2 + ledW + running + list.reduce((n, x) => n + x.width, 0) + gap * Math.max(0, list.length - 1)
  let fitted = sections
  while (total(fitted) > maxWidth && fitted.some(x => x.drop > 0)) {
    const worst = fitted.reduce((w, x, i) => (x.drop > fitted[w]!.drop ? i : w), 0)
    fitted = fitted.filter((_, i) => i !== worst)
  }

  const mood = fitted.reduce<Level>((m, x) => (x.level > m ? x.level : m), 0)
  const width = Math.round(total(fitted))
  const body: string[] = []
  // The health LED, with a soft halo.
  const lx = pad + 6
  body.push(`<circle cx="${lx}" cy="${MID}" r="11" fill="${tone(mood)}" opacity="0.14"/>`)
  body.push(`<circle cx="${lx}" cy="${MID}" r="4.5" fill="${tone(mood)}"/>`)
  let x = pad + ledW
  if (running) {
    body.push(`<rect x="${x}" y="${MID - 9}" width="28" height="18" rx="9" fill="${D.chip}" stroke="${D.amber}" stroke-opacity="0.5"/>`)
    body.push(text(x + 14, MID + 4, `⏵${s.running}`, 10.5, D.amber, { anchor: 'middle', weight: 700, mono: true }))
    x += running
  }
  fitted.forEach((sec, i) => {
    if (i > 0) {
      body.push(`<line x1="${x - gap / 2}" y1="${MID - 20}" x2="${x - gap / 2}" y2="${MID + 20}" stroke="${D.divider}" stroke-width="1"/>`)
    }
    body.push(sec.draw(x))
    x += sec.width + gap
  })

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${H}" viewBox="0 0 ${width} ${H}">
<defs><linearGradient id="pn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${D.panel0}"/><stop offset="1" stop-color="${D.panel1}"/></linearGradient></defs>
<rect x="0.5" y="0.5" width="${width - 1}" height="${H - 1}" rx="16" fill="url(#pn)" stroke="${D.edge}"/>
<line x1="16" y1="1.5" x2="${width - 16}" y2="1.5" stroke="${D.shine}" stroke-opacity="0.07"/>
${body.join('')}
</svg>`
  return { svg, width, height: H, alt: alt.join('; ') || 'usage deck' }
}

