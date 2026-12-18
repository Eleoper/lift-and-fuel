import { useEffect, useState } from "react"
import { useStore } from "../../store/useStore"
import { useDay, useTargets } from "../../store/derived"
import { budget, mealForHour, type FoodIdea } from "../../game/budget"
import { fmt, todayKey } from "../../game/helpers"

interface BudgetCardProps {
  onFill: (food: FoodIdea & { meal?: string }) => void
}

/** Re-renders once a minute so pace warnings follow the clock. */
function useMinute(): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(id)
  }, [])
  return now
}

export function BudgetCard({ onFill }: BudgetCardProps) {
  const date = useStore((s) => s.date)
  const day = useDay()
  const T = useTargets()
  const now = useMinute()
  const isToday = date === todayKey()
  const b = budget(day, T, now, isToday)

  const pct = b.goal > 0 ? Math.min(100, (b.eaten / b.goal) * 100) : 0
  const pacePct = b.pace != null && b.goal > 0 ? Math.min(100, (b.pace / b.goal) * 100) : null
  const pPct = b.protein > 0 ? Math.min(100, (b.pEaten / b.protein) * 100) : 0
  const meal = mealForHour(now.getHours() + now.getMinutes() / 60)
  const dayType = T.rest ? "Rest day" : T.long ? "Long-run day" : "Training day"

  return (
    <div className="box budget">
      <div className="box-h">
        <h2>Calories</h2>
        <span className="hint">{dayType} &middot; goal {fmt(b.goal)} kcal</span>
      </div>

      <div className="budget-big">
        <div>
          <span className={`budget-num num${b.state === "over" ? " over" : ""}`}>
            {fmt(Math.abs(b.left))}
          </span>
          <span className="hint"> kcal {b.left >= 0 ? "left" : "over"}</span>
        </div>
        <span className="hint num">
          {fmt(b.eaten)} eaten
        </span>
      </div>

      <div
        className={`bar budget-bar${b.state === "over" ? " over" : ""}`}
        role="progressbar"
        aria-label="Calories eaten"
        aria-valuemin={0}
        aria-valuemax={b.goal}
        aria-valuenow={b.eaten}
      >
        <i style={{ width: `${pct}%` }} />
        {pacePct != null && pacePct > 0 && pacePct < 100 && (
          <span className="pace-tick" style={{ left: `${pacePct}%` }} title="Where you'd usually be by now" />
        )}
      </div>

      <div className="budget-protein">
        <span className="hint">
          Protein <b className="num" style={{ color: "var(--protein)" }}>{fmt(b.pEaten)}</b> / {fmt(b.protein)} g
        </span>
        <div className="bar" style={{ ["--c" as string]: "var(--protein)" }}>
          <i style={{ width: `${pPct}%` }} />
        </div>
      </div>

      <ul className="budget-msgs">
        {b.messages.map((m, i) => (
          <li key={i} className={`bmsg ${m.level}`}>
            {m.text}
          </li>
        ))}
      </ul>

      {b.ideas.length > 0 && (
        <div>
          <span className="label">
            {b.left < 60 ? "If you're still hungry" : "Ideas that fit what's left"}
          </span>
          <div className="chips" style={{ marginTop: 6 }}>
            {b.ideas.map((x) => (
              <button key={x.name} type="button" className="chip" onClick={() => onFill({ ...x, meal })}>
                {x.name}
                <em>
                  {fmt(x.kcal)} &middot; P{fmt(x.p)}
                </em>
              </button>
            ))}
          </div>
          <p className="hint" style={{ marginTop: 6 }}>
            Tap one to fill the form below, then adjust and add.
          </p>
        </div>
      )}
    </div>
  )
}
