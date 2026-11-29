"use client"

import { useState, type ReactNode } from "react"
import { Lightbulb, Code2 } from "lucide-react"

// Interactive explainers shown inside a step ("Explainer: <id>" in a README).
// They use small made-up examples, so attendees see how a calculation works
// before running it on the real data. Nothing here queries Snowflake.

const gbp = (n: number, dp = 0) =>
  (n < 0 ? "-£" : "£") + Math.abs(n).toLocaleString("en-GB", { minimumFractionDigits: dp, maximumFractionDigits: dp })
const pct = (n: number, dp = 0) => `${n > 0 ? "+" : ""}${n.toFixed(dp)}%`
const cls = (...c: (string | false | undefined)[]) => c.filter(Boolean).join(" ")

function Panel({ title, lead, exec, sql, children }: { title: string; lead: string; exec: string; sql?: string; children: ReactNode }) {
  const [showSql, setShowSql] = useState(false)
  return (
    <section className="max-w-3xl space-y-3 rounded-lg border border-primary/30 bg-primary/[0.03] p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wide text-primary">How it works: {title}</div>
          <p className="mt-1 text-sm">{lead}</p>
        </div>
        {sql && (
          <button type="button" onClick={() => setShowSql((v) => !v)}
            className="flex shrink-0 items-center gap-1 rounded-md border bg-background px-2 py-1 text-xs hover:bg-muted">
            <Code2 className="h-3 w-3" />{showSql ? "Hide SQL" : "Show SQL"}
          </button>
        )}
      </div>
      {children}
      {showSql && sql && <pre className="overflow-x-auto rounded-md bg-muted p-3 text-xs leading-relaxed">{sql}</pre>}
      <div className="flex gap-2 rounded-md border bg-background p-3 text-sm">
        <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <div><span className="font-semibold">Say it to an executive: </span>{exec}</div>
      </div>
      <p className="text-[11px] text-muted-foreground">Made-up numbers to show how the calculation works. Your real results come from the SQL in this step.</p>
    </section>
  )
}

function Seg<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex flex-wrap gap-1 rounded-md border bg-background p-0.5">
      {options.map(([k, l]) => (
        <button key={k} type="button" onClick={() => onChange(k)}
          className={cls("rounded px-2 py-1 text-xs", value === k ? "bg-primary text-primary-foreground" : "hover:bg-muted")}>{l}</button>
      ))}
    </div>
  )
}

function Slider({ label, value, min, max, step = 1, onChange, fmt }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; fmt: (v: number) => string }) {
  return (
    <label className="block text-xs">
      <span className="flex justify-between"><span>{label}</span><span className="font-semibold">{fmt(value)}</span></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-[hsl(var(--primary))]" />
    </label>
  )
}

function Table({ head, rows, highlight }: { head: string[]; rows: ReactNode[][]; highlight?: number }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse bg-background text-xs">
        <thead><tr>{head.map((h, i) => <th key={i} className={cls("border-b px-2 py-1.5 text-left font-semibold", i === highlight && "bg-primary/10")}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, ri) => (
          <tr key={ri} className="border-b last:border-0">
            {r.map((c, ci) => <td key={ci} className={cls("px-2 py-1.5", ci === highlight && "bg-primary/10 font-semibold")}>{c}</td>)}
          </tr>
        ))}</tbody>
      </table>
    </div>
  )
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "good" | "bad" }) {
  return (
    <div className={cls("rounded-md border bg-background px-3 py-2", tone === "good" && "border-green-600/50", tone === "bad" && "border-red-600/50")}>
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div className={cls("text-lg font-semibold", tone === "good" && "text-green-700 dark:text-green-400", tone === "bad" && "text-red-700 dark:text-red-400")}>{value}</div>
    </div>
  )
}

// ---------------------------------------------------------------- DA6: level of detail

type Cust = { id: string; city: string; branch: string; months: number[] }
const LOD: Cust[] = [
  { id: "C1", city: "Leeds", branch: "Horsforth", months: [20, 20, 20] },
  { id: "C2", city: "Leeds", branch: "Horsforth", months: [10, 10, 10] },
  { id: "C3", city: "Leeds", branch: "City Centre", months: [5, 5, 5] },
  { id: "C4", city: "Leeds", branch: "City Centre", months: [5, 0, 10] },
  { id: "C5", city: "London", branch: "Canary Wharf", months: [30, 30, 30] },
  { id: "C6", city: "London", branch: "Canary Wharf", months: [20, 20, 20] },
  { id: "C7", city: "London", branch: "Croydon", months: [10, 10, 10] },
]
const total = (c: Cust) => c.months.reduce((a, b) => a + b, 0)
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
function groupBy(cs: Cust[], key: (c: Cust) => string) {
  const m = new Map<string, Cust[]>()
  for (const c of cs) m.set(key(c), [...(m.get(key(c)) ?? []), c])
  return [...m.entries()]
}
const ppc = (cs: Cust[]) => sum(cs.map(total)) / cs.length

