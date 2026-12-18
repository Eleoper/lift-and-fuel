/**
 * AI food photo scan.
 *
 * The photo is shrunk on the phone, then sent straight from the browser to Google's Gemini API
 * with the owner's own API key (free tier from Google AI Studio). The key is kept in this
 * browser's localStorage only (never in the profile or day logs), and photos are not stored.
 */

export const AI_KEY = "liftfuel:ai"

export const SCAN_MODELS = [
  { id: "gemini-3.5-flash", label: "Gemini 3.5 Flash (recommended)" },
  { id: "gemini-3.1-flash-lite", label: "Gemini 3.1 Flash-Lite (faster, higher free limits)" },
  { id: "gemini-flash-latest", label: "Newest Gemini Flash (auto-updates)" },
] as const

export interface AiSettings {
  key: string
  model: string
}

export function loadAi(): AiSettings {
  try {
    const raw = localStorage.getItem(AI_KEY)
    if (raw) {
      const o = JSON.parse(raw) as Partial<AiSettings>
      const known = SCAN_MODELS.some((m) => m.id === o.model)
      // Keys and models from the old Anthropic version don't work with Gemini.
      const key = o.key && !o.key.startsWith("sk-ant-") ? o.key : ""
      return { key, model: known ? o.model! : SCAN_MODELS[0].id }
    }
  } catch {
    /* ignore */
  }
  return { key: "", model: SCAN_MODELS[0].id }
}

export function saveAi(s: AiSettings): void {
  try {
    if (!s.key) localStorage.removeItem(AI_KEY)
    else localStorage.setItem(AI_KEY, JSON.stringify(s))
  } catch {
    /* storage blocked */
  }
}

export type Confidence = "low" | "medium" | "high"

export interface ScanItem {
  name: string
  /** Human-readable portion, e.g. "about 150 g (1 palm)". */
  portion: string
  grams: number
  kcal: number
  p: number
  c: number
  f: number
  confidence: Confidence
}

export interface ScanResult {
  items: ScanItem[]
  note: string
}

export class ScanError extends Error {}

/** Shrinks a photo to at most `max` px on the long side and returns base64 JPEG. */
export async function shrinkPhoto(file: Blob, max = 1280): Promise<{ data: string; mediaType: "image/jpeg"; url: string }> {
  const bmp = await createImageBitmap(file)
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const w = Math.round(bmp.width * scale)
  const h = Math.round(bmp.height * scale)
  const cv = document.createElement("canvas")
  cv.width = w
  cv.height = h
  const ctx = cv.getContext("2d")
  if (!ctx) throw new ScanError("This browser can't read the photo.")
  ctx.drawImage(bmp, 0, 0, w, h)
  bmp.close?.()
  const url = cv.toDataURL("image/jpeg", 0.85)
  return { data: url.slice(url.indexOf(",") + 1), mediaType: "image/jpeg", url }
}

export const SCAN_PROMPT = `You are a careful sports nutritionist estimating a meal from a photo for a calorie tracker.

Identify each distinct food or drink you can see. For each one, estimate the portion using visual cues (plate size is usually 25-27 cm, utensils, hands, packaging, cups) and give calories and macros for that portion, using standard nutrition databases (USDA-style values, cooked weights for cooked food).

Rules:
- Count likely hidden calories you can reasonably infer (cooking oil or butter on fried or glossy food, dressing on salad, sauce) as part of the item or as their own item, and say so in the portion text.
- If the user adds a note, trust it over what you see (for example the exact weight, brand or how it was cooked).
- Round calories to the nearest 5 and macros to whole grams. Keep kcal roughly consistent with 4*protein + 4*carbs + 9*fat.
- Set confidence to "low" when the portion or food is hard to judge.
- If there is no food in the photo, return an empty items list and explain in the note.
Answer only with JSON that matches the response schema.`

/** Gemini response schema (OpenAPI subset). */
export const SCAN_SCHEMA = {
  type: "OBJECT",
  properties: {
    items: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          name: { type: "STRING", description: "Short food name, e.g. 'Grilled chicken breast'" },
          portion: { type: "STRING", description: "Estimated serving in plain words, e.g. 'about 150 g, palm-sized'" },
          grams: { type: "NUMBER", description: "Estimated weight in grams (or ml for drinks)" },
          kcal: { type: "NUMBER" },
          protein: { type: "NUMBER", description: "grams" },
          carbs: { type: "NUMBER", description: "grams" },
          fat: { type: "NUMBER", description: "grams" },
          confidence: { type: "STRING", enum: ["low", "medium", "high"] },
        },
        required: ["name", "portion", "grams", "kcal", "protein", "carbs", "fat", "confidence"],
        propertyOrdering: ["name", "portion", "grams", "kcal", "protein", "carbs", "fat", "confidence"],
      },
    },
    note: { type: "STRING", description: "One short sentence: anything the user should double-check." },
  },
  required: ["items", "note"],
  propertyOrdering: ["items", "note"],
} as const

