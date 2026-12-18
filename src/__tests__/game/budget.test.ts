import { describe, it, expect } from "vitest"
import { budget, pickIdeas, paceShare, mealForHour, IDEAS } from "../../game/budget"
import type { Day, Targets } from "../../types"

const T: Targets = { kcal: 2200, protein: 200, carbs: 200, fat: 60, rest: false, long: false, ses: "push" } as Targets

function day(kcal: number, p: number): Day {
  return {
    date: "2026-12-18",
    foods: kcal ? [{ id: "a", meal: "Lunch", name: "x", kcal, p, c: 0, f: 0, qty: 1 }] : [],
    lifts: [], runs: [], weight: null, supps: {}, water: 0, sleep: null, steps: null, rest: null,
    session: null, mob: false, waist: null, neck: null, bf: null, bfSrc: null, photo: false,
  } as Day
}

const at = (h: number) => new Date(2026, 11, 18, h, 0)

describe("budget", () => {
  it("reports calories left and the quest band", () => {
    const b = budget(day(1000, 80), T, at(12), true)
    expect(b.left).toBe(1200)
    expect(b.band).toBe(220)
    expect(b.state).toBe("under")
  })

  it("flags being ahead of pace early in the day", () => {
    const b = budget(day(1700, 120), T, at(11), true)
    expect(b.messages.some((m) => m.level === "warn" && /ahead of pace/.test(m.text))).toBe(true)
  })

  it("warns against under-eating late in the day", () => {
    const b = budget(day(900, 80), T, at(20), true)
    expect(b.messages.some((m) => /Don't go to bed far under/.test(m.text))).toBe(true)
  })

  it("is in range inside the band and over beyond it, without punishing", () => {
    expect(budget(day(2350, 200), T, at(21), true).state).toBe("in")
    const over = budget(day(2600, 200), T, at(21), true)
    expect(over.state).toBe("over")
    expect(over.messages[0]!.text).toMatch(/Don't skip meals tomorrow/)
  })

  it("flags protein falling behind calories", () => {
    const b = budget(day(1600, 60), T, at(15), true)
    expect(b.messages.some((m) => /protein-first/.test(m.text))).toBe(true)
  })

  it("gives a summary, not pace, for other days", () => {
    const b = budget(day(1500, 150), T, at(12), false)
    expect(b.pace).toBeNull()
    expect(b.ideas).toEqual([])
    expect(b.messages[0]!.text).toMatch(/under/)
  })
})

describe("pickIdeas", () => {
  it("only suggests foods that fit what's left", () => {
    for (const x of pickIdeas(300, 40)) expect(x.kcal).toBeLessThanOrEqual(360)
  })
  it("prefers protein-dense food when protein is short", () => {
    const top = pickIdeas(500, 60)[0]!
    expect(top.p / top.kcal).toBeGreaterThan(0.08)
  })
  it("offers light food only when spent but protein is still short", () => {
    expect(pickIdeas(-100, 30).every((x) => x.kcal < 100)).toBe(true)
    expect(pickIdeas(-100, 0)).toEqual([])
  })
  it("has sane macros in the idea list", () => {
    for (const x of IDEAS) {
      const est = x.p * 4 + x.c * 4 + x.f * 9
      expect(Math.abs(est - x.kcal) / x.kcal).toBeLessThan(0.2)
    }
  })
})

describe("time helpers", () => {
  it("paces from 7:00 to 21:00", () => {
    expect(paceShare(6)).toBe(0)
    expect(paceShare(14)).toBe(0.5)
    expect(paceShare(22)).toBe(1)
  })
  it("picks a meal for the hour", () => {
    expect(mealForHour(8)).toBe("Breakfast")
    expect(mealForHour(13)).toBe("Lunch")
    expect(mealForHour(19)).toBe("Dinner")
  })
})
