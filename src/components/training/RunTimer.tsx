import { useState } from "react"
import {
  clock,
  lapSplits,
  loadTimers,
  runElapsed,
  runFinish,
  runLap,
  runPause,
  runStart,
  runStatus,
  saveTimers,
  RUN_IDLE,
  type RunClock,
} from "../../lib/timer"
import { useTicker, useWakeLock } from "../../hooks/useTicker"

export interface TimedRun {
  /** Moving time in ms (pauses excluded). */
  ms: number
  /** ISO timestamps of the first Start tap and the Finish tap. */
  start: string
  end: string
  /** Lap splits in whole seconds. */
  laps: number[]
}

interface Props {
  /** Called when Finish is tapped, so the log form can fill in the time. */
  onFinish: (t: TimedRun) => void
}

export function RunTimer({ onFinish }: Props) {
  const [c, setC] = useState<RunClock>(() => loadTimers().run)
  const status = runStatus(c)
  const now = useTicker(status === "running")
  useWakeLock(status === "running")

  function update(next: RunClock) {
    setC(next)
    saveTimers({ run: next })
  }

  function finish() {
    const done = runFinish(c, Date.now())
    update(RUN_IDLE)
    onFinish({
      ms: done.accMs,
      start: new Date(done.firstStart!).toISOString(),
      end: new Date(done.endedAt!).toISOString(),
      laps: lapSplits(done).map((ms) => Math.round(ms / 1000)),
    })
  }

  const elapsed = runElapsed(c, now)
  const splits = lapSplits(c)
  const sinceLap = elapsed - (c.laps[c.laps.length - 1] ?? 0)

  return (
    <div className="timer" aria-label="Run timer">
      <div className="timer-head">
        <span className="label">Run timer</span>
        {status === "paused" && <span className="hint">Paused</span>}
      </div>

      <div className="clock" role="timer" aria-live="off">
        {clock(elapsed)}
      </div>
      {c.laps.length > 0 && (
        <div className="hint num">Lap {c.laps.length + 1}: {clock(sinceLap)}</div>
      )}

      <div className="timer-btns">
        {status === "idle" && (
          <button className="btn primary" type="button" onClick={() => update(runStart(c, Date.now()))}>
            Start run
          </button>
        )}
        {status === "running" && (
          <>
            <button className="btn" type="button" onClick={() => update(runPause(c, Date.now()))}>
              Pause
            </button>
            <button className="btn" type="button" onClick={() => update(runLap(c, Date.now()))}>
              Lap
            </button>
          </>
        )}
        {status === "paused" && (
          <>
            <button className="btn primary" type="button" onClick={() => update(runStart(c, Date.now()))}>
              Resume
            </button>
            <button className="btn" type="button" onClick={() => update(RUN_IDLE)}>
              Reset
            </button>
          </>
        )}
        {(status === "running" || status === "paused") && (
          <button className="btn primary" type="button" onClick={finish}>
            Finish
          </button>
        )}
      </div>

      {splits.length > 0 && (
        <ol className="laps">
          {splits.map((ms, i) => (
            <li key={i}>
              <span>Lap {i + 1}</span>
              <span className="num">{clock(ms)}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