const num = (v: unknown, cap: number): number => {
  const x = typeof v === "number" ? v : parseFloat(String(v))
  return isFinite(x) ? Math.min(cap, Math.max(0, Math.round(x))) : 0
}

/** Validates the AI's JSON into clean scan items. */
export function parseScan(input: unknown): ScanResult {
  const o = (input ?? {}) as { items?: unknown; note?: unknown }
  const raw = Array.isArray(o.items) ? o.items : []
  const items: ScanItem[] = []
  for (const r of raw) {
    if (!r || typeof r !== "object") continue
    const x = r as Record<string, unknown>
    const name = String(x.name ?? "").trim().slice(0, 80)
    if (!name) continue
    const conf = x.confidence === "low" || x.confidence === "high" ? x.confidence : "medium"
    items.push({
      name,
      portion: String(x.portion ?? "").trim().slice(0, 120),
      grams: num(x.grams, 5000),
      kcal: num(x.kcal, 5000),
      p: num(x.protein, 500),
      c: num(x.carbs, 800),
      f: num(x.fat, 400),
      confidence: conf,
    })
  }
  return { items, note: String(o.note ?? "").trim().slice(0, 300) }
}

export const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models"

/** Sends the photo to Gemini and returns the estimated foods. */
export async function scanFood(
  photo: { data: string; mediaType: string },
  userNote: string,
  ai: AiSettings,
  signal?: AbortSignal,
): Promise<ScanResult> {
  if (!ai.key) throw new ScanError("Add your Google AI Studio API key under Goals → AI food scan first.")
  const text = userNote.trim()
    ? `Estimate this meal. My note: ${userNote.trim().slice(0, 300)}`
    : "Estimate this meal."
  let res: Response
  try {
    res = await fetch(`${GEMINI_URL}/${encodeURIComponent(ai.model)}:generateContent`, {
      method: "POST",
      signal,
      headers: { "content-type": "application/json", "x-goog-api-key": ai.key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SCAN_PROMPT }] },
        contents: [
          {
            role: "user",
            parts: [{ inlineData: { mimeType: photo.mediaType, data: photo.data } }, { text }],
          },
        ],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: SCAN_SCHEMA,
          temperature: 0.2,
        },
      }),
    })
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e
    throw new ScanError("Couldn't reach the AI. Check your connection and try again.")
  }

  if (!res.ok) {
    let msg = ""
    try {
      msg = ((await res.json()) as { error?: { message?: string } }).error?.message ?? ""
    } catch {
      /* no body */
    }
    if (/api key not valid|API_KEY_INVALID/i.test(msg) || res.status === 401 || res.status === 403)
      throw new ScanError("Your Google API key was rejected. Check it under Goals → AI food scan.")
    if (res.status === 429)
      throw new ScanError("You've hit Gemini's free limit for now. Wait a minute (or until tomorrow for the daily cap), or switch to Flash-Lite in Goals.")
    if (res.status === 404)
      throw new ScanError("That Gemini model isn't available to your key. Pick another model under Goals → AI food scan.")
    if (res.status >= 500)
      throw new ScanError("Gemini is busy right now. Try again in a moment.")
    throw new ScanError(`The AI couldn't read this photo (${res.status}). ${msg}`.trim())
  }

  const body = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[]
    promptFeedback?: { blockReason?: string }
  }
  if (body.promptFeedback?.blockReason) throw new ScanError("Gemini declined to read this photo. Try another one.")
  const out = (body.candidates?.[0]?.content?.parts ?? [])
    .filter((p) => !p.thought && p.text)
    .map((p) => p.text)
    .join("")
  if (!out) throw new ScanError("The AI didn't return an estimate. Try another photo.")
  return parseScan(parseJson(out))
}

/** Parses JSON, tolerating code fences or stray text around it. */
export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    const a = text.indexOf("{")
    const b = text.lastIndexOf("}")
    if (a >= 0 && b > a) {
      try {
        return JSON.parse(text.slice(a, b + 1))
      } catch {
        /* fall through */
      }
    }
    throw new ScanError("The AI's answer was garbled. Try again.")
  }
}

/** Totals for scan items, each multiplied by its portion factor. */
export function scanTotals(items: ScanItem[], mult: number[]) {
  return items.reduce(
    (a, x, i) => {
      const m = mult[i] ?? 1
      return { kcal: a.kcal + x.kcal * m, p: a.p + x.p * m, c: a.c + x.c * m, f: a.f + x.f * m }
    },
    { kcal: 0, p: 0, c: 0, f: 0 },
  )
}
