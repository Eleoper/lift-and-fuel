/**
 * AI food photo scan.
 *
 * The photo is shrunk on the phone, then sent straight from the browser to the Anthropic API with
 * the owner's own API key. The key is kept in this browser's localStorage only (never in the
 * profile or day logs), and photos are not stored.
 */

export const AI_KEY = "liftfuel:ai"

export const SCAN_MODELS = [
  { id: "claude-sonnet-5-5", label: "Sonnet 5.5 (more accurate)" },
  { id: "claude-haiku-5-5", label: "Haiku 5.5 (faster, cheaper)" },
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
      return { key: o.key ?? "", model: o.model || SCAN_MODELS[0].id }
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
Always answer by calling the report_food tool.`

const TOOL = {
  name: "report_food",
  description: "Report the foods seen in the photo with estimated portions, calories and macros.",
  input_schema: {
    type: "object",
    properties: {
      items: {
        type: "array",
        items: {
          type: "object",
          properties: {
            name: { type: "string", description: "Short food name, e.g. 'Grilled chicken breast'" },
            portion: { type: "string", description: "Estimated serving in plain words, e.g. 'about 150 g, palm-sized'" },
            grams: { type: "number", description: "Estimated weight in grams (or ml for drinks)" },
            kcal: { type: "number" },
            protein: { type: "number", description: "grams" },
            carbs: { type: "number", description: "grams" },
            fat: { type: "number", description: "grams" },
            confidence: { type: "string", enum: ["low", "medium", "high"] },
          },
          required: ["name", "portion", "grams", "kcal", "protein", "carbs", "fat", "confidence"],
        },
      },
      note: { type: "string", description: "One short sentence: anything the user should double-check." },
    },
    required: ["items", "note"],
  },
} as const

const num = (v: unknown, cap: number): number => {
  const x = typeof v === "number" ? v : parseFloat(String(v))
  return isFinite(x) ? Math.min(cap, Math.max(0, Math.round(x))) : 0
}

/** Validates the tool input from the API into clean scan items. */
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

/** Sends the photo to Claude and returns the estimated foods. */
export async function scanFood(
  photo: { data: string; mediaType: string },
  userNote: string,
  ai: AiSettings,
  signal?: AbortSignal,
): Promise<ScanResult> {
  if (!ai.key) throw new ScanError("Add your Anthropic API key under Goals → AI food scan first.")
  const text = userNote.trim()
    ? `Estimate this meal. My note: ${userNote.trim().slice(0, 300)}`
    : "Estimate this meal."
  let res: Response
  try {
    res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      signal,
      headers: {
        "content-type": "application/json",
        "x-api-key": ai.key,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true",
      },
      body: JSON.stringify({
        model: ai.model,
        max_tokens: 1500,
        system: SCAN_PROMPT,
        tools: [TOOL],
        tool_choice: { type: "tool", name: TOOL.name },
        messages: [
          {
            role: "user",
            content: [
              { type: "image", source: { type: "base64", media_type: photo.mediaType, data: photo.data } },
              { type: "text", text },
            ],
          },
        ],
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
    if (res.status === 401) throw new ScanError("Your API key was rejected. Check it under Goals → AI food scan.")
    if (res.status === 429) throw new ScanError("Too many scans at once, or your API credit has run out. Wait a minute and try again.")
    if (res.status === 400 && /credit/i.test(msg)) throw new ScanError("Your Anthropic account is out of API credit.")
    throw new ScanError(`The AI couldn't read this photo (${res.status}). ${msg}`.trim())
  }

  const body = (await res.json()) as { content?: { type: string; name?: string; input?: unknown }[] }
  const use = body.content?.find((b) => b.type === "tool_use" && b.name === TOOL.name)
  if (!use) throw new ScanError("The AI didn't return an estimate. Try another photo.")
  return parseScan(use.input)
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