function DataGrid({ cs = LOD, mark }: { cs?: Cust[]; mark?: (c: Cust) => string | undefined }) {
  return (
    <Table head={["Customer", "City", "Branch", "Month 1", "Month 2", "Month 3", "Total"]}
      rows={cs.map((c) => [<span key="i" className={cls("rounded px-1", mark?.(c))}>{c.id}</span>, c.city, c.branch, ...c.months.map((m) => gbp(m)), gbp(total(c))])} />
  )
}

function LodGrain() {
  const [by, setBy] = useState<"none" | "city" | "branch">("none")
  const groups = by === "none" ? [["All customers", LOD] as const] : groupBy(LOD, (c) => (by === "city" ? c.city : `${c.city}: ${c.branch}`))
  return (
    <Panel title="a normal metric" lead="A normal metric is worked out at whatever grain the question groups by. Change the grouping and every number is recalculated from the rows in each group."
      exec="Profit per customer is £43 across the bank, but it depends how you cut it: London customers are worth twice Leeds customers."
      sql={`SELECT * FROM SEMANTIC_VIEW(SV_CUSTOMER_VALUE\n    DIMENSIONS cust.city          -- change the grain here\n    METRICS cust.customers, cust.total_profit, cust.profit_per_customer);`}>
      <DataGrid />
      <div className="flex items-center gap-2 text-xs">Group by <Seg value={by} onChange={setBy} options={[["none", "Nothing"], ["city", "City"], ["branch", "Branch"]]} /></div>
      <Table head={["Group", "Customers", "Profit", "Profit per customer"]}
        rows={groups.map(([g, cs]) => [g, cs.length, gbp(sum(cs.map(total))), gbp(ppc([...cs]), 2)])} highlight={3} />
    </Panel>
  )
}

function LodInclude() {
  const [step, setStep] = useState(0)
  const rows = LOD.flatMap((c) => c.months)
  return (
    <Panel title="INCLUDE" lead="Average profit per customer sounds simple, but the monthly table has one row per customer per month. Averaging those rows answers a different question."
      exec="Our customers make £14 a month each, which is £43 each over the period. If someone quotes £14 as 'what a customer is worth', they are a grain out."
      sql={`-- wrong grain: the average of customer-month rows\nmonths.avg_profit_per_customer_month AS AVG(months.month_profit)\n-- right grain: total each customer first, then average\navg_profit_per_customer AS AVG(SUM(months.month_profit) INCLUDE DIMENSIONS (cust.customer_id))\n\n-- Power BI: AVERAGEX(VALUES(Customer[ID]), CALCULATE(SUM(Monthly[Profit])))`}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-2 rounded-md border bg-background p-3">
          <div className="text-xs font-semibold text-red-700 dark:text-red-400">Average of the 21 monthly rows</div>
          <div className="flex flex-wrap gap-1">{rows.map((r, i) => <span key={i} className="rounded bg-muted px-1.5 py-0.5 text-[11px]">{r}</span>)}</div>
          <Stat label="Profit per customer-month" value={gbp(sum(rows) / rows.length, 2)} tone="bad" />
        </div>
        <div className="space-y-2 rounded-md border bg-background p-3">
          <div className="text-xs font-semibold text-green-700 dark:text-green-400">Total each customer, then average the 7 totals</div>
          <div className="flex flex-wrap gap-1">{LOD.map((c) => (
            <span key={c.id} className={cls("rounded px-1.5 py-0.5 text-[11px] transition-all", step >= 1 ? "bg-primary/15" : "bg-muted")}>
              {step >= 1 ? `${c.id} = ${total(c)}` : `${c.id}: ${c.months.join(" + ")}`}
            </span>
          ))}</div>
          {step >= 2 ? <Stat label="Profit per customer" value={gbp(ppc(LOD), 2)} tone="good" /> : <div className="h-[58px] rounded-md border border-dashed" />}
        </div>
      </div>
      <div className="flex gap-2">
        <button type="button" disabled={step >= 2} onClick={() => setStep((s) => s + 1)} className="rounded-md bg-primary px-3 py-1 text-xs text-primary-foreground disabled:opacity-50">
          {step === 0 ? "Step 1: total each customer" : step === 1 ? "Step 2: average the totals" : "Done"}
        </button>
        <button type="button" onClick={() => setStep(0)} className="rounded-md border px-3 py-1 text-xs">Reset</button>
      </div>
    </Panel>
  )
}

