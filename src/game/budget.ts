import type { Day, Targets } from "../types"
import { totals } from "./helpers"

/** A meal idea the budget card can offer. Values are for one serving. */
export interface FoodIdea {
  name: string
  kcal: number
  p: number
  c: number
  f: number
}

export type BudgetLevel = "good" | "info" | "warn"

export interface BudgetMsg {
  level: BudgetLevel
  text: string
}

export interface Budget {
  goal: number
  eaten: number
  /** Calories left to the goal; negative when over. */
  left: number
  protein: number
  pEaten: number
  pLeft: number
  /** Half-width of the calorie quest's band (±10% or ±220 kcal, whichever is wider). */
  band: number
  /** Where the day stands against the band. */
  state: "under" | "in" | "over"
  /** Calories you'd expect to have eaten by now, for today only. */
  pace: number | null
  messages: BudgetMsg[]
  ideas: FoodIdea[]
}

/** Ideas the card picks from. Simple, high-protein, easy to buy. */
export const IDEAS: FoodIdea[] = [
  { name: "Whey shake (1 scoop, water)", kcal: 120, p: 24, c: 3, f: 2 },
  { name: "Egg whites, 200 g", kcal: 104, p: 22, c: 2, f: 0 },
  { name: "Tuna can in water + cucumber", kcal: 135, p: 27, c: 3, f: 1 },
  { name: "Greek yogurt 0%, 200 g", kcal: 118, p: 20, c: 8, f: 0 },
  { name: "Cottage cheese, 200 g", kcal: 180, p: 24, c: 8, f: 5 },
  { name: "Protein bar", kcal: 200, p: 20, c: 22, f: 7 },
  { name: "Greek yogurt, berries & whey", kcal: 260, p: 42, c: 24, f: 2 },
  { name: "2 eggs on whole-grain toast", kcal: 300, p: 18, c: 26, f: 13 },
  { name: "Turkey & veg wrap", kcal: 350, p: 30, c: 34, f: 10 },
  { name: "Chicken, rice & veg bowl", kcal: 450, p: 50, c: 45, f: 6 },
  { name: "Lean beef, rice & broccoli", kcal: 520, p: 40, c: 50, f: 16 },
  { name: "Salmon, potato & salad", kcal: 560, p: 40, c: 45, f: 22 },
  { name: "Home plate: veg, palm of meat, fist of starch", kcal: 600, p: 40, c: 60, f: 22 },
  { name: "Chicken pasta, big plate", kcal: 750, p: 55, c: 90, f: 16 },
]

/** Free foods for when the budget is spent but you're still hungry. */
export const LIGHT_IDEAS: FoodIdea[] = [
  { name: "Big salad or steamed veg, no oil", kcal: 60, p: 3, c: 10, f: 0 },
  { name: "Egg whites, 150 g", kcal: 78, p: 16, c: 1, f: 0 },
  { name: "Greek yogurt 0%, 150 g", kcal: 88, p: 15, c: 6, f: 0 },
]

/** Share of the day's calories you'd usually have eaten by `hour` (7:00 → 0, 21:00 → all). */
export function paceShare(hour: number): number {
  if (hour <= 7) return 0
  if (hour >= 21) return 1
  return (hour - 7) / 14
}

/** Which meal slot to suggest at this hour. */
export function mealForHour(hour: number): string {
  if (hour < 10) return "Breakfast"
  if (hour < 12) return "Meal 2"
  if (hour < 14.5) return "Lunch"
  if (hour < 17) return "Meal 4"
  if (hour < 20.5) return "Dinner"
  return "Snacks"
}

/**
 * Picks up to `max` ideas that best fill what's left.
 * Ideas must fit inside the calories left (plus a little slack), and protein matters more when
 * there's a lot of it still to go.
 */
export function pickIdeas(left: number, pLeft: number, max = 3): FoodIdea[] {
  if (left < 60) return pLeft > 10 ? LIGHT_IDEAS.slice(0, max) : []
  const fits = IDEAS.filter((x) => x.kcal <= left + 60)
  if (!fits.length) return LIGHT_IDEAS.slice(0, max)
  // One meal shouldn't try to cover more than ~800 kcal, so aim for the smaller of the two.
  const aim = Math.min(left, 800)
  const pAim = Math.max(0, pLeft) * Math.min(1, aim / Math.max(left, 1))
  const score = (x: FoodIdea) => {
    const kcalMiss = Math.abs(aim - x.kcal) / Math.max(aim, 1)
    const pMiss = pAim > 0 ? Math.max(0, pAim - x.p) / pAim : 0
    const density = x.p / Math.max(x.kcal, 1) // grams per kcal
    return kcalMiss + pMiss * 0.8 - density * 1.5
  }
  return [...fits].sort((a, b) => score(a) - score(b)).slice(0, max)
}

