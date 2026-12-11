# Banking HOL pack - Hands-on Labs

A modular pack of banking hands-on labs on Snowflake: corporate payments operations, retail banking, the branch network, customer voice and financial crime, and the regulation that ties them together. From Snowflake-managed Iceberg sources to governed AI agents, split into persona pathways so the same pack serves data engineers, analysts, data scientists, payments operations, AI and app builders and governance teams.

The corporate payments data model, dbt project, semantic view and dashboard started life in a 2-hour payments lab by Gemma McGinlay.

> All data is entirely synthetic. No real customer, transaction or bank data is used. Every name, address and account is invented.

## How it mirrors a bank's data platform

| A bank's enterprise platform | In this lab |
|---|---|
| Source data lands centrally in Iceberg | `BANKING_HOL.RAW_DATA`: 9 **Snowflake-managed Iceberg** tables (no external volume needed) |
| End users cannot load data | Attendees (`HOL_PARTICIPANT`) have read-only access to `RAW_DATA` and build in `ANALYTICS` / `AGENTS` |
| Semantic views, agents, MCP and CoWork for business users | Covered by DA2, OPS1, OPS3, AI1, AI2 |
| Search over documents and conversations | AI3 uses a Marketplace Cortex Knowledge Extension; AI5 builds Cortex Search over call transcripts and case notes |
| Strict governance | GOV1 tags, masking and row access; GOV2 lineage and audit |

## Structure

```
setup/          facilitator: provisioning, synthetic data, Iceberg publish, catch-up scripts
core/           shared core for all attendees (C0 data estate tour, C1 Iceberg data product)
vignettes/      39 self-contained modules, each with README.md + .sql
pathways/       persona agendas, half-day template, shorter formats
dbt/            dbt project (runs as a dbt Project on Snowflake)
payments-dashboard/  Streamlit dashboard
guide/          static HTML lab guide (offline fallback for the Lab Companion)
lab-companion/  Lab Companion: React app on Snowflake App Runtime with Check my work
getting-started/  DataOps Live attendee landing page (step1.md)
dataops-integration/  DataOps configure step and wake-schedule reschedule
teardown/       remove everything
docs/           data model, ERD and column dictionary
.cortex/skills/ Cortex Code skills for running, extending and supporting the lab (see below)
.keys/          local only, gitignored: your HOL_COCO_ADMIN private keys
```

## Vignettes

