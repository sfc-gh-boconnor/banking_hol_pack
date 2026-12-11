// Bundles the lab content from the repo into content/lab-content.json: modules and steps (core,
// vignettes), catch-up scripts and their Fast-forward details, Check my work checks, pathways,
// use cases and the architecture. Run after editing any README, .sql, check or pathway:
//   npm run sync-content
// The Lab Companion doesn't bundle it: setup/16_content.sql loads it (and the clips in
// media/clips/) into BANKING_HOL.CONTENT, and the app reads it from there.

import { readFileSync, readdirSync, writeFileSync, existsSync, mkdirSync } from "node:fs"
import { join, relative, dirname } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { spawnSync } from "node:child_process"

const APP = dirname(dirname(fileURLToPath(import.meta.url)))
const ROOT = dirname(APP)
const MEDIA = join(ROOT, "media/clips")

const EXPLAINER_IDS = new Set(
  [...readFileSync(join(APP, "components/lab/explainers.tsx"), "utf8").matchAll(/^  "([\w-]+)": \w+,$/gm)].map((m) => m[1]),
)

const ORDER = ["de", "da", "ds", "ib", "ops", "ai", "app", "gov"]
const PERSONA_OF = { de: "Data Engineer", da: "Data Analyst", ops: "Payments Ops", ai: "AI Builder", app: "App Builder", gov: "Governance", ds: "Data Scientist", ib: "Investment Banking" }

