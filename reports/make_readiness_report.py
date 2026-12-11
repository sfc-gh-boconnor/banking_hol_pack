"""Builds reports/barclays-mhuxhg-readiness.html: one self-contained, Snowflake-branded page."""
import base64, html, json, pathlib

ROOT = pathlib.Path("/Users/beckyoconnor/banking_hol_pack")
OUT = ROOT / "reports" / "barclays-mhuxhg-readiness.html"
logo = (ROOT / "lab-companion/public/brand/snowflake-logo-white-rgb.svg").read_text()
logo = logo.replace("<svg ", '<svg role="img" aria-label="Snowflake" class="logo" ', 1)
lato = base64.b64encode((ROOT / "lab-companion/public/fonts/Lato-Regular.ttf").read_bytes()).decode()

# Browser random-actions run on ZTGETH, 11 Dec 2026 (149 browsers, waves of 6), from setup/tools/browser_actions_test.py
ACTIONS = [
    ("Navigate between pages", "navigate", 145, 145, 0.5, 0.6),
    ("Open a module", "module", 167, 167, 5.0, 6.9),
    ("Search the lab", "search", 139, 139, 3.4, 10.3),
    ("Send a message", "message", 290, 290, 4.1, 5.1),
    ("Raise hand", "raise_hand", 148, 148, 4.1, 5.1),
    ("Edit profile", "profile", 300, 300, 2.0, 2.1),
    ("Run checks (progress)", "check", 155, 155, 7.8, 10.9),
    ("Exec demo: click through a tour", "demo", 143, 136, 4.8, 6.3),
    ("Exec demo: ask the assistant", "demo_ask", 132, 131, 4.7, 7.0),
    ("Exec demo: live payment", "demo_live", 157, 157, 17.2, 21.9),
]


def bar_chart():
    """Inline SVG: p50 and p95 seconds per action (no library, renders anywhere)."""
    w, label_w, row_h, top = 760, 250, 30, 34
    scale = (w - label_w - 70) / 25.0
    h = top + row_h * len(ACTIONS) + 30
    s = [f'<svg viewBox="0 0 {w} {h}" class="bars" role="img" aria-labelledby="bars-title">',
         '<title id="bars-title">Seconds per action, typical (p50) and slow end (p95)</title>',
         f'<rect x="{label_w}" y="8" width="12" height="12" class="b95"/><text x="{label_w + 18}" y="19" class="axis">p95 (slow end)</text>',
         f'<rect x="{label_w + 140}" y="8" width="12" height="12" class="b50"/><text x="{label_w + 158}" y="19" class="axis">p50 (typical)</text>']
    for t in (0, 5, 10, 15, 20, 25):
        x = label_w + t * scale
        s.append(f'<line x1="{x:.1f}" x2="{x:.1f}" y1="{top - 4}" y2="{h - 26}" class="grid"/>'
                 f'<text x="{x:.1f}" y="{h - 10}" text-anchor="middle" class="axis">{t} s</text>')
    for i, (name, _, n, ok, p50, p95) in enumerate(ACTIONS):
        y = top + i * row_h
        s.append(f'<text x="{label_w - 10}" y="{y + 18}" text-anchor="end" class="lbl">{html.escape(name)}</text>')
        s.append(f'<rect x="{label_w}" y="{y + 5}" width="{p95 * scale:.1f}" height="18" rx="2" class="b95"/>')
        s.append(f'<rect x="{label_w}" y="{y + 5}" width="{p50 * scale:.1f}" height="18" rx="2" class="b50"/>')
        s.append(f'<text x="{label_w + p95 * scale + 6:.1f}" y="{y + 18}" class="val">{p95:g} s</text>')
    s.append("</svg>")
    return "".join(s)


rows = "".join(
    f"<tr><td>{html.escape(a)}</td><td class='num'>{ok:,} / {n:,}</td><td class='num'>{p50:g} s</td><td class='num'>{p95:g} s</td></tr>"
    for a, _, n, ok, p50, p95 in ACTIONS)

