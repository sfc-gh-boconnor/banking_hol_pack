// Rewrite lab SQL for one attendee in a multi-user lab, with the Lab Companion's own rules
// (lab-companion/lib/lab-scope.ts), so the end-to-end test runs exactly what that attendee would.
//   node --experimental-strip-types setup/tools/scope_for_user.ts <USER> < in.sql > out.sql
//   node --experimental-strip-types setup/tools/scope_for_user.ts <USER> --checks > checks.json
// --checks exports every module's checks from content/lab-content.json, scoped the same way, in the
// shape setup/tools/e2e_checks.py reads. Shared modules (DE3) keep the BANKING_HOL names, as in the app.
// --pool NOTEBOOK_POOL_2: the attendee's notebook pool (LAB.ATTENDEES.NOTEBOOK_POOL), for attendees past the first 100.
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { namespaceFor, scopeText, SHARED_MODULES, SHARED_NAMESPACE } from "../../lab-companion/lib/lab-scope.ts"

const argv = process.argv.slice(2)
const poolAt = argv.indexOf("--pool")
const pool = poolAt >= 0 ? argv.splice(poolAt, 2)[1] : undefined
const [user, mode, moduleArg] = argv
if (!user) {
  console.error("Usage: scope_for_user.ts <USER> [--checks | --module <CODE>] [--pool <POOL>] < in.sql")
  process.exit(1)
}
const ns = { ...namespaceFor(user), notebookPool: pool }

if (mode === "--checks") {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..")
  const content = JSON.parse(fs.readFileSync(path.join(root, "content/lab-content.json"), "utf8"))
  const out = Object.entries(content.checks as Record<string, any[]>).flatMap(([module, checks]) =>
    checks.map((c) => ({
      module,
      id: c.id,
      sql: scopeText(c.sql, SHARED_MODULES[module] ? SHARED_NAMESPACE : ns),
      byUser: !!c.byUser,
      asCaller: !!c.asCaller,
    })),
  )
  process.stdout.write(JSON.stringify(out, null, 1))
} else {
  const module = mode === "--module" ? (moduleArg ?? "").toUpperCase() : ""
  const sql = fs.readFileSync(0, "utf8")
  process.stdout.write(scopeText(sql, SHARED_MODULES[module] ? SHARED_NAMESPACE : ns))
}