function LodFixed() {
  const branches = groupBy(LOD, (c) => c.branch)
  return (
    <Panel title="FIXED" lead="FIXED works a figure out at a set grain, here the city, whatever the question groups by. The city figure repeats on every branch row, so each branch can be compared with its own city."
      exec="Horsforth makes 50% more per customer than Leeds as a whole; City Centre makes half. Same city, very different branches."
      sql={`city_profit_per_customer AS city_profit / city_customers   -- each a SUM(... FIXED DIMENSIONS (cust.city))\nvs_city_pct AS 100 * (cust.profit_per_customer / city_profit_per_customer - 1)\n\n-- Power BI: CALCULATE([Profit per customer], ALLEXCEPT(Customer, Customer[City]))`}>
      <Table head={["Branch", "City", "Branch profit per customer", "City profit per customer", "Against the city"]} highlight={3}
        rows={branches.map(([b, cs]) => {
          const city = LOD.filter((c) => c.city === cs[0].city)
          const d = 100 * (ppc(cs) / ppc(city) - 1)
          return [b, cs[0].city, gbp(ppc(cs)), gbp(ppc(city)), <span key="d" className={d >= 0 ? "text-green-700 dark:text-green-400" : "text-red-700 dark:text-red-400"}>{pct(d)}</span>]
        })} />
    </Panel>
  )
}

function LodExclude() {
  const [by, setBy] = useState<"city" | "branch">("city")
  const uk = sum(LOD.map(total))
  const groups = groupBy(LOD, (c) => (by === "city" ? c.city : c.branch))
  return (
    <Panel title="EXCLUDE" lead="EXCLUDE removes the grouping for one figure, so the UK total stays the same on every row. That makes shares of the whole easy."
      exec="London is 60% of our profit from 43% of our customers. That's where the value is concentrated."
      sql={`uk_profit AS SUM(SUM(cust.profit) EXCLUDE DIMENSIONS (cust.city, cust.branch, ...))\nshare_of_uk_profit_pct AS 100 * cust.total_profit / uk_profit\n\n-- Power BI: DIVIDE([Profit], CALCULATE([Profit], ALL(Customer)))`}>
      <div className="flex items-center gap-2 text-xs">Group by <Seg value={by} onChange={setBy} options={[["city", "City"], ["branch", "Branch"]]} /></div>
      <div className="space-y-1.5">
        {groups.map(([g, cs]) => {
          const p = sum(cs.map(total))
          return (
            <div key={g} className="grid grid-cols-[110px_1fr_70px] items-center gap-2 text-xs">
              <span>{g}</span>
              <div className="h-4 rounded bg-muted"><div className="h-4 rounded bg-primary" style={{ width: `${(100 * p) / uk}%` }} /></div>
              <span className="text-right font-semibold">{((100 * p) / uk).toFixed(0)}%</span>
            </div>
          )
        })}
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Stat label="UK profit (every row)" value={gbp(uk)} />
        <Stat label="UK customers" value={String(LOD.length)} />
        <Stat label="UK profit per customer" value={gbp(uk / LOD.length, 2)} />
      </div>
    </Panel>
  )
}

function LodFilter() {
  const [mode, setMode] = useState<"inside" | "after">("inside")
  const leeds = LOD.filter((c) => c.city === "Leeds")
  const base = mode === "inside" ? leeds : LOD
  return (
    <Panel title="where the filter goes" lead="A filter inside SEMANTIC_VIEW() removes rows before the calculation, so the 'UK' figure is worked out from Leeds alone. A filter outside keeps every row for the calculation and only hides rows from the answer."
      exec="When you filter a dashboard, decide whether the benchmark should move with the filter. Get it wrong and Leeds is compared with itself."
      sql={`-- inside: the benchmark becomes Leeds\nSEMANTIC_VIEW(SV_CUSTOMER_VALUE DIMENSIONS cust.branch METRICS uk_profit_per_customer WHERE cust.city = 'Leeds')\n-- outside: the benchmark stays the UK\nSELECT * FROM SEMANTIC_VIEW(...) WHERE city = 'Leeds'\n\n-- Tableau: a context filter is the 'inside' case`}>
      <div className="flex items-center gap-2 text-xs">Filter to Leeds <Seg value={mode} onChange={setMode} options={[["inside", "Inside the semantic view"], ["after", "After it"]]} /></div>
      <DataGrid mark={(c) => (c.city !== "Leeds" ? (mode === "inside" ? "line-through opacity-40" : "bg-amber-200/60 dark:bg-amber-500/30") : "bg-primary/15")} />
      <p className="text-xs text-muted-foreground">{mode === "inside" ? "London rows are removed before the calculation." : "London rows are used in the calculation (amber), then hidden from the answer."}</p>
      <Table head={["Branch", "Profit per customer", "'UK' profit per customer"]} highlight={2}
        rows={groupBy(leeds, (c) => c.branch).map(([b, cs]) => [b, gbp(ppc(cs)), gbp(ppc(base), 2)])} />
    </Panel>
  )
}

