# APP1: Build and ship the fraud investigator app

| | |
|---|---|
| **Persona** | App Builder |
| **Time** | ~70 min |
| **Prerequisites** | APP0 (everything in `BANKING_HOL.APPS`), or press **Fast-forward** on this page (`setup/catchup/app_foundation.sql`). Snowflake App Runtime (not on trial accounts). No Git account or laptop install needed. |

## Business question
> Can someone who isn't a full-time developer turn the APP0 plan into a working, governed web app that investigators use today: a queue, a map, a network of who they're linked to, the evidence and a place to ask questions, without a Git account, a laptop install or a deployment pipeline?

## What you'll build
- A Next.js app in your private workspace, written step by step with Cortex Code: a review queue and a case file with the evidence, a map, a network graph, the case notes with an AI summary, an Ask panel and Confirm / Not our customer / Escalate buttons
- The deployed app `BANKING_HOL.APPS.FRAUD_INVESTIGATOR` on Snowflake App Runtime, at its own URL, shared with restricted investigators
- Decisions saved to `APPS.MATCH_DECISIONS` with the name of the investigator who made each one, and case notes masked for anyone who isn't a full investigator

## Steps
### Check the investigation data is ready
```sql
USE SECONDARY ROLES NONE;
SELECT (SELECT COUNT(*) FROM BANKING_HOL.APPS.FRAUD_REVIEW_QUEUE) AS MENTIONS,
       (SELECT COUNT(*) FROM BANKING_HOL.APPS.CASE_LOCATIONS) AS PLACED,
       (SELECT COUNT(*) FROM BANKING_HOL.APPS.FRAUD_NETWORK_EDGES) AS LINKS,
       (SELECT COUNT(*) FROM BANKING_HOL.APPS.CASE_EVIDENCE) AS EVIDENCE;
```
**Tip:** if this fails, press **Fast-forward** at the top of this page. It builds everything APP0 does in about a minute.
Expect: about 300 mentions, 300 placed, 1,500 links and 560 evidence items

### Bring in your plan
Where: **Projects > Workspaces**, **My Workspace**
1. In your APP0 Cortex Code session, press **Copy** under the plan.
2. In **My Workspace**, select **+ Add new > File** and name it `fraud_investigator_plan.md`.
3. Paste the plan into the file.
**Tip:** skipped APP0? Copy the ready-made plan from `vignettes/app0_plan_an_app/fraud_investigator_plan.md` in the lab repository instead.
Expect: `fraud_investigator_plan.md` at the top of My Workspace, with the screens, actions and data from APP0

### Create a Next.js app in your workspace
Where: **Projects > Workspaces**, your private workspace (**My Workspace**)
Media: app1_create_app.mp4 | My Workspace > + Add new > Next.js App > name the folder fraud_investigator
1. Open **Projects > Workspaces** and pick **My Workspace**.
2. Select **+ Add new > Next.js App**, and name the folder `fraud_investigator`.
3. Wait until `app.yml` and `package.json` appear in the folder (a few seconds), then open `app.yml` and `app/page.tsx`.
**Tip:** this is a full web app (Next.js, React, TypeScript) that Snowflake builds and runs for you. Your workspace is private and Snowflake keeps its files, so there's no Git step. `app.yml` already names the app `FRAUD_INVESTIGATOR` after the folder; the next step points it at `BANKING_HOL.APPS`.
Expect: a folder with `app.yml`, `package.json`, `app/page.tsx` and `lib/snowflake.ts`

