# IB1: Analyst sentiment from earnings calls with AI Functions

| | |
|---|---|
| **Persona** | Quant analyst (Investment Banking) |
| **Time** | ~45 min |
| **Prerequisites** | C1 only. Uses the Dow 30 earnings calls in `BANKING_HOL.MARKETS`, built at provisioning from Snowflake Public Data |
| **Based on** | [Quant Research and Data Science with CoCo and AI Functions using Snowflake Public Data](https://www.snowflake.com/en/developers/guides/quantitative-research-with-ai-functions-and-coco/) by Harry Yu, Serena Zou, Constantin Stanca and Dureti Shemsi |
| **Reference** | [`ib1.sql`](ib1.sql) |

## Business question
> Analysts' questions on an earnings call say more than management's script. Can we read every Dow 30 call this quarter, score how the analysts sounded, find the themes they pushed on, and let anyone search and question the results in plain English?

## What you'll build
- Table `ANALYTICS.IB_ANALYST_SENTIMENT`: a 1 to 10 analyst sentiment score and the reason for every Dow 30 call, this quarter scored by you, earlier quarters from the prescored history
- Theme sentiment with AI_SENTIMENT and a quarter summary with AI_AGG
- Cortex Search service `ANALYTICS.IB_SENTIMENT_SEARCH` over the reasons
- Semantic view `ANALYTICS.SV_IB_SENTIMENT` for Cortex Analyst

## Steps
### Open Cortex Code
Where: the **CoCo** tab, **New session**
Media: ai4_open_coco.mp4 | CoCo > New session, then paste the first prompt
1. At the top left of Snowsight, switch the toggle from **Home** to **CoCo**.
2. Press **New session**.
3. Paste each prompt in this module into the **How can I help?** box, and **Allow** the queries.
**Tip:** the data is real: Dow 30 earnings calls and prices from **Snowflake Public Data (Free)** on the Marketplace, installed in your account at provisioning.
Expect: the Cortex Code screen with a **How can I help?** box

### Meet the markets data
```prompt
Describe the tables and views in BANKING_HOL.MARKETS: DOW30, FSI_DATA, EARNINGS_CALLS, LIVE_QUARTER_CALLS and SENTIMENT_HISTORY. Give row counts, the grain of each, the date range, how EARNINGS_CALLS.ANALYST_QUESTIONS was built from the TRANSCRIPT, and show the first 1,000 characters of ANALYST_QUESTIONS for JPM's call in LIVE_QUARTER_CALLS. Don't ask me which tables to use.
```
Expect: 30 companies, about 48,000 daily price rows with momentum features, about 290 earnings calls since 2024, 30 of them in the live quarter, and 247 prescored calls in SENTIMENT_HISTORY. JPM's questions start with the analyst's name and firm.
**Tip:** ANALYST_QUESTIONS keeps only the analysts' paragraphs (speakers from other firms, or with an analyst role). Scoring that instead of the whole transcript reads about a fifth of the text, so it's faster and cheaper.

### Score this quarter's calls
```prompt
Create the table BANKING_HOL.ANALYTICS.IB_ANALYST_SENTIMENT from BANKING_HOL.MARKETS.LIVE_QUARTER_CALLS, for calls with ANALYST_COUNT above 1. Use AI_COMPLETE with model claude-sonnet-4-6, temperature 0, and a response_format JSON schema with an integer score and a string reason. Prompt: judge only the analysts' tone in ANALYST_QUESTIONS, not management's; score 1 extremely negative to 10 extremely positive, 5 neutral; give the reason in one or two sentences naming the themes they pushed on. Columns: TICKER, COMPANY_NAME, EVENT_TIMESTAMP, CALL_QUARTER, ANALYST_COUNT, SENTIMENT_SCORE (clamped 1 to 10), SENTIMENT_REASON, and SOURCE as VARCHAR(10) set to 'live'. Then list them, most positive first.
```
Expect: 30 calls scored in under a minute, mostly 6 to 8 this quarter, each with a reason such as "constructive and congratulatory, probing AI monetisation and margin sustainability".
**Tip:** structured output (response_format) makes the model return valid JSON with exactly those fields, so there's no text to parse.
Check: ib1_sentiment_live

### Add the earlier quarters
```prompt
Insert every row of BANKING_HOL.MARKETS.SENTIMENT_HISTORY into BANKING_HOL.ANALYTICS.IB_ANALYST_SENTIMENT, with COMPANY_NAME from MARKETS.DOW30 and SOURCE 'history'. Then show the average sentiment score and the number of calls by CALL_QUARTER.
```
Expect: about 275 calls from Q1 2024 to now. The average climbs from about 5.6 in 2024 to about 6.6 in the live quarter.
**Tip:** the history was scored once, with the same prompt and model, and shipped with the lab. Scoring every call in every account would spend the same credits again for the same answer.
Check: ib1_sentiment_history

### Find the themes
```prompt
For JPM, GS, AXP and V in BANKING_HOL.MARKETS.LIVE_QUARTER_CALLS, run AI_SENTIMENT on the first 6,000 characters of ANALYST_QUESTIONS with the categories demand, margins, guidance, capital return and AI, and show each category's sentiment as a column. Then use AI_AGG over this quarter's rows in BANKING_HOL.ANALYTICS.IB_ANALYST_SENTIMENT (ticker, score and reason) to list the five themes analysts pushed on most, with the companies and whether the tone was positive or negative.
```
Expect: a row per bank with positive, negative, mixed, neutral or unknown for each theme, then one summary naming themes such as AI demand, margins and execution.
**Tip:** AI_SENTIMENT reads up to 2,048 tokens, about 6,000 characters, so long texts are cut to the first part. AI_AGG has no such limit: it reads every row.

### Search what analysts said
```prompt
Create a Cortex Search service BANKING_HOL.ANALYTICS.IB_SENTIMENT_SEARCH over BANKING_HOL.ANALYTICS.IB_ANALYST_SENTIMENT. Search on a column SEARCH_TEXT built as COMPANY_NAME, then the TICKER in brackets, ", earnings call on " and the call date, ", analyst sentiment " and the score "/10: ", then SENTIMENT_REASON. Attributes TICKER and CALL_QUARTER; also return TICKER, COMPANY_NAME, EVENT_TIMESTAMP, CALL_QUARTER, SENTIMENT_SCORE, ANALYST_COUNT and SENTIMENT_REASON; warehouse BANKING_WH, target lag 1 day. Then search it for "concerns about margins and pricing pressure" and show the top 5.
```
**Tip:** put the context into the text you search, not only the reason. A result then says which company and call it came from, for a person or for the agent you build in IB3.
Expect: five calls whose reasons talk about margin or pricing worries, found by meaning rather than by exact words.
Check: ib1_search

### Ask questions in plain English
```prompt
Create a semantic view BANKING_HOL.ANALYTICS.SV_IB_SENTIMENT on BANKING_HOL.ANALYTICS.IB_ANALYST_SENTIMENT (primary key TICKER, EVENT_TIMESTAMP) with dimensions ticker (synonyms stock, symbol), company, call date, call quarter and reason; facts sentiment score and analyst count; and metrics average sentiment, number of calls and average analysts per call, each with a short description. Then use it to answer: which five companies had the most positive analyst sentiment over the last four quarters?
```
Expect: the semantic view, and a ranked answer with each company's average score and number of calls. IB3 gives this view to an agent.
Check: ib1_semantic_view

## Check your work
The sentiment table holds this quarter and the history, and the search service and semantic view exist.

## In your bank
A research or quant team can score every call, broker note or filing the morning it lands, consistently and inside Snowflake, then feed the scores to a signal (IB2) or an agent (IB3). Based on the Snowflake quickstart [Quant Research and Data Science with CoCo and AI Functions using Snowflake Public Data](https://www.snowflake.com/en/developers/guides/quantitative-research-with-ai-functions-and-coco/) by Harry Yu, Serena Zou, Constantin Stanca and Dureti Shemsi, modernised for this lab.