function LodDrivers() {
  const [c4, setC4] = useState(15)
  const [bench, setBench] = useState<"city" | "uk">("city")
  const cs = LOD.map((c) => (c.id === "C4" ? { ...c, months: [c4 / 3, c4 / 3, c4 / 3] } : c))
  const cc = cs.filter((c) => c.branch === "City Centre")
  const ref = bench === "city" ? cs.filter((c) => c.city === "Leeds") : cs
  const d = 100 * (ppc(cc) / ppc(ref) - 1)
  const cards: [string, string][] = [
    ["Customer mix", "A few high-earning customers lift an average. Ask who is in the group before praising or blaming a branch."],
    ["Group size", "A branch with 2 customers swings wildly when one changes. Check the customer count before trusting a percentage."],
    ["Grain", "Per month and per customer answer different questions. Say which one a number is."],
    ["Benchmark", "The same branch can look good against its city and poor against the UK. Say what you compared with."],
  ]
  return (
    <Panel title="why the numbers differ" lead="Most arguments about a dashboard are really about one of these four things. Move the slider: one customer's profit changes a small branch's story completely."
      exec="Before we act on a branch being '50% below', we check how many customers that is and what it is compared with."
      sql={`-- use INCLUDE when the question is 'per customer' but the data is finer (months)\n-- use FIXED to compare every row with its parent (branch with city)\n-- use EXCLUDE for shares of the whole (city share of the UK)`}>
      <div className="grid gap-2 sm:grid-cols-2">
        {cards.map(([t, b]) => <div key={t} className="rounded-md border bg-background p-3 text-xs"><div className="mb-1 font-semibold">{t}</div>{b}</div>)}
      </div>
      <div className="grid gap-3 rounded-md border bg-background p-3 sm:grid-cols-[1fr_auto]">
        <div className="space-y-2">
          <Slider label="C4's profit over the period (City Centre, 2 customers)" value={c4} min={0} max={120} step={3} onChange={setC4} fmt={(v) => gbp(v)} />
          <div className="flex items-center gap-2 text-xs">Compare with <Seg value={bench} onChange={setBench} options={[["city", "Leeds"], ["uk", "UK"]]} /></div>
        </div>
        <Stat label={`City Centre against ${bench === "city" ? "Leeds" : "the UK"}`} value={pct(d)} tone={d >= 0 ? "good" : "bad"} />
      </div>
    </Panel>
  )
}

// ---------------------------------------------------------------- DA5: lifetime value

type Ltv = { id: string; churn: number; margin: number }
const LTV: Ltv[] = [
  { id: "A", churn: 0.05, margin: 30 },
  { id: "B", churn: 0.02, margin: 30 },
  { id: "C", churn: 0.2, margin: 60 },
  { id: "D", churn: 0.01, margin: -5 },
]
function value(churn: number, margin: number, rate = 0.1) {
  const r = Math.pow(1 - Math.max(churn, 0.001), 1 / 3)
  const d = Math.pow(1 + rate, 1 / 12) - 1
  const q = r / (1 + d)
  const ltv = (margin * q * (1 - Math.pow(q, 60))) / (1 - q)
  const leave12 = 1 - Math.pow(r, 12)
  return { r, d, q, ltv, leave12, years: 1 / (1 - r) / 12, var: Math.max(ltv, 0) * leave12 }
}
const LTV_SQL = `RETENTION = POWER(1 - CHURN_3M, 1 / 3)            -- chance of staying each month
DISCOUNT  = POWER(1.10, 1 / 12) - 1                -- 10% a year, monthly
Q         = RETENTION / (1 + DISCOUNT)
LIFETIME_VALUE_GBP = MARGIN * Q * (1 - POWER(Q, 60)) / (1 - Q)   -- 60 months, weighted and discounted
VALUE_AT_RISK_GBP  = GREATEST(LIFETIME_VALUE_GBP, 0) * (1 - POWER(RETENTION, 12))`

function Picker({ id, setId }: { id: string; setId: (v: string) => void }) {
  return <div className="flex items-center gap-2 text-xs">Customer <Seg value={id} onChange={setId} options={LTV.map((c) => [c.id, `${c.id}: ${(c.churn * 100).toFixed(0)}% / ${gbp(c.margin)}`])} /></div>
}