| Code | Vignette | Persona | Min |
|---|---|---|---|
| [DE1](vignettes/de1_iceberg_dbt_pipeline/) | Iceberg + dbt pipeline with Cortex Code | Data Engineer | 60 |
| [DE2](vignettes/de2_dynamic_tables_quality/) | Dynamic Tables + data quality (DMFs) | Data Engineer | 45 |
| [DE3](vignettes/de3_realtime_payments/) | Real-time payments: Snowflake Postgres streamed to Iceberg with Data Mirroring, interactive warehouse, incident detection | Data Engineer | 45 |
| [DE4](vignettes/de4_spark_on_snowflake/) | Spark on Snowflake: a PySpark bronze-silver-gold pipeline (CDC, quarantine, reconciliation) run interactively and as a scheduled batch job, monitored in Monitoring > Spark, with a failed-job alert | Data Engineer | 40 |
| [DE5](vignettes/de5_stages_registries/) | Stages and registries: catalogue evidence files, share a case folder, one inventory of stages and models | Data Engineer | 35 |
| [DA0](vignettes/da0_interactive_report/) | Interactive payments report with Cortex Code, refreshed by an automation | Data Analyst | 30 |
| [DA1](vignettes/da1_aisql_feedback/) | AI SQL on customer feedback (sentiment, AI_AGG themes per RM) | Data Analyst | 45 |
| [DA2](vignettes/da2_semantic_view_analyst/) | One trusted answer on client health (semantic view) | Data Analyst | 90 |
| [DA3](vignettes/da3_branch_network_geo/) | Retail branch network: spatial SQL, H3, closure impact, semantic view and agent | Data Analyst | 45 |
| [OPS1](vignettes/ops1_payments_360_agent/) | Corporate Payments 360 agent in Snowflake CoWork | Payments Ops | 45 |
| [OPS2](vignettes/ops2_alert_triage/) | Alert triage + negative sentiment feed | Payments Ops | 30 |
| [OPS3](vignettes/ops3_cowork_dashboards/) | Snowflake CoWork: charts, Deep Research, automations, documents and an AI dashboard | Payments Ops | 45 |
| [OPS4](vignettes/ops4_impact_tolerance/) | Operational resilience: impact tolerances and a Snowflake Alert that escalates breaches | Payments Ops | 35 |
| [DS0](vignettes/ds0_retail_data_tour/) | Retail data tour for data scientists: labels, features, leakage | Data Scientist | 20 |
| [DS1](vignettes/ds1_attrition_model/) | Attrition model with an experiment, ML Job and the Model Registry | Data Scientist | 45 |
| [DS2](vignettes/ds2_fraud_anomaly/) | Fraud anomaly detection (optional) | Data Scientist | 40 |
| [DS3](vignettes/ds3_model_risk/) | Model risk evidence pack: inventory, validation, challenger, model card, approval | Data Scientist | 40 |
| [AI1](vignettes/ai1_agent_tools/) | Agent with custom (UDF) tools | AI Builder | 45 |
| [AI2](vignettes/ai2_mcp_server/) | Snowflake-managed MCP server | AI Builder | 30 |
| [AI3](vignettes/ai3_knowledge_extension/) | Marketplace knowledge extension instead of Cortex Search | AI Builder | 30 |
| [AI4](vignettes/ai4_aisql_customer_voice/) | AI SQL on customer voice and financial crime evidence | AI Builder | 40 |
| [AI5](vignettes/ai5_cortex_search/) | Cortex Search over transcripts and case notes (optional) | AI Builder | 35 |
| [GOV1](vignettes/gov1_pii_policies/) | Classify, tag, mask and filter PII | Governance | 45 |
| [GOV2](vignettes/gov2_lineage_audit/) | Lineage, audit and trust | Governance | 30 |
| [GOV3](vignettes/gov3_ai_gateway/) | AI governance with Cortex AI Gateway (+ Business Ontology concept) | Governance | 40 |
| [GOV4](vignettes/gov4_data_request/) | UK GDPR: answer a customer's data request from tagged personal data | Governance | 40 |
| [GOV5](vignettes/gov5_protect_at_scale/) | Protect personal data at scale: one masking policy per data type on the tag, with a coverage report | Governance | 40 |
| [GOV6](vignettes/gov6_business_ontology/) | Agree what the bank means with Business Ontology (preview): approved definitions, relationships and links to the data, with a change held for approval | Governance | 50 |
| [APP0](vignettes/app0_plan_an_app/) | Plan an app with Cortex Code and build its data: queue, map locations, fraud network, protected evidence, semantic view | App Builder | 40 |
| [APP1](vignettes/app1_fraud_investigator_app/) | Build, deploy and share a fraud investigator Next.js app on Snowflake App Runtime: map, network, Ask panel, evidence, no Git | App Builder | 70 |
| [APP2](vignettes/app2_how_this_lab_is_built/) | See how this lab was built on Snowflake: content, clips and search in tables, clips described by AI from the video, your own search service and a lab assistant agent | App Builder | 35 |
| [IB1](vignettes/ib1_earnings_call_sentiment/) | Analyst sentiment from Dow 30 earnings calls with AI Functions, Cortex Search and a semantic view | Investment Banking | 45 |
| [IB2](vignettes/ib2_momentum_model/) | Momentum model with walk-forward validation, experiments and the Model Registry | Investment Banking | 45 |
| [IB3](vignettes/ib3_quant_research_agent/) | Quant research agent and an AI dashboard over the predictions and sentiment | Investment Banking | 45 |
| [IB4](vignettes/ib4_holly_research_assistant/) | Holly, a research assistant in Snowflake CoWork over S&P 500 prices, exchange rates, SEC filings and call transcripts; optional Excel step. Ported from Colm Moynihan's Holly quickstart | Investment Banking | 40 |