meta = {
    "schemaVersion": 1,
    "generated": "2026-12-11",
    "intent": "Readiness report for the Barclays Tech Directors lab on BARCLAYS_TECH_DIRECTORS_LAB_MHUXHG (15 Dec 2026): what was built and changed, checks, load tests, and what happens before and on the day",
    "dataSources": [
        {"type": "file", "path": "setup/05_wake_schedule.sql"},
        {"type": "file", "path": ".cortex/skills/hol-big-room/SKILL.md"},
        {"type": "file", "path": ".cortex/skills/hol-warm-room/SKILL.md"},
    ],
    "sections": [
        {"id": "account-state", "title": "MHUXHG today",
         "dataSources": [
             {"type": "query", "warehouse": "BANKING_WH", "sql": "SELECT (SELECT COUNT(*) FROM BANKING_HOL.LAB.ATTENDEES WHERE USER_NAME LIKE 'ATTENDEE\\_%') SEATS, (SELECT COUNT_IF(IS_SPARE) FROM BANKING_HOL.LAB.ATTENDEES) SPARE, (SELECT COUNT(*) FROM BANKING_DEMO.INSIGHTS.DEMO_IB_PICKS) IB_PICKS, (SELECT COUNT(*) FROM BANKING_HOL.LAB.PROVISION_JOBS WHERE STATUS IN ('RUNNING','PENDING')) JOBS_OPEN"},
             {"type": "query", "sql": "SHOW APPLICATION SERVICES LIKE 'LAB_COMPANION' IN SCHEMA BANKING_HOL.LAB"},
             {"type": "query", "sql": "SHOW WAREHOUSES LIKE 'BANKING_WH'"},
             {"type": "query", "sql": "SHOW TASKS LIKE 'LAB_%TASK%' IN SCHEMA BANKING_HOL.LAB"},
             {"type": "query", "sql": "SHOW MODELS IN SCHEMA BANKING_HOL.ML_REFERENCE"},
             {"type": "query", "sql": "SHOW SEMANTIC VIEWS IN SCHEMA BANKING_DEMO.EXEC"},
             {"type": "query", "sql": "CALL BANKING_HOL.LAB.ROOM_PASSWORD('STATUS', '')"},
             {"type": "query", "sql": "SELECT KEY, VALUE FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY = 'CONTENT_REFRESH'"}],
         "producerNotes": "Read on MHUXHG at 09:02 UTC on 11 Dec 2026 with the HOL_COCO_ADMIN key pair."},
        {"id": "browser-tests", "title": "Browser tests",
         "dataSources": [{"type": "file", "path": "setup/tools/browser_actions_test.py"}],
         "producerNotes": "Figures from the 149-browser run on ZTGETH, 11 Dec 2026 (seed room150, waves of 6, 12 actions each), inlined in the chart and table."},
        {"id": "room-workload-test", "title": "Room workload test",
         "dataSources": [{"type": "file", "path": "setup/tools/room_load_test.py"}],
         "producerNotes": "Figures from the 10 Dec run on ZTGETH (150 attendees, 45 at once), as recorded in hol-big-room."},
        {"id": "warm-up-schedule", "title": "The day: warm-up schedule",
         "dataSources": [{"type": "query", "sql": "SELECT START_AT, END_AT FROM BANKING_HOL.LAB.LAB_SESSIONS"}]},
    ],
}

