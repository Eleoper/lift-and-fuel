/* Run stopwatch and rest countdown.
 *
 * Both clocks store wall-clock timestamps (Date.now()) instead of counting
 * ticks, so they stay correct when the phone locks, the tab sleeps or the
 * app reloads. The UI just re-reads them a few times a second.
 */

/* -------- Run stopwatch -------- */

export interface RunClock {
  /** When the current running stretch began, or null while paused/idle. */
  startedAt: number | null
  /** Time banked from earlier running stretches. */
  accMs: number
  /** Elapsed time at each lap tap. */
  laps: number[]
  /** When the run first started. Kept for matching Apple Health data later. */
  firstStart: number | null
  /** When Finish was tapped. */
  endedAt: number | null
}

export type RunStatus = "idle" | "running" | "paused" | "done"

export const RUN_IDLE: RunClock = {
  startedAt: null,
  accMs: 0,
  laps: [],
  firstStart: null,
  endedAt: null,
}

export function runStatus(c: RunClock): RunStatus {
  if (c.endedAt != null) return "done"
  if (c.startedAt != null) return "running"
  if (c.firstStart != null) return "paused"
  return "idle"
}

export function runElapsed(c: RunClock, now: number): number {
  return c.accMs + (c.startedAt != null ? Math.max(0, now - c.startedAt) : 0)
}

export function runStart(c: RunClock, now: number): RunClock {
  if (c.startedAt != null || c.endedAt != null) return c
  return { ...c, startedAt: now, firstStart: c.firstStart ?? now }
}

export function runPause(c: RunClock, now: number): RunClock {
  if (c.startedAt == null) return c
  return { ...c, accMs: runElapsed(c, now), startedAt: null }
}

export function runLap(c: RunClock, now: number): RunClock {
  if (c.startedAt == null) return c
  return { ...c, laps: [...c.laps, runElapsed(c, now)] }
}

export function runFinish(c: RunClock, now: number): RunClock {
  if (c.firstStart == null || c.endedAt != null) return c
  return { ...runPause(c, now), endedAt: now }
}

/** Split time (ms) of each lap. */
export function lapSplits(c: RunClock): number[] {
  const out: number[] = []
  let prev = 0
  for (const t of c.laps) {
    out.push(t - prev)
    prev = t
  }
  return out
}

/* -------- Rest countdown -------- */

export interface RestClock {
  /** When the countdown hits zero, or null when no rest is running. */
  endsAt: number | null
  /** Length of the rest that was started, in seconds (for the progress bar). */
  totalSec: number
}

export const REST_IDLE: RestClock = { endsAt: null, totalSec: 0 }

export function restStart(sec: number, now: number): RestClock {
  return { endsAt: now + sec * 1000, totalSec: sec }
}

export function restLeft(r: RestClock, now: number): number {
  return r.endsAt == null ? 0 : Math.max(0, r.endsAt - now)
}

/** Add or remove time from a running rest. Never goes below zero. */
export function restAdjust(r: RestClock, deltaSec: number, now: number): RestClock {
  if (r.endsAt == null) return r
  const endsAt = Math.max(now, r.endsAt + deltaSec * 1000)
  return { endsAt, totalSec: Math.max(1, r.totalSec + deltaSec) }
}

/* -------- Formatting -------- */

/** 75_000 → "1:15", 3_725_000 → "1:02:05". */
export function clock(ms: number, roundUp = false): string {
  const total = roundUp ? Math.ceil(ms / 1000) : Math.floor(ms / 1000)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const ss = String(s).padStart(2, "0")
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`
}

/** Elapsed ms → minutes for the run log, to the nearest second. */
export function toMinutes(ms: number): number {
  return Math.round(ms / 1000) / 60
}

/* -------- Persistence -------- */

const KEY = "liftfuel:timers"

export interface TimerState {
  run: RunClock
  rest: RestClock
}

export function loadTimers(): TimerState {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const o = JSON.parse(raw) as Partial<TimerState>
      return {
        run: { ...RUN_IDLE, ...(o.run ?? {}) },
        rest: { ...REST_IDLE, ...(o.rest ?? {}) },
      }
    }
  } catch {
    /* ignore corrupt or unavailable storage */
  }
  return { run: RUN_IDLE, rest: REST_IDLE }
}

export function saveTimers(patch: Partial<TimerState>): void {
  try {
    const next = { ...loadTimers(), ...patch }
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    // Storage full or blocked
  }
}
