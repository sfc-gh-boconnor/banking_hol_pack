---
name: hol-module-from-quickstart
description: "Turn a Snowflake quickstart (snowflake.com/en/developers/guides or quickstarts.snowflake.com) into a new Banking HOL module: seed data, step-by-step README led by Cortex Code prompts, answer-key SQL, Check my work, pathway, and, when needed, a new business type such as Investment Banking. Use when adding a module or a new line of banking from an existing quickstart. Triggers: module from quickstart, new module, port quickstart, investment banking module, quant module, new business type."
---

# New module from a quickstart

A quickstart gives tested SQL, data and a story. This skill reshapes one into a module that fits the pack: small seed data loaded at provisioning, steps an attendee does with Cortex Code, checks the app can run, and safe for many attendees in one account.

Read first: `AGENTS.md` sections **Lab Step Format**, **Prompt Standards** and **Dependencies And Checks** (UK spelling, outcome-led step titles, bold UI labels). The full list of files is in [references/checklist.md](references/checklist.md).

Related skills: `hol-multi-user-safety` (step 6), `hol-catchup` (step 6), `hol-step-clips` (step 7b), `hol-step-layout` (tidy steps), `hol-banking-usecases` (use cases from modules), `hol-architecture` (diagram lane), `hol-update-accounts` (push to live accounts).

## Workflow

### 1. Choose and read the quickstart

- If the user has no URL, search with `web_search` (for example "Snowflake quickstart quantitative finance") and offer the best 3 to 5 with one line each.
- Fetch the guide with `web_fetch`, and its GitHub repo if it links one (setup SQL, notebooks, data files).
- Write down for the user:
  - **Story:** the business question and persona.
  - **Objects:** databases, schemas, tables, stages, views, procedures, notebooks, agents, Streamlit apps and semantic views it creates.
  - **Data:** where it comes from and how big it is.
  - **Features:** Cortex AI, ML, Snowpark, notebooks, Marketplace, external access and so on.
- **Flag blockers** for event accounts:
  - Marketplace listings that need a consumer request;
  - very large data (for example billions of trades): plan a scaled-down seed;
  - external access or network rules;
  - features or regions the event accounts may not have;
  - licence: the source repo must allow reuse. Credit and link the quickstart in the module.

**STOP:** confirm the quickstart and the scope (which parts become steps, which are left out).

### 1b. Modernise

Quickstarts age fast. Before mapping, list what to bring up to date, and agree it with the user:

- **Models:**
  - Replace pinned old models (for example `claude-4-sonnet`, `claude-3-5-sonnet`) with the pack's current default (`claude-sonnet-4-6`, as in `askSlidesModel`). Check availability in the event region.
  - Prefer the current AI Functions (`AI_COMPLETE` with structured output, `AI_CLASSIFY`, `AI_AGG`, `AI_SENTIMENT`) over hand-rolled JSON prompts where they fit.
- **Build with Cortex Code:** the pack's modules are led by Cortex Code prompts, in Snowsight or the desktop app. Turn notebook paths and copy-and-paste SQL into prompts, and keep the quickstart's code only as each step's fallback `sql` block. Reuse the prompt style of the existing modules (`AGENTS.md` **Prompt Standards**).
- **Snowsight navigation:**
  - Replace old navigation (for example **Projects > Notebooks**, standalone notebooks with warehouse runtime) with the current one: Workspace notebooks on the lab's notebook pool, **AI & ML > Agents**, Snowflake Intelligence, and so on.
  - Check each `Where:` line against the live UI on a test account.
- **Roles and objects:**
  - Replace the quickstart's `ACCOUNTADMIN`, own database, role and warehouse (for example `FSI_DEMO_DB`, `FSI_DEMO_ROLE`, a LARGE warehouse) with the pack's: `BANKING_HOL` source data, build schemas rewritten to `LAB_<USER>`, `HOL_PARTICIPANT`, and the lab warehouse.
  - Everything an attendee can't do as `HOL_PARTICIPANT` moves to provisioning.
- **Current syntax:** check `CREATE AGENT`, `CREATE SEMANTIC VIEW`, `CREATE CORTEX SEARCH SERVICE` and the Model Registry calls against the docs (`snowflake_product_docs`), and fix deprecated options.

### 1c. Workspace folder and helper files

- If attendees need starter files (a notebook, a Python helper, a YAML), put them in the module folder `vignettes/<prefix><n>_<slug>/`. The workspace reset in `setup/11_lab_data_loader.sql` copies `vignettes/` into the shared lab Workspace (`setup/14_workspace.sql`), so a new module's folder arrives there without extra wiring.
- Starter notebooks go in `notebooks/` (also copied into the Workspace) and must use the pack's notebook pool (`NOTEBOOK_POOL`, rewritten per user by `scopeText`).
- Reference the files in steps by their Workspace path, so attendees can open them in **Projects > Workspaces**.