### Show the review queue
Media: app1_write_queue.mp4 | Open app/page.tsx, then paste the prompt into the Cortex Code panel
Paste: the Cortex Code panel in the workspace (the **CoCo** icon at the lower right)
```prompt
We're building the app in fraud_investigator_plan.md in My Workspace, one screen at a time: read it first and follow it, but where this prompt names a table or column, use that. In the fraud_investigator Next.js app, set app.yml to deploy as FRAUD_INVESTIGATOR to database BANKING_HOL, schema APPS, warehouse BANKING_WH, with external_access_integrations BASEMAP_ACCESS_INTEGRATION, label "Fraud Investigator". Replace the welcome page with a fraud investigator screen: a dark header with the title and tabs To review / Suggested match / No match (SUGGESTED = REVIEW, MATCH, NO_MATCH in BANKING_HOL.APPS.FRAUD_REVIEW_QUEUE, with how many have no decision yet in BANKING_HOL.APPS.MATCH_DECISIONS), and on the left the queue for the chosen tab: NAME_AS_WRITTEN, SOURCE, TOWN, SCORE and a "fraud history" tag when CANDIDATE_FRAUD_CASES > 0, undecided first. Keep the tab and the selected MENTION_ID in the URL. Query on the server with the snowflake client from lib/snowflake.ts and bind parameters. Use a warm paper background, navy ink and Snowflake blue #29B5E8.
```
**Tip:** start a **New chat** in the Cortex Code panel for this app and keep using it for every step. If Cortex Code shows a plan and asks whether to proceed, reply "Proceed". If your account has no `BASEMAP_ACCESS_INTEGRATION` (ask the facilitator), leave that part out: Preview won't start with an integration your role can't use, and the map in a later step still works without it.
Expect: Cortex Code edits `app.yml`, `app/page.tsx` and adds a data file under `lib/`

### Preview it
Where: the **Preview** button at the top of the workspace
Media: app1_preview_queue.mp4 | Preview > the queue loads on the right
1. Select **Preview**. The first start installs the packages and takes a minute or two.
2. Switch between the tabs and select a mention.
**Tip:** the preview is yours alone, and it reloads as Cortex Code edits the files. It runs everything with your own role: the person-by-person access comes in when you deploy. If a page says **This page couldn't load**, open **Logs** at the bottom of the preview, copy the error and paste it to Cortex Code with "please fix this".
Expect: the header with 62 to review, 166 suggested matches and 72 no match, and the queue on the left

### Open a case
Media: app1_case_view.mp4 | Paste the prompt, then select a mention in the preview
```prompt
When a mention is selected, show its case file to the right of the queue: the source and NAME_AS_WRITTEN large, the SCORE as a big number, three evidence boxes (date of birth, town and name: what the mention says against our candidate, green when DOB_MATCH, TOWN_MATCH or NAME_SIM >= 90), the best candidate's name and city, and their cases from BANKING_HOL.RAW_DATA.RB_FRAUD_CASES with the total loss. Add an optional note and buttons Confirm match, Not our customer and Escalate that save CONFIRMED, REJECTED or ESCALATED to BANKING_HOL.APPS.MATCH_DECISIONS with a server action. Record DECIDED_BY as the signed-in user: run SELECT CURRENT_USER() with the caller's-rights client (withCaller from lib/run-as.ts), not the app's own client. Show who decided and keep the case on screen after saving.
```
**Important:** the app saves with its own rights, because investigators can't write to `MATCH_DECISIONS` directly. It still records the investigator, not the app: it asks Snowflake who is signed in with the viewer's own rights.
Expect: the case file with the evidence boxes and three buttons; pressing **Escalate** shows "Escalated by" your user name

### Put it on a map
Media: app1_map.mp4 | Paste the prompt, then look at the map under the case file
```prompt
Under the case file, add a map panel "Where they are" from BANKING_HOL.APPS.CASE_LOCATIONS for the selected mention: the mention's town (red diamond), the candidate's home (blue ring), their home branch (navy square) and its 10-minute drive catchment from BANKING_HOL.RETAIL.BRANCH_ISOCHRONES (PROFILE 'driving-car', MINUTES 10, as ST_ASGEOJSON(...)::VARCHAR) as a dashed outline, and the H3 hexagons around the home (H3_GRID_DISK of HOME_H3_CELL, 4 rings, with ST_ASGEOJSON(H3_CELL_TO_BOUNDARY(...))::VARCHAR) shaded by how many customers in BANKING_HOL.RAW_DATA.RB_CUSTOMERS live in each. Draw it as SVG with Web Mercator maths and no new packages, over Esri World_Light_Gray_Base tiles from server.arcgisonline.com. If a tile fails to load, hide the tiles and say "Drawn from Snowflake data". Add a small legend with the distance and drive time.
```
**Tip:** the Esri tiles reach the browser through `BASEMAP_ACCESS_INTEGRATION`. On an account without it, the same map draws from your Snowflake data alone.
Expect: a map with the hexagons around the candidate's home, the dashed catchment, the branch and a dotted line to the mention's town

