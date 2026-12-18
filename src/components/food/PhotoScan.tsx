import { useRef, useState } from "react"
import { useStore } from "../../store/useStore"
import { useDay, useTargets } from "../../store/derived"
import { fmt, uid, n } from "../../game/helpers"
import { MEALS } from "../../constants"
import { mealForHour } from "../../game/budget"
import { totals } from "../../game/helpers"
import {
  loadAi,
  scanFood,
  scanTotals,
  shrinkPhoto,
  ScanError,
  type ScanItem,
} from "../../lib/foodScan"

const PORTIONS: [number, string][] = [
  [0.5, "½"],
  [0.75, "¾"],
  [1, "As shown"],
  [1.25, "1¼"],
  [1.5, "1½"],
  [2, "2×"],
]

type Stage = "idle" | "ready" | "busy" | "review"

export function PhotoScan() {
  const saveDay = useStore((s) => s.saveDay)
  const setTab = useStore((s) => s.setTab)
  const day = useDay()
  const T = useTargets()

  const camRef = useRef<HTMLInputElement>(null)
  const pickRef = useRef<HTMLInputElement>(null)
  const abortRef = useRef<AbortController | null>(null)

  const [stage, setStage] = useState<Stage>("idle")
  const [photo, setPhoto] = useState<{ data: string; mediaType: "image/jpeg"; url: string } | null>(null)
  const [note, setNote] = useState("")
  const [err, setErr] = useState("")
  const [items, setItems] = useState<ScanItem[]>([])
  const [mult, setMult] = useState<number[]>([])
  const [aiNote, setAiNote] = useState("")
  const [meal, setMeal] = useState(() => mealForHour(new Date().getHours() + new Date().getMinutes() / 60))

  const hasKey = !!loadAi().key

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return
    setErr("")
    try {
      setPhoto(await shrinkPhoto(file))
      setStage("ready")
    } catch {
      setErr("Couldn't open that photo. Try a JPEG or PNG.")
    }
  }

  async function analyze() {
    if (!photo) return
    setErr("")
    setStage("busy")
    const ac = new AbortController()
    abortRef.current = ac
    try {
      const r = await scanFood(photo, note, loadAi(), ac.signal)
      if (!r.items.length) {
        setErr(r.note || "No food found in that photo. Try a clearer, closer shot.")
        setStage("ready")
        return
      }
      setItems(r.items)
      setMult(r.items.map(() => 1))
      setAiNote(r.note)
      setStage("review")
    } catch (e) {
      if ((e as Error).name === "AbortError") {
        setStage("ready")
        return
      }
      setErr(e instanceof ScanError ? e.message : "Something went wrong. Try again.")
      setStage("ready")
    }
  }

  function reset() {
    abortRef.current?.abort()
    setStage("idle")
    setPhoto(null)
    setNote("")
    setErr("")
    setItems([])
    setMult([])
    setAiNote("")
  }

  function edit(i: number, patch: Partial<ScanItem>) {
    setItems((xs) => xs.map((x, j) => (j === i ? { ...x, ...patch } : x)))
  }

  function remove(i: number) {
    setItems((xs) => xs.filter((_, j) => j !== i))
    setMult((ms) => ms.filter((_, j) => j !== i))
  }

  function logAll() {
    if (!items.length) return
    const add = items.map((x, i) => ({
      id: uid(),
      meal,
      name: x.name.trim() || "Food",
      ...(x.portion ? { portion: x.portion } : {}),
      kcal: x.kcal,
      p: x.p,
      c: x.c,
      f: x.f,
      qty: mult[i] ?? 1,
      src: "photo" as const,
    }))
    const tot = scanTotals(items, mult)
    const label = items.length === 1 ? items[0]!.name : `${items.length} items from your photo`
    saveDay(
      { ...day, foods: [...day.foods, ...add] },
      `food:${JSON.stringify({ type: "food", item: { name: label, p: tot.p } })}`,
    )
    reset()
  }

  const tot = scanTotals(items, mult)
  const leftAfter = Math.round(T.kcal - totals(day).kcal - tot.kcal)

  return (
    <div className="box scan">
      <div className="box-h">
        <h2>Snap your food</h2>
        <span className="hint">AI estimates portions and calories</span>
      </div>

      <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={onFile} />
      <input ref={pickRef} type="file" accept="image/*" hidden onChange={onFile} />

      {!hasKey && (
        <div className="bmsg info">
          Photo scan needs a free Google AI Studio API key.{" "}
          <button type="button" className="linkish" onClick={() => setTab("goals")}>
            Add it in Goals
          </button>
          .
        </div>
      )}

      {stage === "idle" && (
        <div className="row">
          <button className="btn primary" type="button" disabled={!hasKey} onClick={() => camRef.current?.click()}>
            Take photo
          </button>
          <button className="btn" type="button" disabled={!hasKey} onClick={() => pickRef.current?.click()}>
            Choose from library
          </button>
        </div>
      )}

      {photo && stage !== "idle" && (
        <img className="scan-photo" src={photo.url} alt="Your meal photo" />
      )}

      {(stage === "ready" || stage === "busy") && (
        <>
          <div className="field">
            <label htmlFor="scan-note">Anything the photo can't show? (optional)</label>
            <input
              id="scan-note"
              value={note}
              maxLength={300}
              placeholder="e.g. cooked in butter, 2 tbsp ranch, 200 g rice"
              onChange={(e) => setNote(e.target.value)}
              disabled={stage === "busy"}
            />
          </div>
          <div className="row">
            <button className="btn primary" type="button" onClick={analyze} disabled={stage === "busy"}>
              {stage === "busy" ? "Estimating…" : "Estimate calories"}
            </button>
            <button className="btn" type="button" onClick={reset}>
              {stage === "busy" ? "Cancel" : "Retake"}
            </button>
          </div>
        </>
      )}

      {err && <div className="bmsg warn" role="alert">{err}</div>}

      {stage === "review" && (
        <>
          <div className="scan-items">
            {items.map((x, i) => {
              const m = mult[i] ?? 1
              return (
                <div className="scan-item" key={i}>
                  <div className="scan-item-h">
                    <input
                      className="scan-name"
                      aria-label="Food name"
                      value={x.name}
                      onChange={(e) => edit(i, { name: e.target.value })}
                    />
                    <button className="x" type="button" aria-label={`Remove ${x.name}`} onClick={() => remove(i)}>
                      &times;
                    </button>
                  </div>
                  <span className="hint">
                    {x.portion || `${fmt(x.grams)} g`}
                    {x.confidence === "low" && <b className="conf-low"> &middot; unsure, check this</b>}
                  </span>
                  <div className="row scan-macros">
                    <div className="field">
                      <label>kcal</label>
                      <input type="number" inputMode="decimal" min="0" value={x.kcal} onChange={(e) => edit(i, { kcal: n(e.target.value) })} />
                    </div>
                    <div className="field">
                      <label>P</label>
                      <input type="number" inputMode="decimal" min="0" value={x.p} onChange={(e) => edit(i, { p: n(e.target.value) })} />
                    </div>
                    <div className="field">
                      <label>C</label>
                      <input type="number" inputMode="decimal" min="0" value={x.c} onChange={(e) => edit(i, { c: n(e.target.value) })} />
                    </div>
                    <div className="field">
                      <label>F</label>
                      <input type="number" inputMode="decimal" min="0" value={x.f} onChange={(e) => edit(i, { f: n(e.target.value) })} />
                    </div>
                  </div>
                  <div className="chips portions" role="group" aria-label="Portion size">
                    {PORTIONS.map(([p, lbl]) => (
                      <button
                        key={p}
                        aria-label={p === 1 ? "Portion as shown" : `${p} times the portion`}
                        type="button"
                        className="chip"
                        aria-pressed={m === p}
                        onClick={() => setMult((ms) => ms.map((v, j) => (j === i ? p : v)))}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>
              )
            })}
          </div>

          <div className="scan-total">
            <b className="num">{fmt(tot.kcal)} kcal</b>
            <span className="num hint">
              {" "}&middot; <span style={{ color: "var(--protein)" }}>P {fmt(tot.p)}</span> &middot;{" "}
              <span style={{ color: "var(--carbs)" }}>C {fmt(tot.c)}</span> &middot;{" "}
              <span style={{ color: "var(--fat)" }}>F {fmt(tot.f)}</span>
            </span>
            <div className="hint">
              {leftAfter >= 0 ? `${fmt(leftAfter)} kcal left after this.` : `This puts you ${fmt(-leftAfter)} kcal over today's goal.`}
            </div>
          </div>

          {aiNote && <p className="hint">{aiNote}</p>}
          <p className="hint">Photo estimates can be off by 20–30%, mostly from oil, sauces and portion depth. Fix any numbers that look wrong before logging.</p>

          <div className="row">
            <div className="field" style={{ flex: "0 1 150px" }}>
              <label>Meal</label>
              <select value={meal} onChange={(e) => setMeal(e.target.value)}>
                {MEALS.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
            <button className="btn primary" type="button" onClick={logAll} disabled={!items.length}>
              Log {items.length === 1 ? "it" : "all"}
            </button>
            <button className="btn" type="button" onClick={reset}>
              Discard
            </button>
          </div>
        </>
      )}
    </div>
  )
}