function LtvStaying() {
  const [churn, setChurn] = useState(5)
  const v = value(churn / 100, 30)
  return (
    <Panel title="the chance of staying" lead="The model gives a chance of leaving in the next 3 months. Turn it into a chance of staying each month, and you can see how quickly a customer fades from the book."
      exec="A customer with a 5% chance of leaving this quarter stays about 5 years on average. At 20%, it's barely a year, so most of their future margin never arrives."
      sql={`RETENTION      = POWER(1 - CHURN_3M, 1 / 3)\nEXPECTED_YEARS = 1 / (1 - RETENTION) / 12`}>
      <Slider label="Chance of leaving in the next 3 months" value={churn} min={1} max={40} onChange={setChurn} fmt={(x) => `${x}%`} />
      <div className="flex flex-wrap gap-1">
        {Array.from({ length: 12 }, (_, m) => {
          const p = Math.pow(v.r, m + 1)
          return <div key={m} className="flex h-12 w-12 flex-col items-center justify-center rounded bg-primary text-[10px] text-primary-foreground" style={{ opacity: 0.15 + 0.85 * p }}>
            <span>M{m + 1}</span><span className="font-semibold">{(p * 100).toFixed(0)}%</span>
          </div>
        })}
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Stat label="Chance of staying each month" value={v.r.toFixed(3)} />
        <Stat label="Still a customer after a year" value={`${((1 - v.leave12) * 100).toFixed(0)}%`} />
        <Stat label="Expected years as a customer" value={v.years.toFixed(1)} />
      </div>
    </Panel>
  )
}

function LtvDiscount() {
  const [id, setId] = useState("A")
  const [rate, setRate] = useState(10)
  const c = LTV.find((x) => x.id === id)!
  const v = value(c.churn, c.margin, rate / 100)
  const bars = Array.from({ length: 60 }, (_, m) => c.margin * Math.pow(v.q, m + 1))
  const max = Math.max(Math.abs(c.margin), 1)
  return (
    <Panel title="money over time" lead="Lifetime value is 60 months of margin. Each month is shrunk twice: by the chance the customer is still here, and because money later is worth less than money now."
      exec={`On paper this customer is worth ${gbp(c.margin * 60)} over 5 years. Allowing for the chance they leave and the time value of money, they're worth ${gbp(v.ltv)}.`}
      sql={LTV_SQL}>
      <Picker id={id} setId={setId} />
      <Slider label="Discount rate a year" value={rate} min={0} max={20} onChange={setRate} fmt={(x) => `${x}%`} />
      <svg viewBox="0 0 600 120" className="w-full rounded-md border bg-background" role="img" aria-label="Monthly margin before and after weighting">
        {bars.map((b, m) => (
          <g key={m}>
            <rect x={m * 10 + 1} y={c.margin >= 0 ? 110 - (100 * c.margin) / max : 110} width={8} height={(100 * Math.abs(c.margin)) / max} className="fill-muted" />
            <rect x={m * 10 + 1} y={b >= 0 ? 110 - (100 * b) / max : 110} width={8} height={(100 * Math.abs(b)) / max} className={b >= 0 ? "fill-primary" : "fill-red-500"} />
          </g>
        ))}
        <line x1="0" x2="600" y1="110" y2="110" className="stroke-border" />
      </svg>
      <p className="text-[11px] text-muted-foreground">Grey: the margin each month on paper. Blue: what it's worth today, weighted by the chance they stay. Months 1 to 60, left to right.</p>
      <div className="grid grid-cols-2 gap-2">
        <Stat label="60 months on paper" value={gbp(c.margin * 60)} />
        <Stat label="Lifetime value" value={gbp(v.ltv)} tone={v.ltv >= 0 ? "good" : "bad"} />
      </div>
    </Panel>
  )
}

function LtvRisk() {
  return (
    <Panel title="value at risk" lead="Value at risk is what we expect to lose in the next 12 months if we do nothing: the lifetime value, times the chance the customer leaves this year. Loss-making customers count as zero."
      exec="Customer C earns twice B's margin but is worth less, because C is likely to go. C is also where most of the money at risk sits, so C is who we call first."
      sql={`VALUE_AT_RISK_GBP = GREATEST(LIFETIME_VALUE_GBP, 0) * (1 - POWER(RETENTION, 12))`}>
      <Table head={["Customer", "Chance of leaving (3 months)", "Monthly margin", "Lifetime value", "Chance of leaving this year", "Value at risk"]} highlight={5}
        rows={LTV.map((c) => {
          const v = value(c.churn, c.margin)
          return [c.id, `${(c.churn * 100).toFixed(0)}%`, gbp(c.margin), gbp(v.ltv), `${(v.leave12 * 100).toFixed(0)}%`, gbp(v.var)]
        })} />
      <p className="text-xs">D costs the bank money each month, so losing D is not a loss to protect. That's why value at risk only counts customers worth keeping.</p>
    </Panel>
  )
}

