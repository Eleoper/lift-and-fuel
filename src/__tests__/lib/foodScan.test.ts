import { describe, it, expect, vi, afterEach } from "vitest"
import { parseScan, scanTotals, scanFood, ScanError } from "../../lib/foodScan"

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

describe("scanFood", () => {
  afterEach(() => vi.unstubAllGlobals())
  const photo = { data: "AAAA", mediaType: "image/jpeg" }
  const ai = { key: "test-key", model: "claude-haiku-5-5" }

  it("needs a key", async () => {
    await expect(scanFood(photo, "", { key: "", model: "x" })).rejects.toBeInstanceOf(ScanError)
  })

  it("sends the photo and reads the tool result", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ content: [{ type: "tool_use", name: "report_food", input: { items: [{ name: "Rice", kcal: 260, protein: 5, carbs: 57, fat: 1, portion: "1 cup", grams: 200, confidence: "medium" }], note: "" } }] }), { status: 200 }),
    )
    vi.stubGlobal("fetch", fetchMock)
    const r = await scanFood(photo, "200 g cooked", ai)
    expect(r.items[0]).toMatchObject({ name: "Rice", kcal: 260 })
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe("https://api.anthropic.com/v1/messages")
    const body = JSON.parse(String(init.body))
    expect(body.model).toBe("claude-haiku-5-5")
    expect(body.tool_choice).toEqual({ type: "tool", name: "report_food" })
    expect(body.messages[0].content[0].type).toBe("image")
    expect(body.messages[0].content[1].text).toMatch(/200 g cooked/)
  })

  it("explains a rejected key", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 401 })))
    await expect(scanFood(photo, "", ai)).rejects.toThrow(/rejected/)
  })
})