### Themes
| Theme | Where it shows up |
|---|---|
| **Autonomous Data Engineering**: pipelines that build, monitor and repair themselves | DE1 Cortex Code-generated dbt marts and a nightly task; DE2 Pipeline Builder (public preview) deploying a native task graph, data metric functions; GOV2 a scheduled Cortex Code automation |
| **E2E Real-Time Analytics**: connectivity, transformation, serving | DE3 a live payment feed into Snowflake Postgres, mirrored continuously into Snowflake-managed Iceberg (Data Mirroring, preview), a 1 minute dynamic table, and an interactive warehouse (GA) serving the ops floor; concept notes on Snowpipe Streaming, Elastic Channels and streaming transformations |
| **Business users and AI apps** | OPS1 and OPS3 Snowflake CoWork: governed answers, saved charts, Deep Research, automations, generated documents, and AI dashboards built by Cortex Code (preview); APP0 and APP1 an app planned, built, deployed and shared with Cortex Code from a workspace |
| **Research assistant (Holly)** | IB4 builds a semantic view with verified queries and the `HOLLY` agent over S&P 500 prices, exchange rates, SEC filings and call transcripts, used from Snowflake CoWork and optionally from Excel. The **Holly Research** pathway and the `equity-research-assistant` use case bundle it with its prerequisites; the Investment banking executive tour ends on an **Ask Holly** stop. Ported from the [Holly quickstart](https://www.snowflake.com/en/developers/guides/holly-financial-research-assistant/) and [holly-labs](https://github.com/sfc-gh-cmoynihan/holly-labs) by Colm Moynihan |
| **Executive demo** | Lab Companion > Executive demo: a click-through retail, corporate and investment banking tour on its own `BANKING_DEMO` database (maps, catchments, attrition model, fraud network, fuzzy matching, assistant), built by `LOAD_LAB_DATA('DEMO')` |
| **AI governance** | GOV3 one governed endpoint (Cortex AI Gateway, preview) with model policy, traces and per-user usage; GOV6 Business Ontology (preview) as the business-wide vocabulary, with approved definitions linked to the data |
| **Data governance** | GOV1 classification, tags, masking and row access; GOV2 lineage, access history and the audit pack |

See [pathways/](pathways/README.md) for the half-day agenda and which vignettes each persona runs.

## Install

The Iceberg sources, read-only access and Marketplace extension recreate a regulated bank's platform constraints inside the lab account. Every install ends with the **Lab Companion**, the live lab guide, and the shared **banking-hol-pack** Workspace of notebooks and module files.

| | Any account, including a free trial | Pre-provisioned events |
|---|---|---|
| Who | Anyone with ACCOUNTADMIN, for themselves or a small group | Hands-on lab team, accounts per attendee |
| How | Paste [`INSTALL.sql`](INSTALL.sql) into a Snowsight worksheet, **Run All** | `setup/provision_account.sh`, or DataOps (`dataops-integration/`) |
| Needs | A browser. No laptop, CLI or DataOps | Snowflake CLI, or a DataOps event |
| Wake schedule | `CALL BANKING_HOL.LAB.WAKE_LAB()` on the day | From the event times |

### Start here: install with Cortex Code in Snowsight (no laptop)

1. Sign in to Snowsight as a user with ACCOUNTADMIN.
2. Connect Cortex Code to GitHub, once per account: **AI & ML > CoCo Admin > GitHub**.
   - **Enable** GitHub (it creates `CORTEX_CODE_GITHUB_INTEGRATION`, read-only).
   - **USAGE grants > Manage**: grant it to **ACCOUNTADMIN** (the role you install with).
   - Connect your own GitHub account when Cortex Code asks.
   - If Cortex Code can't read the repository, use **Install on GitHub** to install the Cortex Code app on your GitHub account or organisation.
3. Open Cortex Code from the Snowsight home page and ask: **"Install the hands-on lab from https://github.com/sfc-gh-boconnor/banking_hol_pack using the skill .snowflake/cortex/skills/hol-install/SKILL.md"**.
4. The skill checks your role and AI, explains what it installs, waits for your approval, then installs the lab and creates a test attendee.

No GitHub connector? Run [`START_IN_SNOWSIGHT.sql`](START_IN_SNOWSIGHT.sql), create a Workspace from this repository (**Projects > Workspaces > From Git repository**, API integration `BANKING_HOL_GITHUB`, **Public repository**), and type `/hol-install` in Cortex Code there.

### Or: install with Cortex Code Desktop

1. Clone this repository and open the folder in Cortex Code.
2. In the chat, ask: **"Install the hands-on lab on my account"**. This runs the `hol-one-account` skill (`.cortex/skills/hol-one-account/`).
3. The skill asks which Snowflake connection to use. If you don't have one, it walks you through creating a service user with a programmatic access token, then adding it with `snow connection add`.
4. It asks for a first name and email for a test attendee, explains what will be installed, and waits for your approval.
5. It builds the lab (about 25 minutes) and creates the test attendee with a one-time password you change at first sign-in. It ends with the Lab Companion URL.

No Cortex Code at all? Use the one-script install below.

### Any account (one script)

1. Sign in to Snowsight as a user with ACCOUNTADMIN.
2. Open a new SQL worksheet and paste the whole of [`INSTALL.sql`](INSTALL.sql).
3. Set the role to **ACCOUNTADMIN** and press **Run All**.
4. The last result is the Lab Companion URL. Open it: it shows **Setting up your lab** until the data finishes loading in the background, about 10 minutes later.

The script connects the account to this GitHub repository and installs everything from it: roles, warehouse and database, the lab data, the dbt project, the Lab Companion (built inside Snowflake), the banking-hol-pack Workspace and the executive demo. It gives your own user the attendee role, so you can do the labs yourself. For more people, grant `HOL_PARTICIPANT` to each of them (`setup/03_add_participants.sql`).

**Free trial accounts**
- **AI:** trials start with AI features switched off. Add a credit card (**Admin > Billing**) first: it doesn't end the trial. The script checks and stops with this message if AI isn't available.
- **External access:** trials can't create external access integrations, so three things are skipped and the Lab Companion says so: DE3 (Snowflake Postgres), GOV3 (AI Gateway from a notebook) and DA3's map app. Every other module works.
- **Cortex Search:** on by default. Where it isn't allowed, set `INCLUDE_SEARCH` to `FALSE` in the script before running it, and AI5 shows as optional.

### Pre-provisioned events: CLI or DataOps

#### Before provisioning: create your Cortex Code admin key

Do this first, before you provision any account. The event login (`FACILITATOR`) has `HOL_ADMIN` but not `ACCOUNTADMIN`, so without this key you can't use Cortex Code afterwards to change the app or any of its labs.

1. Make a key pair, once per event (or `local` for your own `provision_account.sh` runs):

   ```bash
   python3 setup/tools/service_key.py keygen <event-slug>   # or: keygen local
   ```

   - **Private key:** `.keys/<event-slug>/hol_coco_admin.pem`. It stays on your laptop, `.keys/` is gitignored, and you should never commit or send it. Back it up in your password manager if you need to.
   - **Public key:** `dataops-integration/service_keys/<event-slug>.pub` for an event. Commit and push it: the event's Configure step reads it from this repo. (`keygen local` keeps it in `.keys/local/` instead.)
2. Provision as below. The first step (`setup/00_service_user.sh`) runs `CREATE OR REPLACE USER HOL_COCO_ADMIN` with that public key, `TYPE = SERVICE`, and grants `ACCOUNTADMIN` and `HOL_ADMIN`.
   - **DataOps:** Configure passes `service_keys/<event-slug>.pub`.
   - **CLI:** `provision_account.sh` uses `--service-key <file>`, or `.keys/local/hol_coco_admin.pub` when that file exists.
   - **No key:** the step is skipped and the lab installs as normal.
3. Sign in, for example from Cortex Code:

   ```bash
   python3 setup/tools/service_key.py connect SFSEHOL-<EVENT>_<ACCOUNT> <event-slug>   # prints the snow command
   python3 setup/tools/service_key.py connections <event-slug>   # one saved connection per event account (your DataOps token)
   ```

How one key reaches every account of an event, and how a facilitator gets in. The provisioning service here is DataOps, but the pattern works with any service that creates one account per attendee from this repo and can list an event's accounts:

```mermaid
flowchart LR
    subgraph Owner["Lab owner's laptop"]
        K["service_key.py keygen &lt;slug&gt;"] --> PEM["PEM (private)<br/>.keys/&lt;slug&gt;/ — gitignored"]
        K --> PUB["Public key<br/>service_keys/&lt;slug&gt;.pub"]
    end
    PUB -- "git push" --> REPO[("Public GitHub repo")]
    subgraph Prov["Provisioning service (e.g. DataOps)"]
        CFG["Per-account setup step<br/>00_service_user.sh"]
        INS["Event's instructor list<br/>(DataOps: hol_event.py instructor)"]
    end
    REPO --> CFG
    CFG -- "CREATE OR REPLACE USER HOL_COCO_ADMIN<br/>same public key" --> A1["Account 1"] & A2["Account 2"] & A3["Account N"]
    subgraph Fac["Facilitator's laptop"]
        INST["service_key.py install &lt;slug&gt; &lt;pem&gt;"] --> CONN["service_key.py connections &lt;slug&gt;"]
    end
    PEM -. "private share<br/>(password manager)" .-> INST
    INS -- "facilitator's own service token<br/>lists the accounts" --> CONN
    CONN -- "snow connection per account<br/>HOL_COCO_ADMIN · SNOWFLAKE_JWT · ACCOUNTADMIN" --> A1 & A2 & A3

    classDef secret fill:#FFE5E5,stroke:#D45B5B,color:#000
    classDef acct fill:#29B5E8,stroke:#11567F,color:#FFF
    class PEM secret
    class A1,A2,A3 acct
```

- **One key pair per event:** every account trusts the same public key, so one PEM opens all of them.
- **The public key travels through the repo:** the provisioning service's setup step (DataOps: Configure) reads it from there. The PEM only moves by private share.
- **A facilitator needs two things:**
  - to be an instructor on the event in the provisioning service, so their own token can list the accounts (DataOps: an API token with `api` scope). Without a provisioning API, pass the accounts with `--accounts`;
  - the PEM, so they can sign in.

`INSTALL.sql` never creates this user. The repo is public, so other people's installs must not get an admin that your key opens. On another laptop (for example a facilitator you gave the PEM to), clone the repo and run `python3 setup/tools/service_key.py install <event-slug> <path-to-pem>`. It checks the key matches the event and puts it in `.keys/<event-slug>/`. To add the user to an account that's already provisioned, run `bash setup/00_service_user.sh <connection> <pubfile>`. To rotate the key, run `keygen <target> --force`, then provision or apply again. Teardown drops the user.

#### Provision

From a clone of this GitHub repo, with a Snowflake CLI connection (ACCOUNTADMIN) to each account:

```bash
./setup/provision_account.sh <connection>                          # about 1 min of setup + 2-5 min app build; data loads in the background
./setup/provision_account.sh <connection> --wait-all               # also wait for the background setup to finish
./setup/provision_account.sh <connection> --with-reference-build   # also pre-builds analytics, semantic views and agents
./setup/provision_account.sh <connection> --service-key dataops-integration/service_keys/<event-slug>.pub   # a specific admin key
```

The script does the minimum from outside the account, then everything else runs inside Snowflake:

0. When a key is given (above), `00_service_user.sh` creates `HOL_COCO_ADMIN` before anything else.
1. Setup SQL (about a minute): `00_admin_provision.sql` (roles, DB, warehouse), `git_repo.sql` (the lab GitHub repo), `11_lab_data_loader.sql`, `04_lab_companion.sql`, `05_wake_schedule.sql`, then the facilitator features (`17_multi_user.sql` to `22_snowday.sql`: multi-user, hackathon, short link, people and slides, onboarding wizard, Snowday).
2. `CALL BANKING_HOL.LAB.DEPLOY_LAB_COMPANION()` (about 2 minutes, on a quiet warehouse): copies the app source from the Git repo, builds it inside Snowflake, deploys it and prints the URL. No Node.js or upload is needed.
3. `EXECUTE TASK BANKING_HOL.LAB.PROVISION_LAB`: a background task that runs `LOAD_LAB_DATA('PROVISION')`, which covers the lab data, Iceberg publish, audit and CoWork packs, dbt project object, executive demo and wake schedule (about 10-15 minutes). The script returns as soon as the task has started.

Attendees who open the Lab Companion before the background setup finishes see a **Setting up your lab** screen, which opens the lab when it's done. To follow it in Snowsight:

```sql
SELECT * FROM BANKING_HOL.LAB.SETUP_SUMMARY;  -- READY, RUNNING or FAILED, with the app URL
SELECT * FROM BANKING_HOL.LAB.SETUP_STATUS;   -- one row per step, with errors
EXECUTE TASK BANKING_HOL.LAB.PROVISION_LAB;   -- restart after a failure (steps are safe to re-run)
```

Accounts are provisioned days ahead, so set the event times to wake the Lab Companion 30 minutes before the start and let it auto-suspend again afterwards:

```bash
LAB_START='2026-12-01 09:30:00 +00:00' LAB_END='2026-12-01 13:30:00 +00:00' ./setup/provision_account.sh <connection>
```

Without them, no tasks are created; run `CALL BANKING_HOL.LAB.WAKE_LAB();` on the day. With DataOps, use [`dataops-integration/`](dataops-integration/README.md), which maps `EVENT_START_DATETIME` / `EVENT_END_DATETIME`. A DataOps event's dates are its whole booking window, so this makes one session for **every** day of it, weekends included. Publish a Snowday with **Compute wake and sleep** ticked (see below), or edit **Facilitator > Admin > Compute > Sessions**, so compute only wakes on your real lab days.

Then set up the lab. The first time someone with `HOL_ADMIN` opens the Lab Companion, it opens the **onboarding wizard** (`/facilitator/onboarding`, `setup/21_onboarding.sql`). It takes the facilitator from first sign-in to ready to welcome attendees, and resumes where they left off:

1. **Create your own lab:** profile and photo, plus a personal `LAB_<USER>` database (kept off the attendee list).
2. **Choose the lab type:** standalone or multi-user (below).
3. **Make a short link** (optional): paste a TinyURL API token (stored in a Snowflake secret only facilitators can use) for a short link on the cards and the projector.
4. **Add your attendees:** a number of seats or a CSV, made 2 at a time, four batches at once. Each batch is recorded, so a closed tab or a failure resumes without making anyone twice, and the live panel says what is being made.
5. **Save the sign-in cards:** PDF (eight to an A4 page, edge to edge with dashed cut lines and the short link in large type), CSV or print. Passwords are shown once and never stored; lost cards are re-issued.
6. **Make sign-in easier** (optional): skip MFA for attendees and helpers for up to 24 hours. Never for anyone holding ACCOUNTADMIN.
7. **Add your helpers** (optional): name, photo, a login and their card to share privately, and how raise hand and messages work.
8. **Plan your Snowday** (optional): the day's agenda (below).
9. **Ready to welcome attendees:** a checklist, the projector QR code and **Start presenting**.

The two lab types:
- **Just me (standalone):** one attendee per account (DataOps events, trials). Grant `HOL_PARTICIPANT` to the attendee's user.
- **Several attendees (multi-user):** a room or hackathon shares the account. Each attendee gets a sign-in with a one-time password and their own database `LAB_<USER>`, so nobody overwrites anyone else's work. Helpers get the helper console. Set up by `setup/17_multi_user.sql`; switch modes later from **Facilitator > Admin**.
  - **Walk-ins:** in **Facilitator > Admin**, **Quick add by number** makes more numbered seats on the day (the numbering carries on), and **Add walk-in** creates a named sign-in on the spot. A CSV import with a `spare` column set to `yes` makes spare seats too. A walk-in signs in, enrols their own MFA and gives their name on the first page (`LAB.CLAIM_SPARE`).
  - **For more than about 100 attendees,** use the wizard and see the `hol-big-room` skill for sizing and troubleshooting.
  - **One shared projector login can't work:** Snowflake requires MFA for every password sign-in, so the first person would tie it to their phone.

`00` accepts the Marketplace terms for the free **Snowflake Documentation** knowledge extension (listing `GZSTZ67BY9OQ4`) and installs it as `SNOWFLAKE_DOCS_CKE`. To use a finance publisher instead (for example Investopedia), request the listing in Snowsight, then update the service name in `ai3.sql` and `ai2.sql`.

For the **Payments Ops** pathway (low-code), also pre-run the catch-up scripts and DA2 so the agent has data to use. See [pathways/](pathways/README.md#catch-up-order-any-vignette-any-time).

Teardown: `(cd lab-companion && snow app teardown --force -c <connection> --role HOL_ADMIN)`, then `snow sql -c <connection> -f teardown/teardown.sql`

## Lab Companion app

Every account gets the **Lab Companion**, a React app on Snowflake App Runtime ([`lab-companion/`](lab-companion/README.md)):

- **Pathways:** the attendee picks a persona and the app orders the modules for them.
- **Instructions:** each module's steps and SQL, generated from this repo.
- **Check my work:** a button per module that validates the objects the attendee actually built.
- **Fast-forward:** builds what earlier modules leave behind, so an attendee can join any module.
- **Progress:** stored in `BANKING_HOL.LAB.LAB_PROGRESS`.
- **Help in the room:** attendees **Raise hand** and message helpers; the **Helper console** (`/facilitator`) shows who is stuck, hands up and messages.
- **Facilitator set-up:** the onboarding wizard above (`/facilitator/onboarding`, **Set-up checklist**).
- **Room warm-up and after-event access:** `setup/05_wake_schedule.sql` wakes the app and warehouse before each session (`ROOM_WARMTH`, `WAKE_LEAD_MINUTES`), settles them after the start and sleeps them after the end. `SETUP_CONFIG SEATS_OPEN_UNTIL` keeps attendee logins open after the event; `CONTENT_REFRESH = FALSE` freezes the lab content on one account. See `setup/tools/warm_room.sh`.
- **Search:** the search box covers steps, diagrams and images, which get an AI description when content loads.
- **Snowday builder:** **Facilitator > Snowday** (`setup/22_snowday.sql`).
  - **Build:** turn chosen labs into a timed agenda for one or more days. Drag blocks into place; breaks, lunch, talks and short quizzes (written with AI from the lab content and approved by the facilitator) fit around them. Warnings flag a day that overruns, a long stretch without a break, or a lab scheduled before one it builds on.
  - **Test:** helpers test it from the Helper console.
  - **Publish:** attendees get an **Agenda** tab, with the block running now and a link to its lab. Publishing can also write the agenda slides, set compute to wake and sleep around each day, and send the agenda to everyone.
  - **Quizzes:** run from the Helper console, with a leaderboard on the projector.
- **Team and slides:** **Admin > Team** holds the facilitator and helpers (job title, photo, login and lab for each helper) and makes a funny **Team poster**. **Slides** shows the opening deck and **Slides > Edit** changes it by chat. The deck is data in Snowflake, so a facilitator can also edit it locally with Cortex Code (images and videos included) and push it with `setup/tools/slides_sync.py`, with no redeploy (the `hol-slides` skill).

The provisioning script prints the app URL at the end.

## Cortex Code skills

`.cortex/skills/` holds skills that Cortex Code uses in this repo. Ask for the task in plain words, or type `/<skill>`. The main ones:

| Task | Skill |
|---|---|
| Provision one account, or run a DataOps event | `hol-one-account`, `banking-hol-event` |
| Admin access for Cortex Code (before provisioning) | `hol-coco-admin-key`, `hol-instructor-key` |
| Push local changes to accounts already provisioned | `hol-update-accounts` |
| Facilitator set-up, Snowday agenda, slides, team poster | `hol-onboarding-wizard`, `hol-snowday`, `hol-slide-editor`, `hol-slides`, `hol-team-poster` |
| A room of 100 to 500 attendees | `hol-big-room`, `hol-warm-room` (warm the app and warehouse before the start, keep seats open after the event, freeze content for one account) |
| Write or review modules safely for shared accounts | `hol-multi-user-safety`, `hol-catchup`, `hol-step-layout` |
| Hackathon mode | `hol-hackathon`, `hol-hackathon-seed` |
| Check for secrets before every push | `hol-secret-scan` |
| Port a Snowflake quickstart as a module, with credit to its author | `hol-module-from-quickstart` |
| Reuse these pieces in another lab project | `lab-kit-reuse` |

## Hackathon mode

On top of the multi-user lab, **Facilitator > Hackathon** turns the lab into a team event: teams with a leader and a shared database, a library of banking briefs, an AI mentor (a Cortex Agent) for every team that knows its brief and members, judging you configure, and a zip of each team's work to deploy in its own account. See [`hackathon/README.md`](hackathon/README.md).

## Attendee start

1. Log in and switch to role `HOL_PARTICIPANT`.
2. Open the **Lab Companion** app (URL or short link from the facilitator's card) and choose your pathway, or follow the **Agenda** tab if the facilitator published one.
3. Open the lab Workspace **banking-hol-pack** (**Projects > Workspaces**, then the **My Workspace** dropdown > **banking-hol-pack**) and the **Cortex Code** sidebar. Each Lab Companion step gives a prompt to paste; the module SQL is a fallback. `INSTALL.sql` and DataOps both create it.
4. Start with C0 (a tour of all the data) and C1 (data scientists start with DS0 instead), then press **Check my work** at the end of each module.

Every attendee script starts with `USE SECONDARY ROLES NONE` so facilitators testing with admin rights see exactly what attendees see.

## Tested

Each module's **Check my work** checks run against a full build. The install is tested from a fresh account with `INSTALL.sql`.

## Credits

Original payments lab, data model and dbt project: Gemma McGinlay. Banking HOL pack: Becky O'Connor. IB1 to IB3 are ported from the [Quant Research and Data Science with CoCo and AI Functions](https://www.snowflake.com/en/developers/guides/quantitative-research-with-ai-functions-and-coco/) guide by Harry Yu, Serena Zou, Constantin Stanca and Dureti Shemsi. IB4 (Holly) is ported from the Holly quickstart and holly-labs by Colm Moynihan; the Holly face image is his from holly-labs.
