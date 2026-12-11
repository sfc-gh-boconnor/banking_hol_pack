# Pathways and agendas

Every attendee does the **shared core**, then follows one pathway. Vignettes are self-contained: if a vignette lists a prerequisite you have not built, run the catch-up script it names (about a minute) and carry on. Facilitators run the setup scripts in advance (see the main README).

## Half-day template (about 4 hours)

| Time | Block | Content |
|---|---|---|
| 0:00 | Context (20 min) | A bank's enterprise data platform: Iceberg, read-only sources, approved AI capabilities. Use the reference architecture deck. |
| 0:20 | Shared core (40 min) | [C0 Tour the data estate](../core/C0_README.md), [C1 Explore the Iceberg data product](../core/C1_README.md) |
| 1:05 | Pathway block A (60 min) | First one or two vignettes in your pathway |
| 2:05 | Break (15 min) | |
| 2:20 | Pathway block B (60 min) | Remaining vignettes in your pathway |
| 3:20 | Cross-persona finale (25 min) | Everyone asks **Corporate Payments 360** about what they built (see below) |
| 3:45 | Wrap-up (15 min) | What to adopt first, what's next, feedback |

## The pathways

### Data Engineer
| Block | Vignette | Time |
|---|---|---|
| A | [DE1 Iceberg + dbt pipeline with Cortex Code](../vignettes/de1_iceberg_dbt_pipeline/) | 60 |
| B | [DE2 Dynamic Tables + data quality](../vignettes/de2_dynamic_tables_quality/) | 45 |
| B (stretch) | [GOV2 Lineage and audit](../vignettes/gov2_lineage_audit/) | 15-30 |
| B (stretch) | [DE3 Real-time payments](../vignettes/de3_realtime_payments/): Snowflake Postgres streamed to Iceberg with Data Mirroring, interactive warehouse | 45 |

### Data Analyst
| Block | Vignette | Time |
|---|---|---|
| A | Run `setup/catchup/core_analytics.sql`, then [DA1 AI SQL on customer feedback](../vignettes/da1_aisql_feedback/) | 45 |
| B | [DA2 One trusted answer on client health](../vignettes/da2_semantic_view_analyst/) | 90 |
| C (stretch) | [DA3 Branch network and spatial analytics](../vignettes/da3_branch_network_geo/) (uses the retail data in `BANKING_HOL.RETAIL`; no catch-up needed) | 45 |
| C (advanced) | [DA4 Drive-time matrices with OpenRouteService](../vignettes/da4_ors_travel_matrix/) (uses the matrix in `BANKING_HOL.RETAIL`; nothing to install) | 45 |
| D | [DA5 Customer lifetime value and next-best offers](../vignettes/da5_customer_value/) (catch up: `setup/catchup/ds1_model.sql`, then `setup/catchup/ds4_predictions.sql`) | 30 |
| D (advanced) | [DA6 Level of detail analysis in a semantic view](../vignettes/da6_level_of_detail/) (Tableau-style FIXED, INCLUDE and EXCLUDE metrics; needs DA5) | 40 |

### Payments Operations analyst (low-code)
| Block | Vignette | Time |
|---|---|---|
| A | DA2 (`SV_CLIENT_360`), or the facilitator runs `setup/catchup/client_360.sql`. Then [OPS1 Corporate Payments 360 agent](../vignettes/ops1_payments_360_agent/) | 45 |
| A/B | [OPS2 Alert triage + negative sentiment feed](../vignettes/ops2_alert_triage/) | 30 |
| B | [OPS3 Snowflake CoWork: charts, Deep Research, automations, documents and an AI dashboard](../vignettes/ops3_cowork_dashboards/) (agent built at provisioning) | 45 |
| B | [DA1 AI SQL on feedback](../vignettes/da1_aisql_feedback/) sections 2.3-2.5 only (AI_FILTER, AI_AGG, AI_COMPLETE) | 30 |

