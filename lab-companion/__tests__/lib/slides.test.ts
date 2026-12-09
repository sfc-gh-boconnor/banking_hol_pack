import { describe, expect, it } from "vitest"
import { defaultDeck, fillPlaceholders, validateDeck, visibleSlides } from "@/lib/slides"
import { checkJpegBase64, isJpeg } from "@/lib/photo"

describe("deck", () => {
  it("the default deck is valid and ends with sign-in", () => {
    const r = validateDeck(defaultDeck())
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.deck.slides.at(-1)?.layout).toBe("signin")
  })
  it("includes the facilitator and helper slides after the title", () => {
    expect(defaultDeck().slides.slice(0, 3).map((s) => s.layout)).toEqual(["title", "facilitator", "helpers"])
  })
  it("refuses a deck without sign-in last, a hidden sign-in, and unknown layouts", () => {
    const d = defaultDeck()
    expect(validateDeck({ slides: d.slides.slice(0, -1) }).ok).toBe(false)
    expect(validateDeck({ slides: [...d.slides.slice(0, -1), { ...d.slides.at(-1)!, hidden: true }] }).ok).toBe(false)
    expect(validateDeck({ slides: [{ id: "a", layout: "html" }, d.slides.at(-1)] }).ok).toBe(false)
  })
  it("refuses duplicate ids, bad ids, too many items and items on the wrong layout", () => {
    const sign = defaultDeck().slides.at(-1)!
    expect(validateDeck({ slides: [{ id: "a", layout: "title" }, { id: "a", layout: "title" }, sign] }).ok).toBe(false)
    expect(validateDeck({ slides: [{ id: "A b", layout: "title" }, sign] }).ok).toBe(false)
    expect(validateDeck({ slides: [{ id: "a", layout: "cards", items: Array(5).fill({ title: "x" }) }, sign] }).ok).toBe(false)
    expect(validateDeck({ slides: [{ id: "a", layout: "title", items: [{ title: "x" }] }, sign] }).ok).toBe(false)
  })
  it("drops unknown fields", () => {
    const r = validateDeck({ slides: [{ id: "a", layout: "title", script: "x" }, defaultDeck().slides.at(-1)] })
    expect(r.ok && "script" in r.deck.slides[0]).toBe(false)
  })
  it("hidden slides are skipped", () => {
    const d = defaultDeck()
    d.slides[1].hidden = true
    expect(visibleSlides(d)).toHaveLength(d.slides.length - 1)
  })
  it("fills placeholders and blanks unknown ones", () => {
    expect(fillPlaceholders("Hi {{facilitator.first_name}}, go to {{lab.short_link}} {{nope}}", { facilitatorFirstName: "Ana", shortLink: "tinyurl.com/x" })).toBe("Hi Ana, go to tinyurl.com/x ")
    expect(fillPlaceholders("{{lab.module_count}} modules", { moduleCount: 12 })).toBe("12 modules")
  })
})

describe("photo checks", () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9])
  it("accepts a JPEG within the limit", () => {
    expect(isJpeg(jpeg)).toBe(true)
    expect(checkJpegBase64(jpeg.toString("base64"), 100, "Photo").ok).toBe(true)
  })
  it("rejects PNG, oversize and non-base64", () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0])
    expect(checkJpegBase64(png.toString("base64"), 100, "Photo").ok).toBe(false)
    expect(checkJpegBase64(jpeg.toString("base64"), 4, "Photo").ok).toBe(false)
    expect(checkJpegBase64("not base64!", 100, "Photo").ok).toBe(false)
    expect(checkJpegBase64(undefined, 100, "Photo").ok).toBe(false)
  })
})
