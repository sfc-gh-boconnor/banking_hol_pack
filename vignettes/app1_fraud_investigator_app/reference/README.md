# Fraud Investigator (APP1 reference app)

The finished version of the app attendees build in APP1: a Next.js app on Snowflake App Runtime where
fraud investigators review outside name mentions (police reports, watchlists, bank referrals, dispute
forms), see where the mention and the candidate customer are, who they're linked to, read the evidence
and record a decision. Facilitators deploy it with `snow app deploy` if an attendee's build goes wrong
(see `../app1.sql`).

## Design brief

- **Who and when:** a fraud investigator working through the morning's referral queue, one mention at a time.
- **The one question:** is this outside mention our customer, and should I confirm, reject or escalate it?
- **Focal element:** the case file: the name as written, a large match score and three evidence chips (date of birth, town, name), with the decision buttons beside them.
- **Direction:** "case file": warm paper background, navy ink header, Snowflake blue for our data, signal red for risk; a bookish serif for names and numbers over a plain sans. Light by default. Not a dashboard of stat cards.
- **Signature detail:** the map and the network sit side by side under the case file: the mention's town (red diamond), the candidate's home (blue ring) with the customers in each surrounding hexagon, the home branch and its 10-minute drive catchment; and the fraud network two hops out from the mention.
- **Next step:** record a decision (Confirm match, Not our customer, Escalate) with a note; it is saved to `APPS.MATCH_DECISIONS` with the signed-in investigator's name, and the queue moves on.
- **Trust:** every number comes from `BANKING_HOL.APPS` (built in APP0); evidence and Ask answers run with the viewer's own access, so masking applies; the map says whether it is drawn over Esri tiles or from Snowflake data alone.

## Data

| What | Where | Access |
|---|---|---|
| Queue, case, history | `APPS.FRAUD_REVIEW_QUEUE`, `MATCH_DECISIONS`, `RAW_DATA.RB_FRAUD_CASES` | owner's rights |
| Map | `APPS.CASE_LOCATIONS`, `RETAIL.BRANCH_ISOCHRONES`, H3 cells from `RAW_DATA.RB_CUSTOMERS` | owner's rights |
| Network | `APPS.FRAUD_NETWORK_NODES` / `FRAUD_NETWORK_EDGES` | owner's rights |
| Evidence | `APPS.CASE_EVIDENCE` (text masked by `MASK_CASE_TEXT`) | **caller's rights** |
| AI summary | `AI_COMPLETE` over the evidence the viewer could read | caller's rights read, owner's rights AI call |
| Ask panel | Cortex Analyst REST API on `APPS.SV_FRAUD_INVESTIGATIONS`; its SQL runs as the viewer | **caller's rights** |
| Decisions | insert into `APPS.MATCH_DECISIONS`, `DECIDED_BY` = the viewer (`CURRENT_USER()` with caller's rights) | owner's rights write |

Caller's rights needs caller grants to the owner role (`HOL_PARTICIPANT`): `setup/00_admin_provision.sql`
grants CALLER USAGE on `BANKING_WH`, `BANKING_HOL` and `APPS`, and INHERITED CALLER SELECT on the tables,
views and semantic views in `APPS`.

## Files

- `app/page.tsx`: the queue (tabs by suggested decision, state in the URL) and the case file.
- `app/actions.ts`: `recordDecision` server action.
- `app/api/evidence`, `app/api/summary`, `app/api/ask`: evidence, AI summary and Ask panel routes.
- `lib/data.ts`, `lib/evidence.ts`: every query. `lib/constants.ts`: names of the schema, semantic view and warehouse.
- `components/case-map.tsx`: Web Mercator SVG map; Esri Light Gray tiles when the browser can reach them, otherwise drawn from the Snowflake data alone.
- `components/network-graph.tsx`: small deterministic force layout (no extra packages).
- `components/evidence-panel.tsx`, `ask-panel.tsx`, `decision-form.tsx`.

## Run and deploy

- **Workspace:** the attendee path is Snowsight **Projects > Workspaces > + Add new > Next.js App**, then **Preview** and **Deploy** (APP1).
- **Local:** `npm ci --include=dev`, then `npm run dev` with a default Snowflake CLI connection (role `HOL_PARTICIPANT`, warehouse `BANKING_WH`). Locally caller's-rights queries use your own connection, and the Ask panel needs the deployed app (Cortex Analyst's REST API doesn't accept a key-pair connection).
- **Deploy:** `snow app deploy --role HOL_PARTICIPANT` from this folder. `app.yml` (version 2) deploys `FRAUD_INVESTIGATOR` to `BANKING_HOL.APPS` with warehouse `BANKING_WH` and `BASEMAP_ACCESS_INTEGRATION`. On an account without that integration, delete those two lines from `app.yml` first; the map then draws from the data.
- **Share:** `GRANT USAGE ON APPLICATION SERVICE BANKING_HOL.APPS.FRAUD_INVESTIGATOR TO ROLE HOL_RESTRICTED;`

## Pitfalls

- `next dev` doesn't type-check; run `npx tsc --noEmit` before deploying.
- Don't remove the workspace-root pin in `next.config.mjs`.
- Never fall back to owner's rights when a caller's-rights query fails: masking would stop applying.