CSS = f"""
@font-face {{ font-family: "Lato"; src: url(data:font/ttf;base64,{lato}) format("truetype"); font-weight: 400; }}
:root {{ color-scheme: light dark; --blue: #29B5E8; --mid: #11567F; --midnight: #000000;
  --ink: light-dark(#000000, #F2F5F7); --soft: light-dark(#11567F, #8FD3F0); --line: light-dark(#D5E3EA, #2B3A44);
  --card: light-dark(#FFFFFF, #0E1A22); --page: light-dark(#F4F8FA, #071016); --tint: light-dark(#EAF6FC, #0F2733); }}
* {{ box-sizing: border-box; }}
body {{ margin: 0; background: var(--page); color: var(--ink); font: 16px/1.55 "Lato", Arial, sans-serif; }}
h1, h2, h3, .overline, .kpi .v {{ font-family: "Texta", "Arial Black", "Helvetica Neue", Arial, sans-serif; font-weight: 900; text-transform: uppercase; letter-spacing: .01em; }}
header {{ background: var(--midnight); color: #fff; }}
.wrap {{ max-width: 960px; width: 100%; margin: 0 auto; padding: 0 clamp(16px, 4vw, 28px); }}
header .wrap {{ padding-top: 26px; padding-bottom: 34px; }}
.logo {{ width: 168px; height: auto; display: block; margin-bottom: 30px; }}
header .overline {{ color: var(--blue); font-size: 13px; margin: 0 0 6px; }}
header h1 {{ font-size: clamp(28px, 5vw, 44px); line-height: 1.05; margin: 0 0 12px; }}
header p {{ margin: 0; max-width: 680px; color: #DDEFF7; }}
.band {{ height: 6px; background: linear-gradient(90deg, var(--blue) 0 70%, var(--mid) 70% 100%); }}
main {{ padding: 8px 0 48px; }}
section {{ margin-top: 34px; }}
h2 {{ font-size: 22px; color: var(--soft); margin: 0 0 4px; }}
h2 + .lede {{ margin-top: 0; }}
h3 {{ font-size: 15px; margin: 22px 0 6px; color: var(--ink); }}
.lede {{ color: var(--ink); max-width: 760px; }}
.kpis {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 14px; margin-top: 20px; }}
.kpi {{ background: var(--card); border: 1px solid var(--line); border-top: 4px solid var(--blue); border-radius: 6px; padding: 14px 16px; }}
.kpi .v {{ font-size: 30px; line-height: 1.1; color: var(--soft); }}
.kpi .l {{ font-size: 14px; margin-top: 4px; }}
.card {{ background: var(--card); border: 1px solid var(--line); border-radius: 6px; padding: 18px 20px; margin-top: 14px; }}
.grid2 {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 14px; }}
.table-wrap {{ overflow-x: auto; margin-top: 12px; }}
table {{ border-collapse: collapse; width: 100%; background: var(--card); font-size: 15px; }}
th, td {{ border-bottom: 1px solid var(--line); padding: 8px 10px; text-align: left; vertical-align: top; }}
th {{ background: var(--mid); color: #fff; font-weight: 400; text-transform: uppercase; font-size: 12px; letter-spacing: .05em; }}
td.num {{ text-align: right; white-space: nowrap; }}
ul {{ padding-left: 20px; margin: 8px 0; }} li {{ margin: 4px 0; }}
.tag {{ display: inline-block; font-size: 12px; padding: 1px 8px; border-radius: 999px; border: 1px solid var(--line); white-space: nowrap; }}
.ok {{ background: light-dark(#E3F6EC, #0F3020); border-color: light-dark(#9ED8B8, #1E6B45); }}
.watch {{ background: light-dark(#FFF2E3, #3A2610); border-color: light-dark(#FFC98A, #8A5A1E); }}
.todo {{ background: var(--tint); border-color: light-dark(#9FD9F1, #1D5A75); }}
.timeline {{ list-style: none; padding: 0; margin: 14px 0 0; border-left: 3px solid var(--blue); }}
.timeline li {{ position: relative; padding: 0 0 14px 22px; margin: 0; display: grid; grid-template-columns: 140px 1fr; gap: 0 12px; }}
@media (max-width: 560px) {{ .timeline li {{ grid-template-columns: 1fr; }} }}
.timeline li::before {{ content: ""; position: absolute; left: -8px; top: 6px; width: 13px; height: 13px; border-radius: 50%; background: var(--card); border: 3px solid var(--blue); }}
.timeline li.auto::before {{ background: var(--blue); }}
.timeline .t {{ font-weight: 700; color: var(--soft); }}
.note {{ font-size: 14px; color: var(--soft); }}
.bars {{ width: 100%; height: auto; display: block; }}
.bars .lbl {{ font: 13px "Lato", Arial, sans-serif; fill: var(--ink); }}
.bars .axis, .bars .val {{ font: 12px "Lato", Arial, sans-serif; fill: var(--soft); }}
.bars .grid {{ stroke: var(--line); }}
.bars .b95 {{ fill: light-dark(#9FD9F1, #1D5A75); }} .bars .b50 {{ fill: var(--blue); }}
footer {{ border-top: 1px solid var(--line); padding: 18px 0 30px; font-size: 13px; color: var(--soft); }}
img, svg {{ max-width: 100%; }}
"""

