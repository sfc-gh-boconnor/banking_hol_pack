import { describe, expect, it } from "vitest"
import { defaultDeck, fillPlaceholders, validateDeck, visibleSlides } from "@/lib/slides"
import { checkJpegBase64, checkPng, isJpeg } from "@/lib/photo"
import { defaultPosterText, parsePosterReply, posterPrompt, POSTER_LIMITS, POSTER_THEMES, type PosterPerson } from "@/lib/team-poster-text"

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

import { LIMITS, TYPE, detailLines, isAgendaLabel, lintDeck, paginate, paginateSlide, shortBlurb, titleSize, wrapLines } from "@/lib/slide-layout"

const layoutData = {
  pathways: Array.from({ length: 7 }, (_, k) => ({ name: `Pathway ${k}`, blurb: "A role based route through the lab with several modules to build and check." })),
  useCases: Array.from({ length: 8 }, (_, k) => ({ title: `Use case number ${k} for a bank`, business: "Payments" })),
  people: [{ role: "FACILITATOR" }, { role: "HELPER" }, { role: "HELPER" }],
}

describe("projector type scale", () => {
  it("never goes below 24 px for any text", () => {
    for (const [k, v] of Object.entries(TYPE)) {
      if (k === "kicker") continue
      const sizes = Array.isArray(v) ? v : [v]
      for (const px of sizes) expect(px, k).toBeGreaterThanOrEqual(24)
    }
    expect(TYPE.kicker).toBeGreaterThanOrEqual(24)
    expect(TYPE.body).toBeGreaterThanOrEqual(28)
  })
})

