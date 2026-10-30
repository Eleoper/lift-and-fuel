import { describe, it, expect, beforeEach } from "vitest"
import {
  RUN_IDLE, runStart, runPause, runLap, runFinish, runElapsed, runStatus, lapSplits,
  restStart, restLeft, restAdjust, clock, toMinutes, loadTimers, saveTimers,
} from "../../lib/timer"

describe("run stopwatch", () => {
  it("excludes paused time and records start/end", () => {
    let c = runStart(RUN_IDLE, 1_000)
    expect(runStatus(c)).toBe("running")
    expect(runElapsed(c, 61_000)).toBe(60_000)
    c = runPause(c, 61_000)
    expect(runStatus(c)).toBe("paused")
    expect(runElapsed(c, 500_000)).toBe(60_000)
    c = runStart(c, 100_000)
    c = runFinish(c, 130_000)
    expect(runStatus(c)).toBe("done")
    expect(c.accMs).toBe(90_000)
    expect(c.firstStart).toBe(1_000)
    expect(c.endedAt).toBe(130_000)
  })

  it("splits laps", () => {
    let c = runStart(RUN_IDLE, 0)
    c = runLap(c, 120_000)
    c = runLap(c, 230_000)
    expect(lapSplits(c)).toEqual([120_000, 110_000])
  })

  it("ignores lap while paused and start after finish", () => {
    const p = runPause(runStart(RUN_IDLE, 0), 10)
    expect(runLap(p, 20)).toBe(p)
    const f = runFinish(p, 30)
    expect(runStart(f, 40)).toBe(f)
  })
})

describe("rest countdown", () => {
  it("counts down and adjusts without going negative", () => {
    let r = restStart(90, 0)
    expect(restLeft(r, 30_000)).toBe(60_000)
    r = restAdjust(r, 15, 30_000)
    expect(restLeft(r, 30_000)).toBe(75_000)
    r = restAdjust(r, -600, 30_000)
    expect(restLeft(r, 30_000)).toBe(0)
    expect(restLeft(r, 99_000)).toBe(0)
  })
})

describe("formatting", () => {
  it("formats clocks", () => {
    expect(clock(75_000)).toBe("1:15")
    expect(clock(3_725_000)).toBe("1:02:05")
    expect(clock(500, true)).toBe("0:01")
    expect(toMinutes(90_400)).toBe(1.5)
  })
})

describe("persistence", () => {
  beforeEach(() => localStorage.clear())
  it("round-trips and merges", () => {
    saveTimers({ rest: restStart(60, 5) })
    saveTimers({ run: runStart(RUN_IDLE, 7) })
    const t = loadTimers()
    expect(t.rest.endsAt).toBe(60_005)
    expect(t.run.startedAt).toBe(7)
  })
})