### 2. Map it to the pack

Agree with the user (`ask_user_question`):

- **Code and folder:**
  - Use an existing prefix (`de`, `da`, `ds`, `ops`, `ai`, `app`, `gov`) and the next free number, for example `ds4`.
  - Or a new prefix, for example `ib` for investment banking. A new prefix must be added to `ORDER` and `PERSONA_OF` in `lab-companion/scripts/sync-content.mjs` and to `order` in `guide/build_guide.py`, or ordering, track lookup and the guide build break.
- **Persona and time:** the persona and a time estimate (45 min is typical).
- **Prerequisites:** which modules come first.
- **Business type:** Retail, Corporate, Every business, or a **new** one (for example "Investment Banking"): step 3b.
- **Pathways:** which pathway(s) in `core/pathways.json` get the code, or whether to add a new pathway.

**STOP:** confirm the mapping.

### 3. Data

- Build a **small** seed that tells the same story, sized so the load takes seconds, not minutes, at provisioning across many accounts. Scale down, or generate it synthetically in SQL (`GENERATOR`, `UNIFORM`, `RANDOM` with a fixed seed so the checks are stable).
- Put files in `data/<area>/`, and the loader in `setup/NN_<area>_seed.sql`. Use the next free number, written in standalone `BANKING_HOL` form, and make it idempotent (`CREATE OR REPLACE`, or `IF NOT EXISTS`).
- Add a step row to `LOAD_LAB_DATA` in `setup/11_lab_data_loader.sql` (scope `ALL,PROVISION`, the same pattern as its neighbours).
- Shared, read-only source data lives in `BANKING_HOL` and is shared by every attendee. What the attendee **builds** goes in a build schema, which gets rewritten to `LAB_<USER>` (step 6).

### 3b. New business type (only if agreed in step 2)

Add it everywhere the closed set of business types is defined:

- `lab-companion/lib/use-cases.ts`: the `BUSINESS` set.
- `lab-companion/lib/content.ts`: the business type union, and the `demo.tour` type if the new business gets a demo tour.
- `lab-companion/lib/regulations.ts`: the business key, with regulations relevant to it (for investment banking, for example FRTB, MiFID II, Basel market risk). Write these to match the existing entries.
- `lab-companion/lib/data-map.ts`: tag its data products for the Data map page.
- `lab-companion/lib/use-cases.json`: at least one use case for the new business, built from the new module(s) (`hol-banking-usecases`).
- `pathways/README.md`: describe the business and its agenda.

Then search the app for the existing type names to catch hard-coded lists: `grep -rn "\"Corporate\"" lab-companion/lib lab-companion/components lab-companion/app`.

### 3c. An executive demo tour for the new business (optional, first done for IB: `ib`)

The demo never reads lab objects at query time and must work before any attendee has run the module.

