import { useStore } from "../../store/useStore"
import { useDay } from "../../store/derived"
import { quests } from "../../game/quests"
import { shortDate, todayKey } from "../../game/helpers"
import { STATS } from "../../constants"

const CHECK_SVG = `<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`

/** One-tap list of everything for the day. Logged data ticks items automatically;
 *  anything else can be ticked off (and unticked) by hand. */
export function TodayChecklist() {
  const profile = useStore((s) => s.profile)
  const date = useStore((s) => s.date)
  const saveDay = useStore((s) => s.saveDay)
  const day = useDay()
  const r = quests(day, profile)
  const checks = day.checks ?? {}

  function toggle(id: string, on: boolean) {
    const next = { ...checks }
    if (on) next[id] = true
    else delete next[id]
    saveDay({ ...day, checks: next }, on ? `check:${id}` : undefined)
  }

  return (
    <div className="box">
      <div className="row" style={{ alignItems: "center", justifyContent: "space-between" }}>
        <h2>{date === todayKey() ? "Today's checklist" : `Checklist for ${shortDate(date)}`}</h2>
        <span className="num">{r.done} / {r.core.length}</span>
      </div>
      <span className="hint">Tap what you finished. Items you've logged tick themselves.</span>

      <div className="checklist">
        {r.q.map((x) => {
          const logged = x.done && !x.manual
          const s = STATS[x.stat as keyof typeof STATS]
          return (
            <button
              key={x.id}
              type="button"
              className="ck"
              aria-pressed={x.done}
              disabled={logged}
              onClick={() => toggle(x.id, !x.done)}
              style={{ "--c": `var(${s?.c ?? "--accent"})` } as React.CSSProperties}
            >
              <span className="check" dangerouslySetInnerHTML={{ __html: CHECK_SVG }} />
              <span className="ck-name">
                {x.name}
                {x.bonus && <span className="hint"> · bonus</span>}
              </span>
              <span className="ck-tag">{logged ? "Logged" : `+${x.xp}`}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
