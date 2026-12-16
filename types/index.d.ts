export type Limit = { kind: string; pct: number; resetsAt: number | null }

export type Git = {
  branch: string
  isDefault: boolean
  hasUpstream: boolean
  ahead: number
  behind: number
  added: number
  modified: number
  deleted: number
  untracked: number
  conflicts: number
  stash: number
  unpushedBranches: number
}

export type Snap = {
  limits: Limit[]
  /** When the 5-hour window runs out at the current pace; null when it won't before the reset. */
  hitAt: number | null
  ctxPct: number | null
  ctxTokens: number | null
  ctxWindow: number | null
  cacheWarm: boolean | null
  cacheExpiresAt: number | null
  recacheTokens: number | null
  lastTurn: number | null
  thisTurn: number | null
  /** The part of those read from the prompt cache. */
  lastTurnCached: number | null
  thisTurnCached: number | null
  isWorking: boolean
  /** True once a main-loop answer did not start with the canary phrase; stays true for the session. */
  canaryDead: boolean
  /** True when no canary phrase is set (setting or bird pane): the canary is grey and checks nothing. */
  canaryOff: boolean
  running: number
  git: Git | null
}

declare module 'claude-code' {
  interface PluginState {
    'stardeck': { snap: Snap | null; tick: number; shells: string[]; pane: number }
  }
}