### Show who they're linked to
Media: app1_network.mp4 | Paste the prompt, then select a dot in the network
```prompt
Next to the map, add a panel "Who they're linked to": the selected mention's network from BANKING_HOL.APPS.FRAUD_NETWORK_EDGES (SOURCE, TARGET, EDGE_TYPE, AMOUNT_GBP), two hops out from the MENTION_ID, plus the controllers and devices behind any mule account reached, at most 80 links, with node labels and types from FRAUD_NETWORK_NODES. Draw it as SVG with a small force layout written in the component (no new packages), the mention in the middle, a colour per NODE_TYPE and a legend. Selecting a dot shows its label, detail, amount in pounds and its links in plain words (paid, moved money on to, lives near).
```
Expect: the mention linked to its candidate, and on to their cases, SARs or neighbouring scam victims; selecting a dot lists its links

### Read the evidence
Media: app1_evidence.mp4 | Paste the prompt, then press Summarise with AI
```prompt
Below the map and network, add "The evidence": the candidate's case notes, SARs and complaints from BANKING_HOL.APPS.CASE_EVIDENCE (EVIDENCE_TYPE, REF_ID, EVIDENCE_TS, TOPIC, TEXT), newest first, loaded from an API route that reads them with caller's rights (withCaller), so masking applies to whoever is looking. Say "read with your access", and when TEXT is '[restricted: full investigators only]' show it in grey italics. Add a "Summarise with AI" button: read the same evidence with caller's rights, then summarise only what the viewer could read with AI_COMPLETE('claude-sonnet-4-5', ...) in three plain-English bullet points, passing the text as a bind parameter.
```
**Important:** the summary is built from what the viewer can read. A restricted investigator's summary can't reveal a note they aren't allowed to see.
Expect: the case note in the panel and, after **Summarise with AI**, three bullet points about what happened and how much was lost

### Ask about the investigations
Media: app1_ask.mp4 | Paste the prompt, then press one of the suggested questions
```prompt
At the bottom, add "Ask about the investigations": a question box and three suggested questions. An API route sends the question to Cortex Analyst with snowflake.fetch('/api/v2/cortex/analyst/message', POST) and semantic_view BANKING_HOL.APPS.SV_FRAUD_INVESTIGATIONS, then runs the SQL Analyst returns with caller's rights (limit 50 rows). Show Analyst's words, the result as a small table and the SQL in a collapsible section. If Analyst can't be reached in the preview, show "The Ask panel needs the app to be deployed".
```
**Tip:** in the preview the Ask panel says it needs the deployed app: Cortex Analyst's API only accepts the deployed app's own sign-in. You'll try it after the next step.
Expect: the Ask panel with three suggested questions (and, in the preview, the "needs the app to be deployed" message)

### Make it easy to use
Media: app1_easy_to_use.mp4 | Paste the prompt, then hover over the map and the network in the preview
```prompt
Make the fraud investigator easier to use. 1) The queue on the left scrolls on its own, inside its own panel, so the case stays in view. 2) Under the match score, add "Why this score": 50 points if the date of birth matches, 20 if the town matches, plus 0.3 x name similarity, with this mention's points for each, and a line saying MATCH is 75 or more, REVIEW 45 to 74 and the investigator decides. 3) Give the map and the network the full width of the case view, one above the other, at least 420 px tall. Make the map legend small and collapsible so it never covers the map, and explain the hexagons as "how many of our customers live in each H3 cell". 4) Add hover tooltips: each hexagon shows its customer count, each point its name and what it is, each network dot its label, type and amount, and each link what it means. 5) Case notes, SARs and complaints are markdown: show them formatted (bold, line breaks, lists), not with ** symbols, and do the same for the AI summary. Keep everything else as it is.
```
**Tip:** check it in **Preview** at a narrow and a wide window. Ask for any other change in plain English, the same way.
Expect: the queue scrolls on its own, a "Why this score" breakdown, a full-width map with a small legend, tooltips on hover, and case notes without ** symbols

