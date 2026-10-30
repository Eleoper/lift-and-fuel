import { useEffect, useState } from "react"

/** Returns Date.now(), refreshed every `ms` while `active`, and whenever the app comes back into view. */
export function useTicker(active: boolean, ms = 250): number {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    setNow(Date.now())
    if (!active) return
    const id = window.setInterval(() => setNow(Date.now()), ms)
    const onVis = () => setNow(Date.now())
    document.addEventListener("visibilitychange", onVis)
    return () => {
      window.clearInterval(id)
      document.removeEventListener("visibilitychange", onVis)
    }
  }, [active, ms])

  return now
}

/** Keeps the screen on while `active`, where the browser supports it. */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active) return
    const nav = navigator as Navigator & {
      wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> }
    }
    if (!nav.wakeLock) return
    let lock: { release: () => Promise<void> } | null = null
    let cancelled = false
    const grab = () => {
      if (document.visibilityState !== "visible") return
      nav.wakeLock!.request("screen").then(
        (l) => {
          if (cancelled) void l.release().catch(() => {})
          else lock = l
        },
        () => {},
      )
    }
    grab()
    // The browser drops the lock when the app is hidden; take it back on return.
    document.addEventListener("visibilitychange", grab)
    return () => {
      cancelled = true
      document.removeEventListener("visibilitychange", grab)
      void lock?.release().catch(() => {})
    }
  }, [active])
}

let audio: AudioContext | null = null

/** Call from a tap handler so iOS lets the beep play later. */
export function primeAlert(): void {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AC) return
    audio ??= new AC()
    if (audio.state === "suspended") void audio.resume()
  } catch {
    /* no audio */
  }
}

/** Three short beeps plus a vibration, where supported. */
export function fireAlert(): void {
  try {
    navigator.vibrate?.([200, 100, 200, 100, 300])
  } catch {
    /* no vibration */
  }
  try {
    if (!audio) return
    const t0 = audio.currentTime
    for (let i = 0; i < 3; i++) {
      const osc = audio.createOscillator()
      const gain = audio.createGain()
      osc.type = "square"
      osc.frequency.value = i === 2 ? 1320 : 880
      gain.gain.setValueAtTime(0.0001, t0 + i * 0.25)
      gain.gain.exponentialRampToValueAtTime(0.25, t0 + i * 0.25 + 0.01)
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.25 + 0.18)
      osc.connect(gain).connect(audio.destination)
      osc.start(t0 + i * 0.25)
      osc.stop(t0 + i * 0.25 + 0.2)
    }
  } catch {
    /* no audio */
  }
}