BODY = f"""
<header id="report-header"><div class="wrap">
{logo}
<p class="overline">Event readiness report &middot; 11 December 2026</p>
<h1>Barclays Tech Directors Lab</h1>
<p>Account <strong>BARCLAYS_TECH_DIRECTORS_LAB_MHUXHG</strong> (AWS US West 2) is ready for 150 attendees on Tuesday 15 December, 13:00 to 17:00 London time. This report covers what was built and changed, how it was tested, and what happens between now and the end of the event.</p>
</div></header>
<div class="band"></div>
<main class="wrap">

<section id="summary">
<h2>At a glance</h2>
<div class="kpis">
  <div class="kpi" id="kpi-seats"><div class="v">150</div><div class="l">Attendee seats ready on MHUXHG, all spare and unclaimed</div></div>
  <div class="kpi" id="kpi-browser"><div class="v">99.5%</div><div class="l">1,768 of 1,776 attendee actions passed in a 149-browser test</div></div>
  <div class="kpi" id="kpi-room"><div class="v">0 errors</div><div class="l">150 attendees running the lab's workloads at once (ZTGETH)</div></div>
  <div class="kpi" id="kpi-warm"><div class="v">12:00</div><div class="l">On 15 Dec the lab warms itself up, an hour before the doors</div></div>
</div>
</section>

<section id="account-state">
<h2>MHUXHG today</h2>
<p class="lede">Read directly from the account on 11 December. Provisioning is finished and nothing is running.</p>
<div class="table-wrap"><table>
<thead><tr><th>Area</th><th>State</th><th></th></tr></thead>
<tbody>
<tr><td>Attendee seats</td><td>150 seats (ATTENDEE_001 to 150), each with its own user, role and lab database (multi-user mode). All spare: attendees claim one with the welcome form.</td><td><span class="tag ok">Ready</span></td></tr>
<tr><td>Lab Companion app</td><td>Running, 2 to 6 instances. Current build, with the investment banking tour and the 150-room hardening.</td><td><span class="tag ok">Ready</span></td></tr>
<tr><td>Warehouse BANKING_WH</td><td>Small, scales from 1 to 8 clusters</td><td><span class="tag ok">Ready</span></td></tr>
<tr><td>Executive demo</td><td>Rebuilt 10 Dec: retail, corporate and investment banking tours. Bank Executive Assistant over four semantic views (retail, corporate, financial crime, markets) and two search services. 30 model picks in the investment banking stop.</td><td><span class="tag ok">Ready</span></td></tr>
<tr><td>DS1 Fast-forward</td><td>Pre-trained reference models in place (RB_ATTRITION_MODEL, RB_MARGIN_MODEL), so attendees who skip ahead don't wait on training</td><td><span class="tag ok">Ready</span></td></tr>
<tr><td>Lab search</td><td>Search index active over 704 lab chunks (steps, modules, clips, use cases)</td><td><span class="tag ok">Ready</span></td></tr>
<tr><td>Sign-in</td><td>Per-seat passwords; MFA bypass for attendees refreshed daily by a scheduled task. No room password set.</td><td><span class="tag ok">Ready</span></td></tr>
<tr><td>Schedule for 15 Dec</td><td>Session 13:00 to 17:00. Wake 12:00, settle 14:00, sleep 17:30 (see below)</td><td><span class="tag ok">Set</span></td></tr>
<tr><td>Access after the event</td><td>Seats kept open until 22 Dec 17:00, as the SE asked</td><td><span class="tag ok">Set</span></td></tr>
<tr><td>Lab content</td><td>Frozen at the tested version (40 modules, 303 steps, 152 checks): the daily 05:00 refresh skips. A facilitator can still reload by hand.</td><td><span class="tag ok">Set</span></td></tr>
</tbody></table></div>
</section>

<section id="changes-made">
<h2>What was built and changed</h2>
<div class="grid2">
<div class="card" id="changes-demo"><h3>Executive demo</h3><ul>
<li>A new <strong>investment banking tour</strong>: Dow 30 earnings call sentiment, what followed, and a momentum model's backtest and latest picks, answerable by the assistant.</li>
<li>One <strong>shared live payment</strong> for the room: when 150 people press "Send the payment", they join one payment, one AI call and one email, rather than creating 150.</li>
<li>Answers to suggested questions are shared for 10 minutes, and typed questions are limited to 6 at a time per instance. Anyone past that limit gets a polite "busy" message rather than a hang.</li>
</ul></div>
<div class="card" id="changes-scale"><h3>Ready for 150 at once</h3><ul>
<li>Each app instance keeps a shared copy of every demo screen and serves the last good copy while it refreshes, so a room opening the same page doesn't send 150 identical queries.</li>
<li>Large screens (the branch map) are pre-compressed. Each instance loads the demo as it starts.</li>
<li>25 connections per instance. App scales 2 to 6 instances, warehouse 1 to 8 clusters.</li>
</ul></div>
<div class="card" id="changes-day"><h3>The day itself</h3><ul>
<li>An <strong>automatic warm-up</strong> inside Snowflake, so no laptop is needed: all 6 app instances, 3 warehouse clusters and the notebook pools are up an hour before the doors.</li>
<li>Session corrected to <strong>13:00 to 17:00</strong>. Before, the lab would have woken at 13:10, after a 1pm start.</li>
<li><strong>Seats stay open for a week</strong>: the end-of-lab step no longer disables attendee seats before 22 Dec.</li>
</ul></div>
<div class="card" id="changes-reach"><h3>Every Barclays account</h3><ul>
<li>The same build, instance range and warehouse ceiling rolled out to all five Barclays accounts (MHUXHG, ZTGETH, TYBRNY, FWGVMS, CIJKFM).</li>
<li>The warm-up and seat changes were applied to MHUXHG only.</li>
<li>Reusable tools and skills for future events: rollout, load tests, browser tests and warm-up (hol-big-room, hol-update-accounts, hol-warm-room).</li>
</ul></div>
</div>
</section>

<section id="how-it-was-tested">
<h2>How it was tested</h2>
<p class="lede">The tests ran on <strong>ZTGETH</strong>, a Barclays account with the same build and 150 seats, and on <strong>UXGBAM</strong>, the facilitator test account. MHUXHG was deliberately kept clean for the event, so it hasn't been load-tested itself: the dress rehearsal below covers that gap.</p>

<h3 id="exec-demo-load-test">Executive demo with the whole room</h3>
<p>150 sessions clicking the same demo stops and pressing the same buttons at the same moment, on UXGBAM and on ZTGETH. It passed every criterion on both:</p>
<div class="table-wrap"><table>
<thead><tr><th>Pass criterion</th><th>Result</th></tr></thead>
<tbody>
<tr><td>Every live screen sees the payment email within 3 minutes</td><td><span class="tag ok">Passed</span></td></tr>
<tr><td>One payment and one email per send window, however many press the button</td><td><span class="tag ok">Passed</span></td></tr>
<tr><td>Demo stops load in under 3 seconds at the 95th percentile</td><td><span class="tag ok">Passed</span></td></tr>
<tr><td>No server errors</td><td><span class="tag ok">Passed</span></td></tr>
<tr><td>At most 10% of assistant questions told "busy"</td><td><span class="tag ok">Passed</span></td></tr>
<tr><td>All investment banking stops render</td><td><span class="tag ok">Passed</span></td></tr>
</tbody></table></div>

<h3 id="room-workload-test">The lab's workloads, 150 attendees (ZTGETH, 10 Dec)</h3>
<p>Every attendee signed in and ran the lab's heavier steps (DE1 Fast-forward, DA1, GOV1, DS1's view and training), 45 at a time. <strong>No errors.</strong></p>
<div class="table-wrap"><table>
<thead><tr><th>Step</th><th>Typical time</th><th>Note</th></tr></thead>
<tbody>
<tr><td>Sign in</td><td class="num">about 1 s</td><td></td></tr>
<tr><td>GOV1 (governance policies)</td><td class="num">22 s</td><td></td></tr>
<tr><td>DS1 feature view</td><td class="num">2 s</td><td></td></tr>
<tr><td>DS1 model training</td><td class="num">72 s</td><td></td></tr>
<tr><td>AI steps (DE1 Fast-forward, DA1 enrichment)</td><td class="num">23 s</td><td><span class="tag watch">Slow tail</span> About 3 to 5% of attendees waited 15 to 30 minutes when all 150 started together. The cause is Cortex AI throughput in the region, not this account.</td></tr>
</tbody></table></div>

<h3 id="browser-tests">Real browsers, like attendees (ZTGETH, 11 Dec)</h3>
<p><strong>First visit:</strong> all 150 seats were signed in and claimed through the welcome form in real Chromium browsers, 15 at a time. All 150 claims saved, with a typical sign-in of 7.7 seconds.</p>
<p><strong>Using the lab:</strong> 149 browsers, 6 at a time, each did 12 random things: modules, search with AI answers, Run checks, messages, raise hand, profile, and all three demo tours including the assistant and live payment. <strong>148 of 149 browsers and 1,768 of 1,776 actions passed</strong>. Only two error responses came back in the whole run (see the note below). All test data was removed afterwards and the seats restored.</p>
<div class="card" id="browser-actions-chart">{bar_chart()}</div>
<div class="table-wrap" id="browser-actions-table"><table>
<thead><tr><th>Action</th><th>Passed</th><th>Typical (p50)</th><th>Slow end (p95)</th></tr></thead>
<tbody>{rows}</tbody></table></div>
<p class="note">None of the 8 failures was the app. Seven were the test script running past the last stop of the short investment banking tour. One was a facilitator broadcast that popped up over a button mid-test. Separately, one sign-in hit a one-off error on Snowflake's own login page (a reload fixes it), and one message call returned a single 503 that worked on retry. The live payment includes about 15 seconds of watching the payment's journey.</p>
</section>

<section id="warm-up-schedule">
<h2>The day: what happens, and when</h2>
<p class="lede">Times are London time on 15 December. Filled dots happen automatically in the account; hollow dots are for a person.</p>
<ul class="timeline">
<li><span class="t">Before 12:00</span><span>Check the account is ready: app running, wake task set. A one-line command, <code>warm_room.sh status</code>.</span></li>
<li class="auto"><span class="t">12:00 Wake</span><span>App kept awake; all <strong>6 app instances</strong> start and each loads the executive demo; <strong>3 warehouse clusters</strong> held for the login rush; notebook pools warmed. On the test account this took under a minute, with the demo loaded within 35 seconds.</span></li>
<li><span class="t">From 12:05</span><span>Confirm 6 of 6 instances and 3 clusters running. If anything didn't fire, <code>warm_room.sh warm</code> does the same by hand.</span></li>
<li><span class="t">13:00 Doors</span><span>Attendees sign in, claim a seat and start. Start the AI steps (DA1, DE1 Fast-forward) in waves, or run GOV1 and the demo alongside them.</span></li>
<li class="auto"><span class="t">14:00 Settle</span><span>The warehouse goes back to scaling with demand and the notebook pools drop to 1 node (running notebooks keep theirs). The app keeps all 6 instances.</span></li>
<li><span class="t">17:00</span><span>Session ends.</span></li>
<li class="auto"><span class="t">17:30 Sleep</span><span>App back to 2 to 6 instances, auto-suspend back on, attendee apps suspended. <strong>Seats stay open.</strong></span></li>
<li><span class="t">22 Dec 17:00</span><span>The week of access ends. Disabling the seats is a manual step: nothing does it automatically.</span></li>
</ul>
</section>

<section id="before-the-event">
<h2>Between now and the event</h2>
<div class="table-wrap"><table>
<thead><tr><th>When</th><th>What</th><th></th></tr></thead>
<tbody>
<tr><td>12 to 14 Dec</td><td><strong>Dress rehearsal on MHUXHG</strong>: on two or three spare seats, sign in and claim, run a module and Run checks, DS1 Fast-forward (starts the ML training pool), and the exec demo with the live payment. Then clear the demo's live payment and restore the seats. It catches anything specific to this account that the ZTGETH tests can't.</td><td><span class="tag todo">Recommended</span></td></tr>
<tr><td>Done 11 Dec</td><td><strong>Lab content frozen</strong>: the 05:00 daily refresh no longer pulls changes from GitHub, so attendees see the 40 modules, 303 steps and 152 checks that were tested. Turn it back on after the event if new modules should appear.</td><td><span class="tag ok">Done</span></td></tr>
<tr><td>By 14 Dec</td><td>Decide whether to pre-compute the slowest AI step so no attendee waits on it, or to run it in waves on the day</td><td><span class="tag todo">Decision</span></td></tr>
<tr><td>15 Dec, after 12:00</td><td><strong>No app deploys.</strong> A deploy resets the instance count to 2 to 6. If one is unavoidable, run the warm-up again straight after.</td><td><span class="tag watch">Rule</span></td></tr>
<tr><td>15 Dec, 12:05</td><td>Confirm the warm-up: 6 of 6 instances and 3 clusters</td><td><span class="tag todo">Check</span></td></tr>
<tr><td>22 Dec</td><td>Disable attendee seats when the week of access ends</td><td><span class="tag todo">Manual</span></td></tr>
</tbody></table></div>
</section>

<section id="risks">
<h2>Known risks and how they're handled</h2>
<div class="table-wrap"><table>
<thead><tr><th>Risk</th><th>Handling</th></tr></thead>
<tbody>
<tr><td>AI steps slow for a few attendees when the whole room starts them together</td><td>Run them in waves, or give attendees GOV1 and the demo while they run. Pre-computing the step removes the wait (decision above).</td></tr>
<tr><td>A last-minute app deploy undoes the warm-up</td><td>No deploys after 12:00; re-run the warm-up if one happens</td></tr>
<tr><td>A one-off sign-in error on Snowflake's login page</td><td>Seen once in 150 sign-ins. The attendee reloads the page.</td></tr>
<tr><td>MHUXHG itself hasn't been load-tested</td><td>Same build and settings as ZTGETH, where all the tests ran; the dress rehearsal covers what's specific to this account</td></tr>
<tr><td>Seats left open after 22 Dec</td><td>Manual disable on 22 Dec (listed above)</td></tr>
</tbody></table></div>
</section>

</main>
<footer><div class="wrap">Prepared 11 December 2026 for the Barclays Tech Directors Lab. Account owner: Gemma McGinlay. All lab and demo data is synthetic, except the investment banking market data. Account state read with the event's admin key pair; test results from the ZTGETH and UXGBAM test accounts.</div></footer>
"""

OUT.parent.mkdir(exist_ok=True)
OUT.write_text(f"""<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="snowflake-source" content="cortex-agent-authored" />
<title>Barclays Tech Directors Lab: event readiness</title>
<script type="application/json" id="snowflake-report-metadata">
{json.dumps(meta, indent=1)}
</script>
<style>{CSS}</style>
</head>
<body>{BODY}</body>
</html>
""")
print(OUT, OUT.stat().st_size)