describe("layout rules", () => {
  it("the built-in deck follows the brand and layout rules", () => {
    expect(lintDeck(defaultDeck().slides)).toEqual([])
  })
  it("the built-in deck fits: every page stays on one slide or continues", () => {
    const pages = paginate(defaultDeck().slides, layoutData)
    expect(pages.length).toBeGreaterThanOrEqual(defaultDeck().slides.length)
    expect(pages.at(-1)?.layout).toBe("signin")
  })
  it("a long agenda continues on a second slide with the same title and nothing is lost", () => {
    const items = Array.from({ length: 8 }, (_, k) => ({ title: `Session number ${k + 1} with a fairly long title`, body: `${9 + k}:00` }))
    const pages = paginateSlide({ id: "agenda", layout: "agenda", kicker: "Today", title: "Agenda", items }, layoutData)
    expect(pages.length).toBeGreaterThan(1)
    expect(pages.flatMap((p) => p.items ?? [])).toHaveLength(8)
    expect(new Set(pages.map((p) => p.title))).toEqual(new Set(["Agenda"]))
    expect(pages.map((p) => p.part?.n)).toEqual(pages.map((_, k) => k + 1))
    expect(new Set(pages.map((p) => p.id)).size).toBe(pages.length)
  })
  it("a short list stays on one slide", () => {
    const pages = paginateSlide({ id: "b", layout: "bullets", title: "Short", items: [{ title: "One", body: "Detail" }, { title: "Two", body: "Detail" }] }, layoutData)
    expect(pages).toHaveLength(1)
    expect(pages[0].part).toBeUndefined()
  })
  it("many pathways continue instead of clipping", () => {
    const many = { ...layoutData, pathways: Array.from({ length: 24 }, (_, k) => ({ name: `Pathway ${k}`, blurb: "A role based route through the lab. With more detail that goes on." })) }
    const pages = paginateSlide({ id: "p", layout: "pathways", title: "Pick" }, many)
    expect(pages.length).toBeGreaterThan(1)
    expect(pages.reduce((n, p) => n + ((p.part?.to ?? 0) - (p.part?.from ?? 0)), 0)).toBe(24)
  })
  it("turns a sentence run into bullets, titles stay separate", () => {
    expect(detailLines("Raise your hand. A helper comes over. Check the step")).toEqual(["Raise your hand", "A helper comes over", "Check the step"])
    expect(detailLines("- One\n- Two")).toEqual(["One", "Two"])
  })
  it("shrinks long titles to fit two lines, and no smaller than 52", () => {
    expect(titleSize("Short")).toBe(64)
    expect(titleSize("A much longer headline that needs more room to fit")).toBeGreaterThanOrEqual(52)
    expect(wrapLines("word ".repeat(60), 28, 1380)).toBeGreaterThan(1)
  })
  it("lint rejects emoji, long titles, long bullets and too many bullets", () => {
    const sign = defaultDeck().slides.at(-1)!
    const bad = lintDeck([
      { id: "a", layout: "cards", title: "A very long headline that goes on and on and on and on and on and on and on and on", items: [{ title: "Fine \u{1F600}", body: "x".repeat(LIMITS.detail + 10) }] },
      { id: "b", layout: "bullets", title: "Ok", items: [{ title: "T", body: "One\nTwo\nThree\nFour\nFive" }] },
      sign,
    ])
    expect(bad.join(" ")).toMatch(/emoji/)
    expect(bad.join(" ")).toMatch(/title is/)
    expect(bad.join(" ")).toMatch(/longer than/)
    expect(bad.join(" ")).toMatch(/bullets/)
  })
  it("shortens a long pathway blurb to its first sentence", () => {
    expect(shortBlurb("First sentence here. Second sentence follows.")).toBe("First sentence here")
    expect(shortBlurb("word ".repeat(60)).length).toBeLessThanOrEqual(90)
  })
  it("an agenda row with a long description is measured as detail, so it continues instead of overflowing", () => {
    expect(isAgendaLabel("9:30")).toBe(true)
    expect(isAgendaLabel("Ingest and model raw payments and client data into trusted data products.")).toBe(false)
    const items = Array.from({ length: 4 }, (_, k) => ({ title: `Session ${k + 1}`, body: "Ingest and model raw payments and client data into trusted data products. Then check it." }))
    const pages = paginateSlide({ id: "agenda", layout: "agenda", kicker: "Today", title: "What we will cover", items }, layoutData)
    expect(pages.length).toBeGreaterThan(1)
    expect(pages.flatMap((p) => p.items ?? [])).toHaveLength(4)
  })
  it("keeps dots inside words: Next.js, 3.5 and e.g. don't start a new sentence", () => {
    expect(detailLines("Deploy apps (Streamlit and Next.js on App Runtime). Then share them")).toEqual(["Deploy apps (Streamlit and Next.js on App Runtime)", "Then share them"])
    expect(shortBlurb("Build with Next.js on Snowflake. Second.")).toBe("Build with Next.js on Snowflake")
    expect(detailLines("Use model 3.5 for e.g. summaries")).toEqual(["Use model 3.5 for e.g. summaries"])
  })
})

describe("picture slides", () => {
  const sign = defaultDeck().slides.at(-1)!
  it("accepts a picture slide with an image id, and drops an image from any other layout", () => {
    const ok = validateDeck({ slides: [{ id: "poster", layout: "picture", media: "1b4e28ba-2fa1-11d2-883f-0016d3cca427" }, sign] })
    expect(ok.ok).toBe(true)
    if (ok.ok) expect(ok.deck.slides[0].media).toBe("1b4e28ba-2fa1-11d2-883f-0016d3cca427")
    expect(validateDeck({ slides: [{ id: "a", layout: "title", media: "1b4e28ba-2fa1-11d2-883f-0016d3cca427" }, sign] }).ok).toBe(false)
  })
  it("a video slide works the same way: needs a media id, is one page, and keeps it", () => {
    const id = "1b4e28ba-2fa1-11d2-883f-0016d3cca427"
    const ok = validateDeck({ slides: [{ id: "clip", layout: "video", title: "Welcome", media: id }, sign] })
    expect(ok.ok).toBe(true)
    if (ok.ok) expect(ok.deck.slides[0].media).toBe(id)
    expect(validateDeck({ slides: [{ id: "clip", layout: "video" }, sign] }).ok).toBe(false)
    expect(lintDeck([{ id: "clip", layout: "video", media: id }, sign])).toEqual([])
    expect(paginate([{ id: "clip", layout: "video", media: id }, sign], layoutData)).toHaveLength(2)
  })
  it("refuses a picture slide without a usable image id", () => {
    expect(validateDeck({ slides: [{ id: "poster", layout: "picture" }, sign] }).ok).toBe(false)
    expect(validateDeck({ slides: [{ id: "poster", layout: "picture", media: "../../etc/passwd" }, sign] }).ok).toBe(false)
    expect(validateDeck({ slides: [{ id: "poster", layout: "picture", media: "x" }, sign] }).ok).toBe(false)
  })
  it("a picture slide is one page and passes the lint", () => {
    const slides = [{ id: "poster", layout: "picture" as const, media: "1b4e28ba-2fa1-11d2-883f-0016d3cca427" }, sign]
    expect(lintDeck(slides)).toEqual([])
    expect(paginate(slides, layoutData)).toHaveLength(2)
  })
  it("checks that a picture is a PNG within the limit", () => {
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200)])
    expect(checkPng(png.toString("base64"))).toBeNull()
    expect(checkPng(Buffer.from("not a png at all, not at all, not at all, not at all, not at all, not at all, not at all, not at all").toString("base64"))).toMatch(/PNG/)
    expect(checkPng(Buffer.concat([png, Buffer.alloc(3 * 1024 * 1024)]).toString("base64"))).toMatch(/MB/)
    expect(checkPng(undefined)).toMatch(/base64/)
  })
})