### Deploy it
Where: the **Deploy** button at the top of the workspace
Media: app1_deploy_app.mp4 | Deploy > wait for the build > open the app URL
1. Select **Deploy** at the top right. Snowflake builds the app and starts it, which takes about two minutes; **Build logs** shows the progress.
2. Open the app at its URL and sign in to Snowflake when asked.
3. Ask one of the suggested questions in the Ask panel.
**Tip:** the URL stays the same each time you redeploy. The deployed app runs each person's evidence and Ask queries with their own access.
Expect: the app at its own URL, "Signed in as" your user name, and an answer in the Ask panel, such as total fraud loss by type with APP scams first
Check: app1_app

### Record a decision in the live app
1. In the deployed app, select a mention in **To review**.
2. Add a note and press **Confirm match**, **Not our customer** or **Escalate**.
Expect: "Confirmed as a match", "Not our customer" or "Escalated" by your user name, and the tab's count goes down by one
Check: app1_decisions

### Share it with restricted investigators
```sql
GRANT USAGE ON APPLICATION SERVICE BANKING_HOL.APPS.FRAUD_INVESTIGATOR TO ROLE HOL_RESTRICTED;
SHOW GRANTS ON APPLICATION SERVICE BANKING_HOL.APPS.FRAUD_INVESTIGATOR;
```
**Tip:** sharing grants USAGE on the app only. Anyone with that role can use it, without access to your workspace, its code or the tables behind it.
Expect: a USAGE grant to `HOL_RESTRICTED` on `FRAUD_INVESTIGATOR`
Check: app1_shared

### See it as a restricted investigator
```sql
ALTER USER SET DEFAULT_ROLE = HOL_RESTRICTED;
```
1. Reload the deployed app and open the same mention. The case notes now say `[restricted: full investigators only]`, and **Summarise with AI** says there is nothing it may summarise.
2. Then go on to the next step to set your default role back.
**Important:** the app runs each person's queries with their default role, so the same app shows different evidence to different people. Nothing in the app checks roles: the masking policy from APP0 does it.
Expect: masked case notes in the deployed app

### Set your role back
```sql
ALTER USER SET DEFAULT_ROLE = HOL_PARTICIPANT;
```
Expect: the full case notes again when you reload the app

### Check it against the plan
```prompt
Compare the fraud_investigator app with fraud_investigator_plan.md in My Workspace. List what the plan asked for that the app doesn't do yet, and anything the app does that the plan didn't mention. Don't change any files.
```
**Tip:** anything missing is your next prompt. Ask for it in plain English, check it in **Preview**, then **Deploy** again.
Expect: a short list of what matches the plan and what's left to do

## Check your work
`BANKING_HOL.APPS.FRAUD_INVESTIGATOR` is running and shared with `HOL_RESTRICTED`, and `APPS.MATCH_DECISIONS` holds at least one decision made in the deployed app.

## In your bank
| | Streamlit in Snowflake | Snowflake App Runtime |
|---|---|---|
| Best for | dashboards and analyst tools in Python | custom web apps: workflows, maps, graphs, many screens |
| Built with | Python | Next.js (TypeScript) or Python |
| Per-person access | caller's rights | caller's rights, as here |

Here the app is built and deployed from a private workspace with no Git. A team would move it to a Git-backed or shared workspace for review before production. A reference version is in `reference/`, and `app1.sql` deploys it.
