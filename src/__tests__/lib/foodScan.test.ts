import { describe, it, expect, vi, afterEach } from "vitest"
import { parseScan, scanTotals, scanFood, parseJson, loadAi, AI_KEY, ScanError } from "../../lib/foodScan"

describe("parseScan", () => {
  it("cleans and clamps the AI's items", () => {
    const r = parseScan({
      items: [
        { name: " Chicken breast ", portion: "about 150 g", grams: 150, kcal: 247.6, protein: "46", carbs: 0, fat: 5.4, confidence: "high" },
        { name: "", kcal: 100 },
        { name: "Mystery", kcal: -20, protein: 99999, confidence: "bogus" },
      ],
      note: "Check the oil.",
    })
    expect(r.items).toHaveLength(2)
    expect(r.items[0]).toMatchObject({ name: "Chicken breast", kcal: 248, p: 46, f: 5, confidence: "high" })
    expect(r.items[1]).toMatchObject({ kcal: 0, p: 500, confidence: "medium" })
    expect(r.note).toBe("Check the oil.")
  })
  it("handles junk", () => {
    expect(parseScan(null).items).toEqual([])
    expect(parseScan({ items: "nope" }).items).toEqual([])
  })
})

describe("scanTotals", () => {
  it("applies portion multipliers", () => {
    const items = parseScan({ items: [{ name: "a", kcal: 200, protein: 20 }, { name: "b", kcal: 100, protein: 0 }] }).items
    expect(scanTotals(items, [1.5, 1])).toMatchObject({ kcal: 400, p: 30 })
  })
})

describe("parseJson", () => {
  it("reads plain or fenced JSON", () => {
    expect(parseJson('{"a":1}')).toEqual({ a: 1 })
    expect(parseJson('```json\n{"a":2}\n```')).toEqual({ a: 2 })
    expect(() => parseJson("nope")).toThrow(ScanError)
  })
})

describe("loadAi", () => {
  it("drops an old Anthropic key and model", () => {
    localStorage.setItem(AI_KEY, JSON.stringify({ key: "sk-ant-old", model: "claude-sonnet-5-5" }))
    expect(loadAi()).toEqual({ key: "", model: "gemini-3.5-flash" })
    localStorage.removeItem(AI_KEY)
  })
})

describe("scanFood", () => {
  afterEach(() => vi.unstubAllGlobals())
  const photo = { data: "AAAA", mediaType: "image/jpeg" }
  const ai = { key: "test-key", model: "gemini-3.5-flash" }
  const ok = (json: unknown) =>
    new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(json) }] } }] }), { status: 200 })

  it("needs a key", async () => {
    await expect(scanFood(photo, "", { key: "", model: "x" })).rejects.toBeInstanceOf(ScanError)
  })

  it("sends the photo to Gemini and reads the JSON", async () => {
    const fetchMock = vi.fn(async () =>
      ok({ items: [{ name: "Rice", kcal: 260, protein: 5, carbs: 57, fat: 1, portion: "1 cup", grams: 200, confidence: "medium" }], note: "" }),
    )
    vi.stubGlobal("fetch", fetchMock)
    const r = await scanFood(photo, "200 g cooked", ai)
    expect(r.items[0]).toMatchObject({ name: "Rice", kcal: 260 })
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent")
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("test-key")
    const body = JSON.parse(String(init.body))
    expect(body.generationConfig.responseMimeType).toBe("application/json")
    expect(body.contents[0].parts[0].inlineData.mimeType).toBe("image/jpeg")
    expect(body.contents[0].parts[1].text).toMatch(/200 g cooked/)
  })

  it("explains a rejected key and the free limit", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: { message: "API key not valid. Please pass a valid API key." } }), { status: 400 })))
    await expect(scanFood(photo, "", ai)).rejects.toThrow(/rejected/)
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 429 })))
    await expect(scanFood(photo, "", ai)).rejects.toThrow(/free limit/)
  })
})