describe("team poster text", () => {
  const people: PosterPerson[] = [
    { userName: "A", name: "Ada Lovelace", jobTitle: "Principal Solution Engineer", role: "FACILITATOR" },
    { userName: "B", name: "Alan Turing", jobTitle: null, role: "HELPER" },
  ]
  it("every theme has fixed text that fits and follows the brand rules", () => {
    for (const t of POSTER_THEMES) {
      const x = defaultPosterText(t, people)
      expect(x.lines).toHaveLength(2)
      expect(x.titleTop.length).toBeLessThanOrEqual(POSTER_LIMITS.title)
      expect(x.titleMain.length).toBeLessThanOrEqual(POSTER_LIMITS.title)
      expect(x.subtitle.length).toBeLessThanOrEqual(POSTER_LIMITS.subtitle)
      expect(x.footer.length).toBeLessThanOrEqual(POSTER_LIMITS.footer)
      for (const l of x.lines) { expect(l.role.length).toBeLessThanOrEqual(POSTER_LIMITS.role); expect(l.quip.length).toBeLessThanOrEqual(POSTER_LIMITS.quip) }
    }
  })
  it("the prompt carries names, titles and roles, and asks for kind jokes", () => {
    const p = posterPrompt("heist", people)
    expect(p).toContain("Ada Lovelace (facilitator, Principal Solution Engineer)")
    expect(p).toContain("Alan Turing (helper)")
    expect(p).toMatch(/never joke about anyone's appearance, age, family/)
  })
  it("uses the model's lines, capitalises roles and titles, and caps lengths", () => {
    const reply = JSON.stringify({ titleTop: "the big", titleMain: "payments caper", subtitle: "A subtitle.", footer: "Footer", lines: [{ role: "the boss", quip: "Knows where every table is" }, { role: "x".repeat(60), quip: "y".repeat(200) }] })
    const x = parsePosterReply("```json\n" + reply + "\n```", "movie", people)
    expect(x.titleTop).toBe("THE BIG")
    expect(x.lines[0]).toEqual({ role: "THE BOSS", quip: "Knows where every table is" })
    expect(x.lines[1].role.length).toBeLessThanOrEqual(POSTER_LIMITS.role)
    expect(x.lines[1].quip.length).toBeLessThanOrEqual(POSTER_LIMITS.quip)
  })
  it("falls back to the fixed text for emoji, missing lines and unreadable replies", () => {
    const fixed = defaultPosterText("quiz", people)
    expect(parsePosterReply("not json", "quiz", people)).toEqual(fixed)
    const x = parsePosterReply(JSON.stringify({ lines: [{ role: "THE HOST \u{1F600}", quip: "Great!" }] }), "quiz", people)
    expect(x.lines[0].role).toBe(fixed.lines[0].role)
    expect(x.lines[0].quip).toBe("Great")
    expect(x.lines[1]).toEqual(fixed.lines[1])
  })
})