/**
 * Calorie budget for a day.
 * @param now  Current time, used for pace on today's date only.
 * @param isToday  Whether `d` is today. Past and future days get a plain summary.
 */
export function budget(d: Day, T: Targets, now: Date, isToday: boolean): Budget {
  const t = totals(d)
  const goal = Math.round(T.kcal)
  const eaten = Math.round(t.kcal)
  const left = goal - eaten
  const pEaten = Math.round(t.p)
  const protein = Math.round(T.protein)
  const pLeft = Math.max(0, protein - pEaten)
  const band = Math.max(goal * 0.1, 220)
  const state = eaten > goal + band ? "over" : eaten >= goal - band ? "in" : "under"
  const hour = now.getHours() + now.getMinutes() / 60
  const pace = isToday ? Math.round(goal * paceShare(hour)) : null
  const messages: BudgetMsg[] = []
  const r = (x: number) => Math.round(Math.abs(x)).toLocaleString()

  if (!isToday) {
    if (!eaten) messages.push({ level: "info", text: "Nothing logged for this day." })
    else if (state === "in") messages.push({ level: "good", text: `Landed in range: ${r(eaten)} of ${r(goal)} kcal.` })
    else if (state === "over") messages.push({ level: "warn", text: `Finished ${r(left)} kcal over. One day won't undo progress; just get back to your target, no need to cut back to make up for it.` })
    else messages.push({ level: "warn", text: `Finished ${r(left)} kcal under. Eating well below target costs muscle and energy, so aim to land in range.` })
    if (eaten && pLeft > protein * 0.05) messages.push({ level: "info", text: `Protein came up ${r(pLeft)} g short.` })
    return { goal, eaten, left, protein, pEaten, pLeft, band, state, pace, messages, ideas: [] }
  }

  // Calories
  if (state === "over") {
    messages.push({
      level: "warn",
      text: `You're ${r(left)} kcal over today's goal. If you're still hungry, stick to veg and lean protein. Don't skip meals tomorrow to make up for it; just go back to your normal target.`,
    })
  } else if (left <= 0) {
    messages.push({
      level: "good",
      text: `Goal reached with ${r(goal + band - eaten)} kcal of wiggle room still inside the quest range. Anything else should be mostly protein or veg.`,
    })
  } else if (state === "in") {
    messages.push({ level: "good", text: `In range: ${r(left)} kcal left to your goal.` })
  } else if (pace != null && eaten > pace + band && left > 0) {
    const meals = hour < 14 ? "lunch and dinner" : hour < 18 ? "dinner and a snack" : "the rest of the night"
    messages.push({
      level: "warn",
      text: `You're ahead of pace: only ${r(left)} kcal left for ${meals}. Lean on protein and veg so you stay full.`,
    })
  } else if (hour >= 18 && left > band) {
    messages.push({
      level: "warn",
      text: `You still have ${r(left)} kcal to eat. Don't go to bed far under; it costs muscle and recovery. A protein-heavy dinner or snack gets you there.`,
    })
  } else if (!eaten) {
    messages.push({ level: "info", text: `${r(goal)} kcal and ${r(protein)} g protein to go today.` })
  } else {
    messages.push({ level: "info", text: `On track: ${r(left)} kcal left.` })
  }

  // Protein
  const kcalShare = goal > 0 ? eaten / goal : 0
  const pShare = protein > 0 ? pEaten / protein : 1
  if (pLeft > 0 && kcalShare >= 0.6 && pShare < kcalShare - 0.2) {
    const perK = left > 0 ? Math.round((pLeft / left) * 100) : null
    messages.push({
      level: "warn",
      text: `Calories are going faster than protein: ${r(pLeft)} g protein left${perK ? `, about ${perK} g per 100 kcal you have left` : ""}. Make the next thing you eat protein-first.`,
    })
  } else if (pLeft === 0 && protein > 0) {
    messages.push({ level: "good", text: "Protein target hit." })
  }

  const ideas = pickIdeas(left, pLeft)
  return { goal, eaten, left, protein, pEaten, pLeft, band, state, pace, messages, ideas }
}