- **Build its own data:** a `setup/12<x>_demo_<area>.sql` that copies the module's source data into `BANKING_DEMO.<SCHEMA>`, precomputes what each stop shows into `BANKING_DEMO.INSIGHTS.DEMO_*`, and trains any model into `BANKING_DEMO.ML` (reuse the module's caller's-rights training procedure; grant it to `HOL_ADMIN`). Use precomputed AI results, not live AI calls, at build time.
- **Rebuild-safe:** `12a` drops `BANKING_DEMO` on every **Rebuild**, so the script creates every schema and object it uses, and grants SELECT and USAGE to `HOL_PARTICIPANT` itself.
- **Loader row:** `DEMO,DEMO_PROVISION`, before `12d` if the assistant gets a tool on its semantic view. (`CREATE AGENT` doesn't check that a semantic view exists, so an older loader running the new 12d does no harm: the tool just fails.)
- **The assistant:** add the semantic view and a `<Area>Analyst` tool, a routing line and sample questions in **both** `12d` and `12e` (12e re-creates the agent where search is on).
- **Stops:** a query set per stop in `lib/demo.ts` `STOP_QUERIES` (keys are free strings, for example `ib-sentiment`), a component per stop and a `Stop[]` in `components/demo/tour.tsx`, then add it to `TOURS`. The tour switcher, the start tour and the end-of-tour button read `TOURS`.
- **Closed lists to widen:** `lib/demo-stops.ts` (`DEMO_STOPS`), the `demo.tour` union in `lib/content.ts` and `lib/regulations.ts`, and the use case's `demo` link in `lib/use-cases.json`.
- **Footer:** the demo footer says the data is synthetic. A tour on real data (for example Snowflake Public Data) needs its own footer naming the source.
- **Real data traps:** check prices for stock splits before computing returns (Snowflake Public Data's closes are not split-adjusted: NVDA's 10-for-1 looks like -90% in a day), and let the tour's words come from the numbers, not from what you hoped the signal would show.
- **Older apps:** an app built before the new tour skips a use case whose `demo` link names an unknown tour until it is redeployed, so push content and redeploy together.
- **Tests:** `__tests__/lib/demo.test.ts` (stops and use-case links) and `__tests__/api/demo.test.ts` (one query set per instance for a room).

### 4. Write the module

`vignettes/<prefix><n>_<slug>/README.md`:

- First line `# <CODE>: <Title>`, then the two-column metadata table (**Persona**, **Time**, **Prerequisites**, optional **Optional**), using an existing module as the model (for example `vignettes/da4_ors_travel_matrix/README.md`).
- Sections: `## Business question`, `## What you'll build`, `## Steps`, `## Check your work`, `## In your bank`.
- **Steps:**
  - Each step is a `### Title`, plus `Where:` and `Expect:` lines, and optionally `Check:`, `Paste:`, `Media:` and `Explainer:`.
  - At most one ```` ```prompt ```` block (the Cortex Code prompt; every module must be led by prompts) and one ```` ```sql ```` block per step.
  - Turn the quickstart's SQL into prompts that ask Cortex Code to build the thing, and keep the SQL as the fallback block.
- **Credit (required):**
  - Add a `| **Based on** | [<guide title>](<developer guide URL>) by <authors> |` row to the metadata table, after **Prerequisites**. The module page shows it as "Based on the Snowflake developer guide ..." (`basedOn` in `scripts/sync-content.mjs`).
  - Name the authors from the guide's byline, and repeat the link with the authors in **In your bank**, saying what changed in the port.
  - Add the credit to `pathways/README.md` where the pathway names its source.

`vignettes/<prefix><n>_<slug>/<code>.sql`: the answer key, in standalone `BANKING_HOL` form, which runs top to bottom on a fresh account.

### 5. Check my work

In `lab-companion/lib/checks.ts`:

- Add `CHECKS["<CODE>"]`. Each check is one read-only `SELECT`/`WITH`/`SHOW`/`DESC` returning `OK` and `DETAIL`. Use the helpers (`exists`, `rows`, `show`, `showExact`).
- Use `asCaller` for objects in the attendee's own database, and `byUser: true` with a `?` bind for query-history checks.
- Add `PREREQS["<CODE>"]` for the data and objects it needs from earlier modules.
- Every `Check:` id in the README must exist here (the sync fails otherwise).

### 6. Safe for one account, many attendees

Follow `hol-multi-user-safety`:

- **Built objects:** they go in a schema in `BUILD_SCHEMAS` (`lab-companion/lib/lab-scope.ts`). If you add a schema, also create it per user in `setup/17_multi_user.sql` and update `__tests__/lib/lab-scope.test.ts`.
- **Account-level objects:** objects that can't be per user (for example an account-level demo) go in `SHARED_OBJECTS` or `SHARED_MODULES`.
- **Dependencies:** if the module builds on another module's output, add a catch-up (`hol-catchup`):
  - a `setup/catchup/<name>.sql` script;
  - a `catchups.json` entry;
  - the name on the allow-list in `setup/11b_catchup_runner.sql`;
  - a Fast-forward first step.

### 7. Pathways, architecture, guide

- Add the code to pathway(s) in `core/pathways.json`, and update the agenda prose in `pathways/README.md`.
- If the module adds a data product, add a lane in `core/architecture.json` and talking points in `core/C2_data_product_tour.md` (`hol-architecture`).

### 7b. Step clips

For UI-heavy steps (opening a notebook, Agent Studio, Snowflake Intelligence, Model Registry), record clips with `hol-step-clips`:

- Playwright recordings against a test account (`media/config.json`, `media/record.mjs`), into `media/clips/`.
- Each step gets a `Media: <file> | <caption>` line.
- Record **after** the module works end to end on the test account, so the clips show real objects.

### 8. Validate

```bash
cd lab-companion && node scripts/sync-content.mjs     # parses every module; fails on bad check ids, media, explainers
npx tsc --noEmit && npx vitest run
cd .. && python3 guide/build_guide.py
```

- Run the seed and the answer key on a **test** account (a confirmed connection, never a default), then the module's checks: all should return `OK`.
- Run it again as a second attendee in a multi-user account, to prove nothing collides.
- Load the content with `CALL BANKING_HOL.CONTENT.LOAD_CONTENT()`. No redeploy is needed for content. Code changes (business type, checks) need `snow app deploy` (`hol-update-accounts`).

**STOP:** show the results. Commit only when the user asks, and run `hol-secret-scan` before any push.

## Traps seen before (first port: IB1-IB3 from the quant research quickstart)

- **AI cost at scale:**
  - Don't score a whole history in every account at provisioning: each DataOps attendee has their own account.
  - Score it once on a test account (a `setup/tools/*_score_*.sql`), ship the results as a small CSV in `data/<area>/`, and have attendees score one live slice.
  - Score only the text that matters. Extracting the analysts' paragraphs cut each call by about 80%.
- **AI_SENTIMENT reads 2,048 tokens.** Longer text returns NULL, so pass `LEFT(text, 6000)`.
- **Structured output:** use `AI_COMPLETE(... response_format => {...})` instead of asking for JSON in the prompt.
- **Python procedures that call the Model Registry:** pin `snowflake-ml-python==2.9.0` (as `setup/ml_reference` does) and include `scikit-learn` for XGBoost. An unpinned version fails at `log_model` with "Packages not found".
- **Shared model training:** a caller's-rights procedure in the shared schema (`BANKING_HOL.MARKETS.IB_TRAIN_MOMENTUM(<ml schema>)`) serves the answer key and the Fast-forward catch-up. Models land owned by the attendee's role.
- **Snowflake SQL:** no named `WINDOW` clauses; don't mix comma joins with `JOIN ... ON` that refers to the comma-joined table.
- **Ranks for agent tools:** make them unique. Tied predictions collapse "bottom N".
- **Search text:** put the context (company, date, score) into the searched column, so results say which record they came from.
- **Loader order:** a seed's `COPY INTO` can't read files the loader copies afterwards. Split it into a second script (`23b_*`) after the `COPY FILES` row.
- **Multi-user test without real users:** create `LAB_<KEY>` and `HOL_U_<KEY>` as `ensure_lab` does, run `scope_for_user.ts <USER> --module <CODE>` output as that role, export checks with `--checks`, then drop both.
- **JSON in the repo is hand-formatted** (`architecture.json`, `use-cases.json`). Make targeted text edits, not `json.dump`.

### Second port: IB4 from Holly (Colm Moynihan)

- **The paid listing isn't needed.** The free Snowflake Public Data listing the pack installs (`SNOWFLAKE_PUBLIC_DATA_FREE`) has SEC filing text (`SEC_CORPORATE_REPORT_ITEM_ATTRIBUTES` joined to `SEC_CORPORATE_REPORT_INDEX` on `ADSH`), transcripts and adjusted prices. Check the free listing before asking anyone to subscribe.
- **Large search indexes are built once, at provisioning.** The Dow 30's filings since 2025 are about 300 million characters, and four stocks are about 30 million. Build the search services in `BANKING_HOL.MARKETS` (not a build schema), grant USAGE to `HOL_PARTICIPANT`, and have attendees build what's quick and theirs (semantic view, agent). IB1 already teaches building a search service.
- **Chunk the text, and prefix every chunk** with company, form or event, and date (`SPLIT_TEXT_RECURSIVE_CHARACTER(text, 'none', 2000, 200)`). Whole filing items are too long to retrieve well.
- **Public Data quirks:**
  - Transcripts come in `RAW` and `SPEAKERS_ANNOTATED` versions: keep one per event.
  - Alphabet is `GOOG` in transcripts but `GOOGL` elsewhere.
  - Fiscal period and year can be the text `'None'`: use `NULLIF(TO_VARCHAR(x), 'None')`.
  - Use the `*_adjusted` price variables for anything over time.
- **Agents in CoWork.** Without a CoWork object (`SHOW SNOWFLAKE INTELLIGENCES` is empty), attendees see every agent they can use, including their own in `LAB_<USER>.AGENTS`. With one, only added agents show, so use **Preview in Snowflake CoWork** from **AI & ML > Agents**. Don't use the deprecated `SNOWFLAKE_INTELLIGENCE.AGENTS` schema for attendee agents.
- **"Used the agent" checks:** `GET_AI_OBSERVABILITY_EVENTS('BANKING_HOL', 'AGENTS', '<NAME>', 'CORTEX AGENT')` with `byUser: true`. `scopeText` rewrites the database argument for build schemas (rule 8), so it reads the attendee's own agent.
- **Verified queries in DDL:** `AI_VERIFIED_QUERIES (name AS (QUESTION '...' SQL '...'))` after `COMMENT`, with the SQL over the logical tables as `__<alias>`. Check them with `DESC SEMANTIC VIEW ... WHERE "object_kind" = 'AI_VERIFIED_QUERY'`.
- **New files on a branch aren't on GitHub yet:** `PUT` a new `data/` file to the stage by hand before running its seed on a test account, and load content with the steps of `load_local_content.sh`. The test account's 05:00 refresh reverts the content to `main` the next morning.

## Stopping points

- After step 1 and 1b: quickstart, scope and modernisation confirmed.
- After step 2: code, business type and pathway confirmed.
- After step 8: validation results shown, before commit, push or any account change.

## Output

The new module folder, seed and loader, checks, pathway changes, the new business type if added, validation results, and the quickstart credited.
