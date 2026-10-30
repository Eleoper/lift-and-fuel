import { useEffect, useRef, useState } from "react"
import {
  clock,
  loadTimers,
  restAdjust,
  restLeft,
  restStart,
  saveTimers,
  REST_IDLE,
  type RestClock,
} from "../../lib/timer"
import { fireAlert, primeAlert, useTicker } from "../../hooks/useTicker"

const PRESETS = [30, 60, 90, 120, 180]

function presetLabel(s: number): string {
  return s < 60 ? `${s}s` : s % 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : `${s / 60} min`
}

interface Props {
  /** Preset to highlight, e.g. 90 for "6×400 m, 90 s rest". */
  suggestSec?: number | null
}

export function RestTimer({ suggestSec }: Props) {
  const [r, setR] = useState<RestClock>(() => loadTimers().rest)
  const [custom, setCustom] = useState("")
  const [justDone, setJustDone] = useState(false)
  const running = r.endsAt != null
  const now = useTicker(running)
  const left = restLeft(r, now)
  const fired = useRef(false)

  function update(next: RestClock) {
    setR(next)
    saveTimers({ rest: next })
  }

  function begin(sec: number) {
    if (!(sec > 0)) return
    primeAlert()
    fired.current = false
    setJustDone(false)
    update(restStart(sec, Date.now()))
  }

  // Countdown reached zero: beep and buzz once, then clear.
  useEffect(() => {
    if (running && left <= 0 && !fired.current) {
      fired.current = true
      fireAlert()
      setJustDone(true)
      update(REST_IDLE)
    }
  }, [running, left])

  const pct = running && r.totalSec ? Math.min(100, (left / (r.totalSec * 1000)) * 100) : 0

  return (
    <div className="timer" aria-label="Rest timer">
      <div className="timer-head">
        <span className="label">Rest timer</span>
        {justDone && !running && <span className="hint" role="status">Rest done. Go!</span>}
      </div>

      {running ? (
        <>
          <div className="clock" role="timer" aria-live="off">
            {clock(left, true)}
          </div>
          <div className="rest-bar" aria-hidden="true">
            <i style={{ width: `${pct}%` }} />
          </div>
          <div className="timer-btns">
            <button className="btn" type="button" onClick={() => update(restAdjust(r, -15, Date.now()))}>
              &minus;15s
            </button>
            <button className="btn" type="button" onClick={() => update(restAdjust(r, 15, Date.now()))}>
              +15s
            </button>
            <button className="btn" type="button" onClick={() => update(REST_IDLE)}>
              Skip
            </button>
          </div>
        </>
      ) : (
        <div className="timer-btns">
          {PRESETS.map((s) => (
            <button
              key={s}
              type="button"
              className={`btn${s === suggestSec ? " primary" : ""}`}
              onClick={() => begin(s)}
            >
              {presetLabel(s)}
            </button>
          ))}
          <form
            className="rest-custom"
            onSubmit={(e) => {
              e.preventDefault()
              begin(Math.round(parseFloat(custom)))
              setCustom("")
            }}
          >
            <input
              type="number"
              min="5"
              max="1800"
              step="1"
              inputMode="numeric"
              placeholder="sec"
              aria-label="Custom rest in seconds"
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
            />
            <button className="btn" type="submit" disabled={!custom}>
              Go
            </button>
          </form>
        </div>
      )}
    </div>
  )
}
