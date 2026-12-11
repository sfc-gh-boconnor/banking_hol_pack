# IB3: Quant research agent and dashboard

| | |
|---|---|
| **Persona** | Portfolio manager or research lead (Investment Banking), low code |
| **Time** | ~45 min |
| **Prerequisites** | IB1 and IB2, or press **Fast-forward** on this page: it builds the sentiment table, search service, semantic view and momentum model for you in about 3 minutes |
| **Based on** | [Quant Research and Data Science with CoCo and AI Functions using Snowflake Public Data](https://www.snowflake.com/en/developers/guides/quantitative-research-with-ai-functions-and-coco/) by Harry Yu, Serena Zou, Constantin Stanca and Dureti Shemsi |
| **Reference** | [`ib3.sql`](ib3.sql) |

## Business question
> I want one place to ask "what does the model like this week, and do the analysts agree?", and a dashboard my desk opens every morning, without waiting for a quant to run a notebook.

## What you'll build
- Function `AGENTS.IB_TOP_BOTTOM_PREDICTIONS`: the top and bottom stocks by predicted return, each with its latest analyst sentiment
- Agent `AGENTS.QUANT_RESEARCH_AGENT` with three tools: the prediction function, Cortex Analyst on `SV_IB_SENTIMENT`, and Cortex Search on `IB_SENTIMENT_SEARCH`
- An **AI dashboard** `ib_quant_research` built by Cortex Code in the Workspace, published as a dashboard artifact and opened in CoWork

## Steps
### Open Cortex Code
Where: the **CoCo** tab, **New session**
Media: ai4_open_coco.mp4 | CoCo > New session, then paste the first prompt
1. At the top left of Snowsight, switch the toggle from **Home** to **CoCo**.
2. Press **New session**.
3. Paste each prompt into the **How can I help?** box, and **Allow** the queries.
**Tip:** skipped IB1 or IB2? Press **Fast-forward** at the top of this page first. It only builds what's missing.
Expect: the Cortex Code screen with a **How can I help?** box

### Turn the predictions into a tool
```prompt
Create a SQL function BANKING_HOL.AGENTS.IB_TOP_BOTTOM_PREDICTIONS(TOP_N INTEGER) returning VARIANT. From BANKING_HOL.ML.IB_PREDICTIONS (TICKER, AS_OF_DATE, PREDICTED_RETURN_5D, PREDICTED_RANK, MODEL_VERSION; ranks 1 to 30, 1 is the highest), return one JSON object with as_of_date, model_version, a note that the prediction is the log return over trading days 2 to 6 ahead, and arrays top (ranks 1 to N, best first) and bottom (the last N ranks, worst first). Each entry has ticker, rank, predicted_return_5d rounded to 5 places, and the latest analyst sentiment score, call date and reason per ticker from BANKING_HOL.ANALYTICS.IB_ANALYST_SENTIMENT. Clamp TOP_N to 1 to 15, default 5. Then call it with 3.
```
Expect: one JSON object with three stocks in top and three in bottom, each with its sentiment and reason
**Tip:** an agent tool is just a function or procedure. Returning one tidy JSON object, with a note on what the numbers mean, helps the agent explain them correctly.
Check: ib3_tool

### Create the agent
Where: banking-hol-pack Workspace > **+ > Agent** > **Create with CoCo** (recommended), or keep going in the CoCo tab
Media: ib3_create_agent.mp4 | + Add new > Agent > name it quant_research_agent > Create with CoCo > paste the brief
1. If you use the Workspace, rename the new agent file to `quant_research_agent` straight away.
2. Paste this brief into Cortex Code.
```prompt
Create a Cortex Agent BANKING_HOL.AGENTS.QUANT_RESEARCH_AGENT with display name "Quant Research Agent" and orchestration model auto. Tools: a generic function tool StockPredictions on BANKING_HOL.AGENTS.IB_TOP_BOTTOM_PREDICTIONS (input top_n integer); a Cortex Analyst tool Sentiment on the semantic view BANKING_HOL.ANALYTICS.SV_IB_SENTIMENT; and a Cortex Search tool SentimentSearch on BANKING_HOL.ANALYTICS.IB_SENTIMENT_SEARCH (max 5 results, title column TICKER); all on warehouse BANKING_WH. Orchestration: for stock picks or rankings call StockPredictions first; for scores, counts, averages and trends use Sentiment; for what analysts said or worried about, search SentimentSearch and quote it; to compare predictions with sentiment, use StockPredictions then Sentiment or SentimentSearch. Response: concise and data-driven, with dates and the model version, and always say the momentum signal is weak on its own (rank IC near zero) when recommending stocks. Add four sample questions. Deploy it.
```
**Tip:** the quickstart this is based on also gave the agent an email tool. Here the dashboard below is what the desk opens instead, so no notification integration is needed.
Expect: `QUANT_RESEARCH_AGENT` deployed in `BANKING_HOL.AGENTS`
Check: ib3_agent

### Ask it what the desk wants to know
Where: Snowsight > **AI > Agent Studio** > **QUANT_RESEARCH_AGENT** > **Preview**
Media: ib3_agent_chat.mp4 | AI > Agent Studio > QUANT_RESEARCH_AGENT > Preview, then paste the question
1. Open **QUANT_RESEARCH_AGENT** in **Agent Studio** and pick the **Preview** tab.
2. Ask: "Give me the top 3 and bottom 3 stocks by predicted 5-day return, and say whether analyst sentiment agrees."
3. Then ask: "Which companies did analysts worry about margins for this quarter?"
4. Open the steps under each answer to see which tool it called.
**Tip:** can't open the preview? Run the `DATA_AGENT_RUN` query in `ib3.sql` with your agent's name.
Expect: a table of six stocks with predicted return, sentiment and whether they agree, a warning that the signal is weak, then named companies with quoted margin worries and their call dates

### Build an AI dashboard with Cortex Code
Where: banking-hol-pack Workspace > **+ > Dashboard** (Preview), then the Cortex Code sidebar
Media: ib3_create_dashboard.mp4 | + Add new > Dashboard > name it ib_quant_research, then paste the prompt into its Cortex Code chat
1. Go back **Home**, open **Projects > Workspaces** and pick **banking-hol-pack**.
2. Create a dashboard named `ib_quant_research`.
3. Ask Cortex Code to build it with the prompt below.
```prompt
Using the /dashboard skill, build the open dashboard ib_quant_research on BANKING_HOL.ANALYTICS.IB_ANALYST_SENTIMENT and BANKING_HOL.ML.IB_PREDICTIONS. Add a scorecard row with this quarter's average analyst sentiment, the number of calls scored and the model's as-of date; a bar chart of this quarter's sentiment score by company; a scatter of predicted 5-day return against latest sentiment score, one point per ticker; a line chart of average sentiment by quarter; and a table of the top 5 and bottom 5 predicted stocks with their sentiment and reason. Add a filter for ticker, and make clicking a company in the bar chart filter the other tiles.
```
Expect: a dashboard with live tiles, a filter and a chart action, all SQL you can open and edit. Iterate in plain English ("colour the bars by score", "add the backtest from ML.IB_BACKTEST").

### Publish the dashboard to CoWork
Where: the open `ib_quant_research` dashboard > **Share**
Media: ops3_share_dashboard.mp4 | ib_quant_research > Publish artifact > Who has access: HOL_PARTICIPANT > Publish
1. Under **Who has access**, add the role **HOL_PARTICIPANT** with **Can view**.
2. Click **Create**. The link is copied to your clipboard.
3. Open the link. The dashboard opens in **CoWork**.
4. Ask a follow-up on any tile, for example "why is NKE ranked high when sentiment is low?".
Expect: the published dashboard in CoWork and under **Projects > Artifacts**. Tiles run with each viewer's own privileges, so a viewer who can't see your tables sees no data.

## Check your work
The prediction tool and the agent exist. The dashboard is an artifact under **Projects > Artifacts**; Snowflake doesn't expose artifacts to SQL yet, so there's no automatic check for it.

## In your bank
Research, signals and the desk's questions meet in one governed place: the agent answers from the same model version and sentiment scores the quant validated, and the dashboard shows the same numbers every morning. Based on the Snowflake quickstart [Quant Research and Data Science with CoCo and AI Functions using Snowflake Public Data](https://www.snowflake.com/en/developers/guides/quantitative-research-with-ai-functions-and-coco/) by Harry Yu, Serena Zou, Constantin Stanca and Dureti Shemsi, with a dashboard in place of its email tool.