// "## Steps" holds one "### Title" block per step. Inside a block:
//   Paste: <where the prompt goes, if not the Cortex Code sidebar>
//   Where: <where in Snowsight to work>     Expect: <what you should see>
//   Check: <check id from lib/checks.ts>    ```prompt ...``` (paste into Cortex Code)
//   ```sql ...``` (a small snippet to run)  any other lines are the step's text.
function parseSteps(lines) {
  const steps = []
  let s = null
  let fence = null
  for (const l of lines) {
    if (fence) {
      if (/^```\s*$/.test(l)) {
        // one prompt and one SQL block per step: a second would silently replace the first
        if (s[fence.kind]) throw new Error(`Step "${s.title}" has more than one ${fence.kind} block: split it into two steps`)
        s[fence.kind] = fence.buf.join("\n").trim(); fence = null
      }
      else fence.buf.push(l)
      continue
    }
    const h = l.match(/^### (.*)$/)
    if (h) { s = { title: h[1].trim(), body: "", where: "", prompt: "", sql: "", expect: "", checkId: "", pasteInto: "" }; steps.push(s); continue }
    if (!s) continue
    const f = l.match(/^```(prompt|sql)\s*$/)
    if (f) { fence = { kind: f[1], buf: [] }; continue }
    // "Media: file.mp4 | caption" attaches a short clip (or a .png/.jpg/.webp image, such as a
    // diagram) from media/clips to the step
    const media = l.match(/^Media: ([\w.-]+\.(?:mp4|png|jpe?g|webp|gif|html))\s*(?:\|\s*(.*))?$/)
    if (media) {
      if (!existsSync(join(MEDIA, media[1]))) throw new Error(`Missing clip media/clips/${media[1]} in step "${s.title}"`)
      s.media = media[1]; s.mediaCaption = (media[2] ?? "").trim(); continue
    }
    // "Explainer: id" embeds an interactive explainer from components/lab/explainers.tsx (one or more per step)
    const explainer = l.match(/^Explainer: ([\w-]+)\s*$/)
    if (explainer) {
      if (!EXPLAINER_IDS.has(explainer[1])) throw new Error(`Unknown explainer "${explainer[1]}" in step "${s.title}"`)
      s.explainers = [...(s.explainers ?? []), explainer[1]]; continue
    }
    const kv = l.match(/^(Where|Expect|Check|Paste): (.*)$/)
    if (kv) { s[{ Where: "where", Expect: "expect", Check: "checkId", Paste: "pasteInto" }[kv[1]]] = kv[2].trim(); continue }
    // Every line keeps its own line: a plain line is its own paragraph, and list items
    // ("- ", "1. ") and table rows ("| ") are rendered as lists and tables
    if (l.trim()) s.body = s.body ? `${s.body}\n${l.trim()}` : l.trim()
  }
  if (fence) throw new Error(`Unclosed code fence in step "${s.title}"`)
  return steps
}

function parseReadme(md) {
  const lines = md.split("\n")
  const [, code, title] = lines[0].match(/^# (\w+): (.*)$/)
  const meta = {}
  for (const l of lines) {
    const m = l.match(/^\| \*\*(.+?)\*\* \| (.*) \|$/)
    if (m) meta[m[1].toLowerCase()] = m[2]
  }
  const sections = {}
  let current = null
  for (const l of lines.slice(1)) {
    const h = l.match(/^## (.*)$/)
    if (h) { current = h[1]; sections[current] = []; continue }
    if (current) sections[current].push(l)
  }
  const list = (name) => (sections[name] ?? [])
    .filter((l) => /^(- |\d+\. )/.test(l))
    .map((l) => l.replace(/^(- |\d+\. )/, "").replace(/^\*"(.*)"\*$/, "$1"))
  const text = (name) => (sections[name] ?? []).filter((l) => l.trim()).join(" ").replace(/^> /, "")
  return {
    code, title,
    persona: meta.persona ?? "",
    minutes: Number((meta.time ?? "").replace(/\D/g, "")) || null,
    prerequisites: meta.prerequisites ?? "",
    // "| **Optional** | why |" marks a module attendees can skip (e.g. a feature not yet approved)
    optional: meta.optional ?? "",
    // "| **Based on** | [guide](https://...) by Author |" credits the quickstart a module was ported from
    basedOn: meta["based on"] ?? "",
    question: text("Business question"),
    build: list("What you'll build"),
    steps: parseSteps(sections.Steps ?? []),
    check: text("Check your work"),
    note: text("In your bank"),
  }
}

const modules = []

for (const [readme, sqlPath] of [["core/C0_README.md", "core/C0_tour_data_estate.sql"], ["core/C1_README.md", "core/C1_explore_iceberg.sql"]]) {
  modules.push({
    ...parseReadme(readFileSync(join(ROOT, readme), "utf8")), kind: "core",
    sqlPath,
    sql: readFileSync(join(ROOT, sqlPath), "utf8"),
  })
}

const vdirs = readdirSync(join(ROOT, "vignettes"))
  .sort((a, b) => ORDER.indexOf(a.match(/^[a-z]+/)[0]) - ORDER.indexOf(b.match(/^[a-z]+/)[0]) || a.localeCompare(b))
for (const d of vdirs) {
  const dir = join(ROOT, "vignettes", d)
  const sqlFile = readdirSync(dir).find((f) => f.endsWith(".sql"))
  const m = parseReadme(readFileSync(join(dir, "README.md"), "utf8"))
  modules.push({
    ...m, kind: "vignette", track: PERSONA_OF[d.match(/^[a-z]+/)[0]],
    sqlPath: relative(ROOT, join(dir, sqlFile)),
    sql: readFileSync(join(dir, sqlFile), "utf8"),
  })
}

const catchups = readdirSync(join(ROOT, "setup/catchup")).filter((f) => f.endsWith(".sql")).sort().map((f) => ({
  name: f.replace(".sql", "").replaceAll("_", " "),
  sqlPath: `setup/catchup/${f}`,
  sql: readFileSync(join(ROOT, "setup/catchup", f), "utf8"),
}))

// Architecture: the lanes come from core/architecture.json and the talking points from the
// "Talking points" list in core/C2_data_product_tour.md (the guide reads the same two)
const arch = JSON.parse(readFileSync(join(ROOT, "core/architecture.json"), "utf8"))
const c2 = readFileSync(join(ROOT, "core/C2_data_product_tour.md"), "utf8")
const pointsBlock = c2.split(/^## Talking points\s*$/m)[1]?.split(/^## /m)[0] ?? ""
const architecture = {
  lanes: arch.lanes,
  governance: arch.governance,
  intro: (c2.split("\n").find((l, i) => i > 0 && l.trim() && !l.startsWith("#") && !l.startsWith("!")) ?? "").trim(),
  points: [...pointsBlock.matchAll(/^\d+\. \*\*(.+?)\.?\*\* (.+)$/gm)].map((m) => ({ title: m[1], body: m[2].trim() })),
}
if (!architecture.points.length) throw new Error("core/C2_data_product_tour.md: no talking points found under ## Talking points")

// Check my work: lib/checks.ts stays the authoring source (it uses TypeScript helpers), evaluated here
const evalChecks = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "--input-type=module", "-e",
  `const m = await import(${JSON.stringify(pathToFileURL(join(APP, "lib/checks.ts")).href)}); process.stdout.write(JSON.stringify({ checks: m.CHECKS, prereqs: m.PREREQS }))`,
], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 })
if (evalChecks.status !== 0) throw new Error(`lib/checks.ts could not be read: ${evalChecks.stderr}`)
const { checks, prereqs } = JSON.parse(evalChecks.stdout)

const pathways = JSON.parse(readFileSync(join(ROOT, "core/pathways.json"), "utf8"))
const useCases = JSON.parse(readFileSync(join(APP, "lib/use-cases.json"), "utf8"))
const catchupMeta = JSON.parse(readFileSync(join(ROOT, "setup/catchup/catchups.json"), "utf8"))
for (const c of catchups) Object.assign(c, { id: c.sqlPath.split("/").pop().replace(".sql", "") }, catchupMeta[c.sqlPath.split("/").pop().replace(".sql", "")] ?? {})

// Everything that names a module, check or catch-up must name a real one: the app can't show anything else
const codes = new Set(modules.map((m) => m.code))
const problems = []
const ids = new Set()
for (const [code, list] of [...Object.entries(checks), ...Object.entries(prereqs)]) {
  if (!codes.has(code)) problems.push(`checks: unknown module ${code}`)
  for (const c of list) {
    if (!c.id || !c.label || !c.sql || !c.hint) problems.push(`checks ${code}: ${c.id ?? "?"} needs id, label, sql and hint`)
    // quoted text can hold anything; outside it, one statement that only reads
    const bare = c.sql.replace(/'(?:[^']|'')*'/g, "''").replace(/\$\$[\s\S]*?\$\$/g, "''")
    if (!/^\s*(SELECT|WITH|SHOW|DESCRIBE|DESC)\b/i.test(bare) || /;\s*\S/.test(bare)) problems.push(`checks ${code}: ${c.id} must be one read-only statement`)
  }
}
for (const list of Object.values(checks)) for (const c of list) ids.add(c.id)
for (const m of modules) for (const s of m.steps) if (s.checkId && !ids.has(s.checkId)) problems.push(`${m.code} step "${s.title}": unknown Check: ${s.checkId}`)
for (const [p, v] of Object.entries(pathways)) for (const c of v.modules) if (!codes.has(c)) problems.push(`pathway ${p}: unknown module ${c}`)
for (const [n, v] of Object.entries(catchupMeta)) {
  if (!catchups.some((c) => c.id === n)) problems.push(`setup/catchup/catchups.json: no script setup/catchup/${n}.sql`)
  for (const c of v.modules ?? []) if (!codes.has(c)) problems.push(`catch-up ${n}: unknown module ${c}`)
}
for (const u of useCases) for (const s of u.steps ?? []) if (!codes.has(s.code)) problems.push(`use case ${u.id}: unknown module ${s.code}`)
if (problems.length) throw new Error(`Content problems:\n  ${problems.join("\n  ")}`)

mkdirSync(join(ROOT, "content"), { recursive: true })
const out = join(ROOT, "content/lab-content.json")
writeFileSync(out, JSON.stringify({ modules, catchups, architecture, pathways, useCases, checks, prereqs }, null, 1))
const nChecks = Object.values(checks).flat().length + Object.values(prereqs).flat().length
console.log(`Wrote ${relative(ROOT, out)}: ${modules.length} modules, ${catchups.length} catch-ups, ${nChecks} checks, ${Object.keys(pathways).length} pathways, ${useCases.length} use cases, ${architecture.points.length} architecture points`)
if (!existsSync(join(ROOT, "vignettes"))) process.exit(1)
