#!/usr/bin/env node
// Checks a slide deck file with the app's own rules (lib/slides.ts validation, lib/slide-layout.ts brand and layout lint).
//
//   node --experimental-strip-types lab-companion/scripts/slides-check.mjs deck.json [--data data.json]
//
// deck.json is { "slides": [...] }. --data is the optional { pathways, useCases, people } the export writes, so the
// page count matches what the room sees. Prints one JSON object and exits 1 when the deck wouldn't be accepted or breaks a
// rule. Used by setup/tools/slides_sync.py and the hol-slides skill.
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import path from "node:path"

const here = path.dirname(fileURLToPath(import.meta.url))
const { validateDeck, defaultDeck } = await import(path.join(here, "../lib/slides.ts"))
const { lintDeck, paginate } = await import(path.join(here, "../lib/slide-layout.ts"))

const args = process.argv.slice(2)
if (args.includes("--default")) {
  console.log(JSON.stringify(defaultDeck(), null, 2))
  process.exit(0)
}
const dataFile = args.includes("--data") ? args[args.indexOf("--data") + 1] : null
const file = args.find((a) => !a.startsWith("--") && a !== dataFile)
if (!file) {
  console.error("usage: slides-check.mjs deck.json [--data data.json] | --default")
  process.exit(2)
}
const data = { pathways: [], useCases: [], people: [], ...(dataFile ? JSON.parse(readFileSync(dataFile, "utf8")) : {}) }

let input
try {
  input = JSON.parse(readFileSync(file, "utf8"))
} catch (e) {
  console.log(JSON.stringify({ ok: false, errors: [`Not valid JSON: ${e.message}`], lint: [], pages: 0 }))
  process.exit(1)
}
const v = validateDeck(input)
if (!v.ok) {
  console.log(JSON.stringify({ ok: false, errors: [v.error], lint: [], pages: 0 }))
  process.exit(1)
}
const lint = lintDeck(v.deck.slides)
const pages = paginate(v.deck.slides.filter((s) => !s.hidden), data)
const continued = pages.filter((p) => p.part && p.part.of > 1 && p.part.n === 1).map((p) => `${p.sourceId} (${p.part.of} pages)`)
const ok = lint.length === 0
console.log(JSON.stringify({ ok, errors: [], lint, slides: v.deck.slides.length, pages: pages.length, continued, deck: v.deck }, null, 2))
process.exit(ok ? 0 : 1)