### AI Builder
| Block | Vignette | Time |
|---|---|---|
| A | Run `setup/catchup/core_analytics.sql`, then [DA2 One trusted answer on client health](../vignettes/da2_semantic_view_analyst/): every agent in this pathway uses the `SV_CLIENT_360` you build | 90 |
| A | [AI1 Agent with custom tools](../vignettes/ai1_agent_tools/) | 45 |
| B | [AI3 Marketplace knowledge extension](../vignettes/ai3_knowledge_extension/) | 30 |
| B | [AI2 Snowflake-managed MCP server](../vignettes/ai2_mcp_server/) (needs OPS1's agent: run `ops1.sql`, shown on the AI2 page, first) | 30 |

### Governance / Risk
| Block | Vignette | Time |
|---|---|---|
| A | Run `setup/catchup/core_analytics.sql`, then [GOV1 Classify, tag, mask and filter PII](../vignettes/gov1_pii_policies/) | 45 |
| B | [GOV2 Lineage, audit and trust](../vignettes/gov2_lineage_audit/) | 30 |
| B | [GOV5 Protect personal data at scale](../vignettes/gov5_protect_at_scale/) (needs GOV4, or Fast-forward) | 40 |
| B | [GOV3 AI governance with Cortex AI Gateway](../vignettes/gov3_ai_gateway/) | 40 |
| B | [GOV6 Agree what the bank means with Business Ontology](../vignettes/gov6_business_ontology/) (needs DA2, or Fast-forward; optional, preview) | 50 |
| B | [AI3](../vignettes/ai3_knowledge_extension/) discussion: why a knowledge extension is acceptable where Cortex Search is not | 15 |

### Quant Research (Investment Banking)
Real public data: Dow 30 prices and earnings calls from Snowflake Public Data (Free) on the Marketplace, installed at provisioning into `BANKING_HOL.MARKETS`. IB1 to IB3 are based on the Snowflake quickstart [Quant Research and Data Science with CoCo and AI Functions using Snowflake Public Data](https://www.snowflake.com/en/developers/guides/quantitative-research-with-ai-functions-and-coco/) by Harry Yu, Serena Zou, Constantin Stanca and Dureti Shemsi; IB4 on [Holly - Financial Research Assistant with Snowflake CoWork](https://www.snowflake.com/en/developers/guides/holly-financial-research-assistant/) and his [holly-labs](https://github.com/sfc-gh-cmoynihan/holly-labs), by Colm Moynihan.

| Block | Vignette | Time |
|---|---|---|
| A | [IB1 Analyst sentiment from earnings calls with AI Functions](../vignettes/ib1_earnings_call_sentiment/): score this quarter's calls, themes, Cortex Search and a semantic view | 45 |
| B | [IB2 Momentum model with walk-forward validation](../vignettes/ib2_momentum_model/): a notebook, the Model Registry and a backtest | 45 |
| B | [IB3 Quant research agent and dashboard](../vignettes/ib3_quant_research_agent/) (needs IB1 and IB2, or Fast-forward: `setup/catchup/ib_foundation.sql`) | 45 |
| A or B | [IB4 Holly, a research assistant in Snowflake CoWork](../vignettes/ib4_holly_research_assistant/): S&P 500 prices, exchange rates, SEC filings and call transcripts for four AI stocks, web search, one semantic view and an agent in CoWork, with an Excel step the facilitator demonstrates and attendees can try if their laptop allows add-ins. Standalone and low code, a good first module for a portfolio manager | 40 |

### Holly Research (Investment Banking, low code)
A research assistant for the equity desk, from the Snowflake quickstart [Holly - Financial Research Assistant with Snowflake CoWork](https://www.snowflake.com/en/developers/guides/holly-financial-research-assistant/) and his [holly-labs](https://github.com/sfc-gh-cmoynihan/holly-labs), by Colm Moynihan. Prices, exchange rates, SEC filings and call transcripts come from Snowflake Public Data (Free) and are ready at provisioning. The executive demo's Investment banking tour ends with Holly.

| Block | Vignette | Time |
|---|---|---|
| A | [C0](../core/C0_README.md) and [C1](../core/C1_README.md): the data estate and the Iceberg data product | 40 |
| A | [IB4 Holly, a research assistant in Snowflake CoWork](../vignettes/ib4_holly_research_assistant/): the semantic view, the agent, research in CoWork and an Excel step (facilitator demo, optional self-service) | 40 |
| B | [OPS3 Payments operations in Snowflake CoWork](../vignettes/ops3_cowork_dashboards/): save a chart and schedule it as an automation. Do the same with Holly | 45 |

## Catch-up order (any vignette, any time)

```
setup/catchup/core_analytics.sql          -- staging, marts, FEEDBACK_ENRICHED (AI scoring)
setup/catchup/client_360.sql              -- skipped DA2? SV_CLIENT_360 (needed by OPS1, AI1, AI2, AI3);
                                          --   builds any missing staging views and FEEDBACK_ENRICHED first
vignettes/ops1_payments_360_agent/ops1.sql    -- CORPORATE_PAYMENTS_360 agent (needed by AI2)
setup/catchup/ib_foundation.sql           -- skipped IB1 or IB2? sentiment, search, semantic view and the momentum model (needed by IB3)
```

## Cross-persona finale (25 min)

In Snowflake CoWork, open **Corporate Payments 360** and have each pathway ask a question that uses their work:

- **Data Engineer:** "Which 5 clients have the lowest payment success rate?" (your dbt staging models feed this)
- **Data Analyst:** "Which clients have negative sentiment and a success rate below 96%?" (your semantic view and AI enrichment)
- **Payments Ops:** "Brief me on Royal Trust PLC before my call." (your agent)
- **AI Builder:** ask the same question from Cortex Code through the MCP server
- **Governance:** switch to `HOL_RESTRICTED` and show what changes, and what doesn't leak

## Use-case pathways (one outcome end to end)

For senior attendees, or a team that wants to build one story together. Each use case runs across roles; do it alone end to end, or split the steps by role. The Lab Companion's **By use case** tab lists them, and each links to the finished result in the executive demo.

| Use case | Business | Modules, in order |
|---|---|---|
| Stop APP scams and mule accounts | Retail | C0, DS2, AI4, AI5, GOV1 |
| Keep the customers worth keeping | Retail | C0, DS0, DS1, DS4, DA5, DA6, DA3, AI4 |
| Corporate client 360 and payment operations | Corporate | C1, DE1, DA0, DA2, GOV6, OPS1, OPS2, DA1 |
| Roll out AI safely | Every business | C1, GOV1, AI1, GOV2, GOV3, GOV6 |

The list lives in `USE_CASES` in [lab-companion/lib/content.ts](../lab-companion/lib/content.ts).

## Shorter formats

- **2-hour taster** (the original format): core C1 (20 min), then DE1 (dbt walk-through only), DA1, OPS1 as a facilitator-led flow.
- **Single-persona half day** for a homogeneous group (e.g. all analysts): core, then every vignette for that persona plus the finale.
- **Exec / business demo (15-30 min):** open **Executive demo** in the Lab Companion and click through the retail and corporate tours. It runs on its own database (`BANKING_DEMO`, built at provisioning by `LOAD_LAB_DATA('DEMO')`), so it never depends on or changes lab work. Facilitators can rebuild it from the Facilitator page.
- **Between sessions:** Facilitator page > **Reset attendee work** (or `CALL BANKING_HOL.LAB.LOAD_LAB_DATA('RESET')`) removes everything attendees built, puts the lab notebooks in the banking-hol-pack Workspace back to the defaults and clears Check my work. It keeps the source data, the Lab Companion and the executive demo. `CALL BANKING_HOL.LAB.RESET_ATTENDEE_WORK(TRUE)` lists what it would remove without changing anything.