function LtvSegments() {
  const [valueCut, setValueCut] = useState(650)
  const [riskCut, setRiskCut] = useState(10)
  const placed = LTV.map((c) => ({ ...c, v: value(c.churn, c.margin) }))
  const cell = (hv: boolean, hr: boolean) => placed.filter((c) => c.v.ltv >= valueCut === hv && c.churn * 100 >= riskCut === hr)
  const quad: [boolean, boolean, string, string][] = [
    [true, false, "Grow", "offer the next product"], [true, true, "Save now", "a named adviser calls"],
    [false, false, "Maintain", "keep it simple"], [false, true, "Serve digitally", "lower-cost channels"],
  ]
  return (
    <Panel title="segments and offers" lead="Two cut-offs split customers into four groups, each with its own treatment. In the lab, high value is the top quarter by lifetime value and high risk is the fifth most likely to leave."
      exec="We put a named adviser on the small group who are both valuable and likely to leave, and serve everyone else in cheaper ways."
      sql={`CASE WHEN HIGH_VALUE AND HIGH_RISK THEN 'Save now'\n     WHEN HIGH_VALUE THEN 'Grow'\n     WHEN HIGH_RISK THEN 'Serve digitally'\n     ELSE 'Maintain' END AS SEGMENT`}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Slider label="High value from" value={valueCut} min={0} max={1500} step={50} onChange={setValueCut} fmt={(x) => gbp(x)} />
        <Slider label="High risk from (3-month chance of leaving)" value={riskCut} min={1} max={30} onChange={setRiskCut} fmt={(x) => `${x}%`} />
      </div>
      <div className="grid grid-cols-[auto_1fr_1fr] gap-1 text-xs">
        <div />
        <div className="text-center font-semibold">Low risk</div>
        <div className="text-center font-semibold">High risk</div>
        {[true, false].map((hv) => (
          <div key={String(hv)} className="contents">
            <div className="flex items-center pr-1 font-semibold">{hv ? "High value" : "Low value"}</div>
            {quad.filter((q) => q[0] === hv).map(([, hr, name, what]) => (
              <div key={name} className={cls("min-h-[72px] rounded-md border p-2", name === "Save now" ? "border-primary bg-primary/10" : "bg-background")}>
                <div className="font-semibold">{name}</div>
                <div className="text-muted-foreground">{what}</div>
                <div className="mt-1 flex gap-1">{cell(hv, hr).map((c) => <span key={c.id} className="rounded-full bg-primary px-2 py-0.5 text-primary-foreground">{c.id}</span>)}</div>
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className="text-xs">
        <div className="font-semibold">Offer rules, first match wins</div>
        <ol className="list-decimal pl-5">
          <li>On a legacy saver: move to a better savings rate</li>
          <li>Salary falling: payment holiday or budgeting support</li>
          <li>Home branch closing: introduce digital and the nearest branch</li>
          <li>Not on the app and high risk: app onboarding call</li>
          <li>High value and high risk: retention call from a named adviser</li>
          <li>High value with 2 products or fewer: cross-sell an ISA or credit card</li>
          <li>High value with £20k or more saved: Premier upgrade</li>
          <li>Other high value: thank-you fee-free month</li>
        </ol>
      </div>
    </Panel>
  )
}

function LtvDrivers() {
  const [margin, setMargin] = useState(30)
  const [base, setBase] = useState(3)
  const [flags, setFlags] = useState<Record<string, boolean>>({})
  const causes: [string, string, number][] = [
    ["legacy", "Savings left on a closed, low-rate account", 6],
    ["salary", "Salary starting to be paid elsewhere", 8],
    ["branch", "Home branch is closing", 4],
    ["app", "Has gone quiet on the app", 3],
  ]
  const churn = base + sum(causes.filter(([k]) => flags[k]).map(([, , p]) => p))
  const v = value(churn / 100, margin)
  const start = value(0.03, 30)
  return (
    <Panel title="what drives value and risk" lead="Two things decide what a customer is worth: how much they make us each month, and how long they stay. The causes on the right are the warning signs the attrition work found. Switch them on and watch value at risk climb."
      exec="Value comes from margin and staying power. When pay starts going elsewhere or savings sit on a poor rate, the customer is telling us they're on the way out, and that's the moment to act."
      sql={`-- DA5 uses the same signals to pick the next-best offer\nCASE WHEN ON_LEGACY_SAVER = 1 THEN 'Move to a better savings rate'\n     WHEN SALARY_TREND < 0.8 THEN 'Payment holiday or budgeting support'\n     WHEN BRANCH_AT_RISK = 1 THEN 'Branch change: introduce digital and nearest branch' ...`}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-2 rounded-md border bg-background p-3">
          <div className="text-xs font-semibold">Margin: what they make us</div>
          <Slider label="Monthly margin (more products, higher balances)" value={margin} min={-10} max={100} step={5} onChange={setMargin} fmt={(x) => gbp(x)} />
          <div className="text-xs font-semibold">Staying power: how long they stay</div>
          <Slider label="Starting chance of leaving in 3 months" value={base} min={1} max={15} onChange={setBase} fmt={(x) => `${x}%`} />
        </div>
        <div className="space-y-1.5 rounded-md border bg-background p-3">
          <div className="text-xs font-semibold">Warning signs</div>
          {causes.map(([k, label, p]) => (
            <label key={k} className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={!!flags[k]} onChange={(e) => setFlags((f) => ({ ...f, [k]: e.target.checked }))} className="accent-[hsl(var(--primary))]" />
              <span className="flex-1">{label}</span><span className="text-muted-foreground">+{p} pts</span>
            </label>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Chance of leaving (3 months)" value={`${churn}%`} tone={churn > 10 ? "bad" : undefined} />
        <Stat label="Expected years" value={v.years.toFixed(1)} />
        <Stat label="Lifetime value" value={gbp(v.ltv)} tone={v.ltv >= start.ltv ? "good" : "bad"} />
        <Stat label="Value at risk" value={gbp(v.var)} tone={v.var > start.var ? "bad" : undefined} />
      </div>
      <p className="text-xs"><span className="font-semibold">Where to put the budget: </span>on customers with high margin and warning signs. They hold the most value at risk, and the warning signs tell us which offer to make.</p>
    </Panel>
  )
}

function LodCompare() {
  const [dims, setDims] = useState<{ city: boolean; branch: boolean }>({ city: true, branch: true })
  const [filter, setFilter] = useState<"none" | "inside" | "after">("none")
  const q = (["city", "branch"] as const).filter((d) => dims[d])
  const label = (ds: readonly string[]) => (ds.length ? ds.map((d) => (d === "city" ? "City" : d === "branch" ? "Branch" : "Customer")).join(" + ") : "everything (one row)")
  const key = (c: Cust, ds: readonly string[]) => ds.map((d) => (d === "city" ? c.city : c.branch)).join(" / ") || "All"
  const exclGrain = q.filter((d) => d !== "branch")
  const after = filter === "after" && q.length > 0

  // 1. filter inside: rows removed before anything is calculated
  const data = filter === "inside" ? LOD.filter((c) => c.city === "Leeds") : LOD
  // 2-3. each metric at its own grain, then attached to the query's rows
  const cityFig = new Map(groupBy(data, (c) => c.city).map(([k, cs]) => [k, { p: sum(cs.map(total)), n: cs.length }]))
  let rows = groupBy(data, (c) => key(c, q)).map(([g, cs]) => {
    const cities = [...new Set(cs.map((c) => c.city))]
    const fixed = sum(cities.map((k) => cityFig.get(k)!.p)) / sum(cities.map((k) => cityFig.get(k)!.n))
    const ex = data.filter((d) => key(d, exclGrain) === key(cs[0], exclGrain))
    return { g, city: cs[0].city, n: cs.length, perMonth: sum(cs.map(total)) / (cs.length * 3), include: ppc(cs), fixed, exclude: ppc(ex) }
  })
  // 4. filter after: rows hidden from the answer, the numbers above are unchanged
  if (after) rows = rows.filter((r) => r.city === "Leeds")

  const stages: [string, string][] = [
    ["1. Filter inside", filter === "inside" ? "London rows removed before any calculation" : "nothing removed"],
    ["2. Each metric picks its grain", `query: ${label(q)}. INCLUDE: ${label([...q, "customer"])}. FIXED: City. EXCLUDE: ${label(exclGrain)}`],
    ["3. Calculate, then attach", "each figure is worked out at its own grain, then copied onto the query's rows"],
    ["4. Filter after", after ? "London rows hidden; the numbers don't change" : filter === "after" ? "needs a grouping: tick City or Branch" : "nothing hidden"],
  ]
  const head: [string, string][] = [
    ["Rows in the answer", label(q)], ["Customers", ""], ["Average of monthly rows", "query grain"],
    ["INCLUDE customer", label([...q, "customer"])], ["FIXED city", "always City"], ["EXCLUDE branch", label(exclGrain)],
  ]
  return (
    <Panel title="INCLUDE, FIXED and EXCLUDE side by side" lead="Slice the data and watch the three columns. FIXED never moves: it is always the city. INCLUDE and EXCLUDE move with your grouping, one adding a grain and the other taking one away. The filter decides whether rows are removed before the calculation or only hidden after it."
      exec="FIXED is a fixed benchmark, like 'the city average'. INCLUDE and EXCLUDE are relative to whatever the dashboard is showing, so they change as people slice the data."
      sql={`-- the query grain is whatever you group by\nSELECT city, branch,\n       AGG(avg_profit_per_customer),    -- INCLUDE customer: query grain + customer, rolled up\n       AGG(city_profit_per_customer),   -- FIXED city: always the city\n       AGG(uk_profit_per_customer)      -- EXCLUDE: query grain minus the excluded dimensions\nFROM SV_CUSTOMER_VALUE\nWHERE city = 'Leeds'                    -- filters BEFORE the LOD calculation (inside)\nGROUP BY ALL;\n-- to filter AFTER, wrap the query and filter the outer SELECT`}>
      <div className="flex flex-wrap items-center gap-4 text-xs">
        <span className="flex items-center gap-2">Group by
          {(["city", "branch"] as const).map((d) => (
            <label key={d} className="flex items-center gap-1">
              <input type="checkbox" checked={dims[d]} onChange={(e) => setDims((x) => ({ ...x, [d]: e.target.checked }))} className="accent-[hsl(var(--primary))]" />
              {d === "city" ? "City" : "Branch"}
            </label>
          ))}
        </span>
        <span className="flex items-center gap-2">Leeds filter <Seg value={filter} onChange={setFilter} options={[["none", "None"], ["inside", "Inside"], ["after", "After"]]} /></span>
      </div>
      <ol className="grid gap-1.5 sm:grid-cols-4">
        {stages.map(([t, b]) => (
          <li key={t} className="rounded-md border bg-background p-2 text-[11px]"><div className="font-semibold">{t}</div><div className="text-muted-foreground">{b}</div></li>
        ))}
      </ol>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse bg-background text-xs">
          <thead><tr>{head.map(([h, g], i) => (
            <th key={h} className={cls("border-b px-2 py-1.5 text-left align-bottom font-semibold", i === 4 && "bg-primary/10")}>
              {h}{g && <div className="font-normal text-muted-foreground">grain: {g}</div>}
            </th>
          ))}</tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.g} className="border-b last:border-0">
              <td className="px-2 py-1.5">{r.g}</td><td className="px-2 py-1.5">{r.n}</td>
              <td className="px-2 py-1.5 text-muted-foreground">{gbp(r.perMonth, 2)}</td>
              <td className="px-2 py-1.5">{gbp(r.include, 2)}</td>
              <td className="bg-primary/10 px-2 py-1.5 font-semibold">{gbp(r.fixed, 2)}</td>
              <td className="px-2 py-1.5">{gbp(r.exclude, 2)}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <ul className="list-disc space-y-1 pl-5 text-xs">
        <li><span className="font-semibold">City and Branch ticked:</span> FIXED and EXCLUDE match, because taking Branch away leaves City. Untick City to see them part.</li>
        <li><span className="font-semibold">Untick both:</span> the query is one row, so FIXED adds the cities back up and every column is the UK.</li>
        <li><span className="font-semibold">Untick City, keep Branch:</span> EXCLUDE branch leaves nothing, so it becomes the UK, while FIXED is still each branch's city.</li>
        <li><span className="font-semibold">Tick only Branch, then switch Inside and After:</span> inside, EXCLUDE is £30 (Leeds) because London never entered the calculation; after, it stays £42.86 (the UK) and London is only hidden.</li>
      </ul>
    </Panel>
  )
}

export const EXPLAINERS: Record<string, () => ReactNode> = {
  "lod-compare": LodCompare,
  "lod-grain": LodGrain,
  "lod-include": LodInclude,
  "lod-fixed": LodFixed,
  "lod-exclude": LodExclude,
  "lod-filter": LodFilter,
  "lod-drivers": LodDrivers,
  "ltv-staying": LtvStaying,
  "ltv-discount": LtvDiscount,
  "ltv-risk": LtvRisk,
  "ltv-segments": LtvSegments,
  "ltv-drivers": LtvDrivers,
}

export function Explainer({ id }: { id: string }) {
  const E = EXPLAINERS[id]
  return E ? <E /> : null
}
